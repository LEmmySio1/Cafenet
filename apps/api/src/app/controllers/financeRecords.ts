import { requireRouteShop,requireShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { withTransaction } from '../../database/transaction.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson,sendJson } from '../../http/json.js'
import type { Route } from '../../routes.js'
import { readFields } from './accountInput.js'
import { readDecimal,readText } from './validation.js'
import { writeAudit } from '../models/audit.js'

function businessDate(value:unknown) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)
    throw new HttpError(400,'Enter a valid business date.')
  return value
}
export const financeRecords:Route['handle']=async(request,response,principal,params)=>{
  if(!principal)throw new HttpError(401,'Authentication required')
  const userId=principal.userId,shopId=await requireRouteShop(userId,params,'finance.manage')
  if(request.method==='GET'){
    const [expenses,shifts,closings,reports]=await Promise.all([
      pool.query("SELECT expense_id id,incurred_on::text date,description,amount,attendance_id shift FROM shop_expenses WHERE shop_id=$1 ORDER BY incurred_on DESC,expense_id DESC",[shopId]),
      pool.query(`SELECT a.attendance_id id,concat_ws(' ',u.first_name,u.last_name) person,time_in AS start,time_out AS finish
        FROM attendance a JOIN users u USING(user_id) WHERE a.shop_id=$1 AND NOT EXISTS(SELECT 1 FROM shift_reconciliations r WHERE r.shop_id=a.shop_id AND r.attendance_id=a.attendance_id)
        ORDER BY time_in DESC`,[shopId]),
      pool.query(`SELECT attendance_id shift,opening_amount opening,expected_amount expected,counted_amount counted,counted_amount-expected_amount variance,note
        FROM shift_reconciliations WHERE shop_id=$1 ORDER BY created_at DESC`,[shopId]),
      pool.query('SELECT report_id id,name,starts_on::text AS "from",ends_on::text AS "to" FROM saved_sales_reports WHERE shop_id=$1 ORDER BY created_at DESC',[shopId]),
    ])
    return sendJson(response,200,{expenses:expenses.rows,shifts:shifts.rows,closings:closings.rows,reports:reports.rows})
  }
  const raw=await readJson(request)
  await withTransaction(async client=>{
    await client.query('SELECT shop_id FROM shops WHERE shop_id=$1 FOR NO KEY UPDATE',[shopId])
    await requireShopPermission(userId,shopId,'finance.manage',client)
    const kind=params.kind
    let recordId:string,tableName:string,action:string
    if(kind==='saved-reports'){
      const fields=readFields(raw,['name','from','to'])
      const name=readText(fields.name,'Report name',150),from=businessDate(fields.from),to=businessDate(fields.to)
      if(from>to)throw new HttpError(400,'End date must follow start date.')
      recordId=(await client.query('INSERT INTO saved_sales_reports(shop_id,created_by,name,starts_on,ends_on) VALUES($1,$2,$3,$4,$5) RETURNING report_id',[shopId,userId,name,from,to])).rows[0].report_id
      tableName='saved_sales_reports';action='SAVE_REPORT_RANGE'
    }else if(kind==='expenses'||kind==='reconciliation'){
      const expense=kind==='expenses'
      const fields=readFields(raw,expense?['shift','description','date','amount']:['shift','opening','counted','note'])
      let shift=null
      if(fields.shift!==null||!expense){
        if(typeof fields.shift!=='string'||!isDatabaseId(fields.shift))throw new HttpError(400,'Choose a shop shift.')
        shift=(await client.query('SELECT attendance_id,user_id,time_in,time_out FROM attendance WHERE shop_id=$1 AND attendance_id=$2 FOR UPDATE',[shopId,fields.shift])).rows[0]
        if(!shift)throw new HttpError(404,'Shift not found.')
        if((await client.query('SELECT 1 FROM shift_reconciliations WHERE shop_id=$1 AND attendance_id=$2',[shopId,shift.attendance_id])).rowCount)
          throw new HttpError(409,'This shift is already reconciled.')
      }
      if(expense){
        const amount=readDecimal(fields.amount,'Expense',10,2),description=readText(fields.description,'Description',1000),date=businessDate(fields.date)
        if(Number(amount)<=0)throw new HttpError(400,'Enter an expense greater than zero.')
        recordId=(await client.query('INSERT INTO shop_expenses(shop_id,recorded_by,incurred_on,description,amount,paid_from_drawer,attendance_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING expense_id',[shopId,userId,date,description,amount,!!shift,shift?.attendance_id??null])).rows[0].expense_id
        tableName='shop_expenses';action='RECORD_EXPENSE'
      }else{
        if(!shift?.time_out)throw new HttpError(409,'Clock out before reconciling the shift.')
        const opening=readDecimal(fields.opening,'Opening cash',10,2),counted=readDecimal(fields.counted,'Counted cash',10,2),note=readText(fields.note,'Note',2000,true)
        if((await client.query(`SELECT 1 FROM attendance WHERE shop_id=$1 AND user_id=$2 AND attendance_id<>$3 AND
          tstzrange(time_in,time_out,'[)') && tstzrange($4,$5,'[)') LIMIT 1`,[shopId,shift.user_id,shift.attendance_id,shift.time_in,shift.time_out])).rowCount)
          throw new HttpError(409,'Correct overlapping attendance records before reconciling.')
        await client.query(`INSERT INTO shift_reconciliations(shop_id,attendance_id,recorded_by,opening_amount,counted_amount,note,expected_amount)
          SELECT $1,$2,$3,$4,$5,$6,$4::numeric+
          coalesce((SELECT sum(amount) FROM payments WHERE shop_id=$1 AND received_by_user_id=$7 AND payment_method='CASH' AND status='COMPLETED' AND paid_at >= $8 AND paid_at < $9),0)-
          coalesce((SELECT sum(r.amount) FROM refunds r JOIN payments p USING(shop_id,payment_id) WHERE r.shop_id=$1 AND r.processed_by_user_id=$7 AND p.payment_method='CASH' AND refunded_at >= $8 AND refunded_at < $9),0)-
          coalesce((SELECT sum(amount) FROM shop_expenses WHERE shop_id=$1 AND attendance_id=$2),0)`,[shopId,shift.attendance_id,userId,opening,counted,note,shift.user_id,shift.time_in,shift.time_out])
        recordId=shift.attendance_id;tableName='shift_reconciliations';action='RECONCILE_SHIFT'
      }
    }else throw new HttpError(404,'Not found')
    await writeAudit(client,{shopId,userId,action,tableName,recordId,before:null,after:{id:recordId}})
  })
  response.writeHead(204).end()
}
