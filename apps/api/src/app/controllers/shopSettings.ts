import { requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import type { Route } from '../../routes.js'
import { writeAudit } from '../models/audit.js'
import { readFields, readEmail } from './accountInput.js'
import { readText } from './validation.js'

const fields='name,description,contact_email,phone,address,timezone,currency,expiry_warning_days,order_delay_minutes'
export const shopSettings: Route['handle']=async (request,response,principal,params)=>{
  if(!principal) throw new HttpError(401,'Authentication required')
  const shopId=await requireRouteShop(principal.userId,params,'shop.settings')
  if(request.method==='GET') {
    const {rows}=await pool.query('SELECT '+fields+' FROM shops WHERE shop_id=$1',[shopId])
    return sendJson(response,200,rows[0])
  }
  const body=readFields(await readJson(request),fields.split(','))
  const name=readText(body.name,'Shop name',150)
  const description=readText(body.description,'Description',4000,true)
  const email=body.contact_email ? readEmail(body.contact_email):null
  const phone=readText(body.phone,'Phone',30,true)
  const address=readText(body.address,'Address',2000,true)
  const timezone=readText(body.timezone,'Time zone',100)
  const currency=readText(body.currency,'Currency',3).toUpperCase()
  if(!/^[A-Z]{3}$/.test(currency)) throw new HttpError(400,'Enter a three-letter currency code.')
  function threshold(value: unknown, min:number,max:number) {
    if ((typeof value!=='number' && typeof value!=='string') || !/^\d+$/.test(String(value)) || Number(value)<min || Number(value)>max)
      throw new HttpError(400,'Enter a whole number within the allowed threshold range.')
    return Number(value)
  }
  const expiryDays=threshold(body.expiry_warning_days,0,365),delayMinutes=threshold(body.order_delay_minutes,1,1440)
  const updated=await withTransaction(async client=>{
    const before=(await client.query('SELECT '+fields+' FROM shops WHERE shop_id=$1 FOR NO KEY UPDATE',[shopId])).rows[0]
    await client.query('SELECT membership_id FROM shop_memberships WHERE shop_id=$1 AND user_id=$2 FOR SHARE',[shopId,principal.userId])
    await requireShopPermission(principal.userId,shopId,'shop.settings',client)
    if(!(await client.query('SELECT 1 FROM pg_timezone_names WHERE name=$1',[timezone])).rowCount) throw new HttpError(400,'Choose a recognized time zone.')
    if(before.currency!==currency && (await client.query('SELECT 1 FROM orders WHERE shop_id=$1 LIMIT 1',[shopId])).rowCount)
      throw new HttpError(409,'Currency cannot change after this shop has recorded orders.')
    const after=(await client.query('UPDATE shops SET name=$2,description=$3,contact_email=$4,phone=$5,address=$6,timezone=$7,currency=$8,expiry_warning_days=$9,order_delay_minutes=$10 WHERE shop_id=$1 RETURNING '+fields,[shopId,name,description,email,phone,address,timezone,currency,expiryDays,delayMinutes])).rows[0]
    await writeAudit(client,{shopId,userId:principal.userId,action:'UPDATE_SHOP_SETTINGS',tableName:'shops',recordId:shopId,before,after})
    return after
  })
  sendJson(response,200,updated)
}
