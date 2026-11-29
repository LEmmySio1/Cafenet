import type { PoolClient } from 'pg'
import { pool } from '../../database/database.js'
import { withTransaction } from '../../database/transaction.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson,sendJson } from '../../http/json.js'
import { writeAudit } from '../models/audit.js'
import type { Route } from '../../routes.js'
import { readFields } from './accountInput.js'
import { readText } from './validation.js'

async function authorize(userId:string,client?:PoolClient){
  const result=await (client??pool).query('SELECT user_id FROM platform_administrators WHERE user_id=$1 AND is_active'+(client?' FOR SHARE':''),[userId])
  if(!result.rowCount)throw new HttpError(404,'Not found')
}
const decisions={
  APPROVED:['PENDING_REVIEW','ACTIVE'],CHANGES_REQUESTED:['PENDING_REVIEW','CHANGES_REQUESTED'],
  SUSPENDED:['ACTIVE','SUSPENDED'],REACTIVATED:['SUSPENDED','ACTIVE'],
} as const

export const reviewShops:Route['handle']=async(request,response,principal,params)=>{
  if(!principal)throw new HttpError(401,'Authentication required')
  const userId=principal.userId
  await authorize(userId)
  const id=params.shopId
  if(!id){
    const {rows}=await pool.query(`SELECT shop_id id,name,status,updated_at FROM shops WHERE status IN ('PENDING_REVIEW','ACTIVE','CHANGES_REQUESTED','SUSPENDED')
      ORDER BY (status='PENDING_REVIEW') DESC,updated_at,shop_id`)
    return sendJson(response,200,rows)
  }
  if(!isDatabaseId(id))throw new HttpError(404,'Shop not found.')
  if(request.method==='GET'){
    const {rows}=await pool.query(`SELECT s.shop_id id,s.name,s.slug,s.status,s.description,s.contact_email,s.phone,s.address,s.timezone,s.currency,
      COALESCE((SELECT json_agg(json_build_object('decision',r.decision,'reason',r.reason,'time',r.created_at) ORDER BY r.created_at DESC,r.review_id DESC)
      FROM shop_reviews r WHERE r.shop_id=s.shop_id),'[]'::json) history FROM shops s WHERE s.shop_id=$1 AND status NOT IN ('DRAFT','CLOSED')`,[id])
    if(!rows.length)throw new HttpError(404,'Shop not found.')
    return sendJson(response,200,rows[0])
  }
  const body=readFields(await readJson(request),['decision','reason'])
  if(typeof body.decision!=='string'||!Object.hasOwn(decisions,body.decision))throw new HttpError(400,'Choose a review decision.')
  const decision=body.decision as keyof typeof decisions,reason=readText(body.reason,'Reason',2000)
  const [from,to]=decisions[decision]
  await withTransaction(async client=>{
    await authorize(userId,client)
    const shop=(await client.query('SELECT status,created_by_user_id FROM shops WHERE shop_id=$1 FOR NO KEY UPDATE',[id])).rows[0]
    if(!shop)throw new HttpError(404,'Shop not found.')
    if(shop.created_by_user_id===userId||(await client.query("SELECT 1 FROM shop_memberships WHERE shop_id=$1 AND user_id=$2 AND role='OWNER' AND status='ACTIVE'",[id,userId])).rowCount)
      throw new HttpError(403,'Another platform administrator must review this shop.')
    if(shop.status!==from)throw new HttpError(409,'That decision is unavailable in the current shop status.')
    await client.query('UPDATE shops SET status=$2 WHERE shop_id=$1',[id,to])
    await client.query('INSERT INTO shop_reviews(shop_id,reviewer_user_id,decision,reason) VALUES($1,$2,$3,$4)',[id,userId,decision,reason])
    await writeAudit(client,{shopId:id,userId,action:'PLATFORM_SHOP_REVIEW',tableName:'shops',recordId:id,before:{status:from},after:{status:to,decision,reason}})
  })
  response.writeHead(204).end()
}
