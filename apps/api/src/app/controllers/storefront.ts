import { requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { readJson,sendJson } from '../../http/json.js'
import { isDatabaseId } from '../../database/ids.js'
import type { Route } from '../../routes.js'
import { readFields } from './accountInput.js'
import { readText } from './validation.js'
import { writeAudit } from '../models/audit.js'

export const publicStorefront:Route['handle']=async(_request,response,_principal,params)=>{
  const { rows }=await pool.query(`SELECT s.name,s.currency,v.settings,COALESCE((
    SELECT json_agg(json_build_object('drink',d.name,'size',dv.name,'price',dv.selling_price::text,'category',d.category) ORDER BY d.category,d.name,dv.selling_price,dv.name)
    FROM drinks d JOIN drink_variants dv USING(shop_id,drink_id)
    WHERE d.shop_id=s.shop_id AND d.is_active AND dv.is_active AND
    (v.settings->'categories' IS NULL OR (v.settings->'categories') ? d.category)
    ),'[]'::json) menu FROM shops s JOIN shop_publications p USING(shop_id)
    JOIN shop_page_versions v USING(shop_id,page_version_id) WHERE s.slug=$1 AND s.status='ACTIVE'`,[params.slug])
  if(!rows.length)throw new HttpError(404,'Storefront unavailable.')
  const {name,currency,settings,menu}=rows[0]
  sendJson(response,200,{name,currency,headline:settings.headline,about:settings.about,hours:settings.hours,menu})
}
export const storefront:Route['handle']=async(request,response,principal,params)=>{
  if(!principal)throw new HttpError(401,'Authentication required')
  const userId=principal.userId,shopId=await requireRouteShop(userId,params,'storefront.publish')
  if(request.method==='GET'){
    const result=await pool.query(`SELECT (SELECT json_build_object('id',page_version_id::text,'settings',settings) FROM shop_page_versions WHERE shop_id=$1 ORDER BY page_version_id DESC LIMIT 1) draft,
      (SELECT page_version_id FROM shop_publications WHERE shop_id=$1) published,
      ARRAY(SELECT DISTINCT category FROM drinks WHERE shop_id=$1 ORDER BY category) categories`,[shopId])
    return sendJson(response,200,result.rows[0])
  }
  const raw=await readJson(request)
  await withTransaction(async client=>{
    await client.query('SELECT shop_id FROM shops WHERE shop_id=$1 FOR NO KEY UPDATE',[shopId])
    const membership=(await client.query('SELECT membership_id FROM shop_memberships WHERE shop_id=$1 AND user_id=$2 FOR SHARE',[shopId,userId])).rows[0]
    await requireShopPermission(userId,shopId,'storefront.publish',client)
    const membershipId=membership.membership_id
    let id:string,action:string
    if(request.method==='PUT'){
      const fields=readFields(raw,['headline','about','hours','categories'])
      if(!Array.isArray(fields.categories)||fields.categories.length>1000)throw new HttpError(400,'Choose menu categories.')
      const categories=[...new Set(fields.categories.map(c=>readText(c,'Category',100)))]
      const settings={headline:readText(fields.headline,'Headline',150),about:readText(fields.about,'About',4000,true),hours:readText(fields.hours,'Opening hours',1000,true),categories}
      id=(await client.query('INSERT INTO shop_page_versions(shop_id,created_by_membership_id,settings) VALUES($1,$2,$3) RETURNING page_version_id',[shopId,membershipId,settings])).rows[0].page_version_id
      action='SAVE_STOREFRONT'
    }else{
      const fields=readFields(raw,['versionId'])
      if(typeof fields.versionId!=='string'||!isDatabaseId(fields.versionId))throw new HttpError(400,'Choose a saved draft.')
      id=fields.versionId
      const latest=(await client.query('SELECT page_version_id FROM shop_page_versions WHERE shop_id=$1 ORDER BY page_version_id DESC LIMIT 1',[shopId])).rows[0]
      if(latest?.page_version_id!==id)throw new HttpError(409,'The draft changed. Reload before publishing.')
      await client.query(`INSERT INTO shop_publications(shop_id,page_version_id,published_by_membership_id) VALUES($1,$2,$3)
        ON CONFLICT(shop_id) DO UPDATE SET page_version_id=EXCLUDED.page_version_id,published_by_membership_id=EXCLUDED.published_by_membership_id,published_at=now()`,[shopId,id,membershipId])
      action='PUBLISH_STOREFRONT'
    }
    await writeAudit(client,{shopId,userId,action,tableName:'shop_page_versions',recordId:id,before:null,after:{versionId:id}})
  })
  response.writeHead(204).end()
}
