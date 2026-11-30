import { requireRouteShop,requireShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { withTransaction } from '../../database/transaction.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson,sendJson } from '../../http/json.js'
import { readFields } from './accountInput.js'
import { readDecimal,readText } from './validation.js'
import { writeAudit } from '../models/audit.js'
import type { Route } from '../../routes.js'

function id(value:unknown){
  if(typeof value!=='string'||!isDatabaseId(value))throw new HttpError(400,'Choose an existing shop record.')
  return value
}
export const purchaseOrders:Route['handle']=async(request,response,principal,params)=>{
  if(!principal)throw new HttpError(401,'Authentication required')
  const userId=principal.userId,shopId=await requireRouteShop(userId,params,'purchaseOrders.manage')
  if(request.method==='GET'){
    const [orders,receipts]=await Promise.all([
      pool.query(`WITH received AS (SELECT r.purchase_order_id,i.ingredient_id,sum(i.quantity_received) quantity
        FROM restocks r JOIN restock_items i USING(shop_id,restock_id) WHERE r.shop_id=$1 AND r.purchase_order_id IS NOT NULL GROUP BY 1,2),
        lines AS (SELECT coalesce(l.purchase_order_id,r.purchase_order_id) po,coalesce(l.ingredient_id,r.ingredient_id) ingredient,
          coalesce(l.ordered,0) ordered,coalesce(r.quantity,0) received FROM (SELECT * FROM purchase_order_lines WHERE shop_id=$1) l
          FULL JOIN received r USING(purchase_order_id,ingredient_id))
        SELECT p.purchase_order_id id,p.supplier_id,p.created_at,p.closed_at,p.closing_reason,s.name supplier,
          json_agg(json_build_object('name',i.name,'unit',u.symbol,'ordered',l.ordered::text,'received',l.received::text,'difference',(l.received-l.ordered)::text) ORDER BY i.name) lines
        FROM purchase_orders p JOIN suppliers s USING(shop_id,supplier_id) JOIN lines l ON l.po=p.purchase_order_id
        JOIN ingredients i ON i.shop_id=p.shop_id AND i.ingredient_id=l.ingredient JOIN units u USING(unit_id)
        WHERE p.shop_id=$1 GROUP BY p.purchase_order_id,s.name ORDER BY p.created_at DESC,p.purchase_order_id DESC`,[shopId]),
      pool.query('SELECT restock_id id,supplier_id,received_at,reference_number FROM restocks WHERE shop_id=$1 AND supplier_id IS NOT NULL AND purchase_order_id IS NULL ORDER BY received_at DESC',[shopId]),
    ])
    return sendJson(response,200,{orders:orders.rows,receipts:receipts.rows})
  }
  const raw=await readJson(request)
  await withTransaction(async client=>{
    await requireShopPermission(userId,shopId,'purchaseOrders.manage',client)
    let po:string,action:string,detail:object
    if(!params.id){
      const fields=readFields(raw,['supplierId','lines']),supplier=id(fields.supplierId)
      if(!Array.isArray(fields.lines)||!fields.lines.length||fields.lines.length>100)throw new HttpError(400,'Enter 1 to 100 purchase order lines.')
      if(!(await client.query('SELECT 1 FROM suppliers WHERE shop_id=$1 AND supplier_id=$2 AND is_active FOR SHARE',[shopId,supplier])).rowCount)throw new HttpError(400,'Choose an active supplier.')
      po=(await client.query('INSERT INTO purchase_orders(shop_id,supplier_id,created_by) VALUES($1,$2,$3) RETURNING purchase_order_id',[shopId,supplier,userId])).rows[0].purchase_order_id
      const seen=new Set<string>()
      for(const entry of fields.lines){
        const line=readFields(entry,['ingredientId','quantity']),ingredient=id(line.ingredientId),quantity=readDecimal(line.quantity,'Quantity',11,3)
        if(seen.has(ingredient)||!/[1-9]/.test(quantity))throw new HttpError(400,'Use each ingredient once and enter a positive quantity.')
        seen.add(ingredient)
        if(!(await client.query('INSERT INTO purchase_order_lines(shop_id,purchase_order_id,ingredient_id,ordered) SELECT $1,$2,ingredient_id,$4 FROM ingredients WHERE shop_id=$1 AND ingredient_id=$3 AND is_active',[shopId,po,ingredient,quantity])).rowCount)throw new HttpError(400,'Choose an active ingredient.')
      }
      action='CREATE_PURCHASE_ORDER';detail={supplier}
    }else{
      po=id(params.id)
      const order=(await client.query('SELECT supplier_id,closed_at FROM purchase_orders WHERE shop_id=$1 AND purchase_order_id=$2 FOR UPDATE',[shopId,po])).rows[0]
      if(!order)throw new HttpError(404,'Purchase order not found.')
      if(order.closed_at)throw new HttpError(409,'Purchase order already closed.')
      if(params.action==='link-delivery'){
        const fields=readFields(raw,['receiptId']),receiptId=id(fields.receiptId)
        const result=await client.query('UPDATE restocks SET purchase_order_id=$1 WHERE shop_id=$2 AND restock_id=$3 AND supplier_id=$4 AND purchase_order_id IS NULL',[po,shopId,receiptId,order.supplier_id])
        if(!result.rowCount)throw new HttpError(409,'Choose an unlinked delivery from this supplier.')
        action='LINK_PURCHASE_DELIVERY';detail={receiptId}
      }else if(params.action==='close'){
        const fields=readFields(raw,['reason']),reason=readText(fields.reason,'Closing reason',2000)
        await client.query('UPDATE purchase_orders SET closed_at=now(),closing_reason=$3 WHERE shop_id=$1 AND purchase_order_id=$2',[shopId,po,reason])
        action='CLOSE_PURCHASE_ORDER';detail={reason}
      }else throw new HttpError(404,'Not found')
    }
    await writeAudit(client,{shopId,userId,action,tableName:'purchase_orders',recordId:po,before:null,after:detail})
  })
  response.writeHead(204).end()
}
