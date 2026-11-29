import { requireRouteShop, requireShopPermission, type ShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { withTransaction } from '../../database/transaction.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import type { Route } from '../../routes.js'
import { writeAudit } from '../models/audit.js'
import { readFields } from './accountInput.js'
import { readText } from './validation.js'

const permissions:Record<string,ShopPermission>={
  attendance:'attendance.manage','my-attendance':'attendance.own',schedules:'schedules.manage','my-schedule':'schedule.own',
  'clock-in':'attendance.own','clock-out':'attendance.own','correct-attendance':'attendance.manage','assign-shift':'schedules.manage',
}
function instant(value:unknown) {
  if(typeof value!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value))) throw new HttpError(400,'Enter a valid date and time.')
  return new Date(value)
}
export const workforce:Route['handle']=async(request,response,principal,params)=>{
  const kind=params.kind??''
  if(!Object.hasOwn(permissions,kind))throw new HttpError(404,'Not found')
  if(!principal)throw new HttpError(401,'Authentication required')
  const userId=principal.userId
  const permission=permissions[kind]!
  const shopId=await requireRouteShop(userId,params,permission)
  if(request.method==='GET'){
    const own=kind==='my-attendance'||kind==='my-schedule'
    if(kind==='attendance'||kind==='my-attendance'){
      const q=new URL(request.url??'/','http://localhost').searchParams
      const from=q.get('from'),to=q.get('to')
      for(const date of [from,to]) if(date && (!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw new HttpError(400,'Invalid attendance date.')
      if(from && to && from>to)throw new HttpError(400,'Start date must precede end date.')
      const {rows}=await pool.query(`SELECT attendance_id id,concat_ws(' ',first_name,last_name) person,time_in AS "start",time_out AS "end"
        FROM attendance a JOIN users USING(user_id) JOIN shops USING(shop_id) WHERE a.shop_id=$1 AND ($2::bigint IS NULL OR a.user_id=$2)
        AND ($3::date IS NULL OR time_in >= $3::date::timestamp AT TIME ZONE timezone)
        AND ($4::date IS NULL OR time_in < ($4::date+1)::timestamp AT TIME ZONE timezone) ORDER BY time_in DESC,attendance_id DESC`,[shopId,own?userId:null,from,to])
      return sendJson(response,200,rows)
    }
    if(kind==='schedules'||kind==='my-schedule'){
      const {rows}=await pool.query(`SELECT a.assignment_id id,concat_ws(' ',first_name,last_name) person,s.starts_at AS "start",s.ends_at AS "end",s.notes
        FROM schedules s JOIN schedule_assignments a USING(shop_id,schedule_id) JOIN users u ON u.user_id=a.user_id
        WHERE s.shop_id=$1 AND ($2::bigint IS NULL OR (a.user_id=$2 AND s.ends_at>=now())) ORDER BY s.starts_at,a.assignment_id`,[shopId,own?userId:null])
      return sendJson(response,200,rows)
    }
    throw new HttpError(404,'Not found')
  }
  const raw=await readJson(request)
  await withTransaction(async client=>{
    await client.query('SELECT membership_id FROM shop_memberships WHERE shop_id=$1 AND user_id=$2 FOR UPDATE',[shopId,userId])
    await requireShopPermission(userId,shopId,permission,client)
    if(kind==='clock-in'||kind==='clock-out'){
      readFields(raw,[])
      const sql=kind==='clock-in'?`INSERT INTO attendance(shop_id,user_id,time_in) SELECT $1,$2,now() WHERE NOT EXISTS
        (SELECT 1 FROM attendance WHERE shop_id=$1 AND user_id=$2 AND time_out IS NULL) RETURNING attendance_id`:
        'UPDATE attendance SET time_out=now() WHERE shop_id=$1 AND user_id=$2 AND time_out IS NULL RETURNING attendance_id'
      if(!(await client.query(sql,[shopId,userId])).rowCount)throw new HttpError(409,kind==='clock-in'?'Already clocked in.':'No open attendance record.')
      return
    }
    if(kind==='assign-shift'){
      const fields=readFields(raw,['membershipId','start','end','notes'])
      const start=instant(fields.start),end=instant(fields.end)
      if(end<=start||typeof fields.membershipId!=='string'||!isDatabaseId(fields.membershipId))throw new HttpError(400,'Choose a member and valid shift times.')
      const member=(await client.query("SELECT m.user_id FROM shop_memberships m JOIN users u USING(user_id) WHERE shop_id=$1 AND membership_id=$2 AND m.status='ACTIVE' AND u.is_active FOR SHARE OF m,u",[shopId,fields.membershipId])).rows[0]
      if(!member)throw new HttpError(400,'Choose an active shop member.')
      const notes=readText(fields.notes,'Notes',2000,true)
      const shift=(await client.query('INSERT INTO schedules(shop_id,created_by_user_id,starts_at,ends_at,notes) VALUES($1,$2,$3,$4,$5) RETURNING schedule_id',[shopId,userId,start,end,notes])).rows[0]
      await client.query('INSERT INTO schedule_assignments(shop_id,schedule_id,user_id) VALUES($1,$2,$3)',[shopId,shift.schedule_id,member.user_id])
      await writeAudit(client,{shopId,userId,action:'ASSIGN_SHIFT',recordId:shift.schedule_id,tableName:'schedules',before:null,after:{start,end,assignedTo:member.user_id}})
      return
    }
    if(kind==='correct-attendance'){
      const fields=readFields(raw,['id','start','end','reason'])
      const start=instant(fields.start),end=fields.end===null?null:instant(fields.end)
      const reason=readText(fields.reason,'Reason',2000)
      if(typeof fields.id!=='string'||!isDatabaseId(fields.id)||(end && end<start))throw new HttpError(400,'Invalid attendance correction.')
      const before=(await client.query('SELECT time_in,time_out FROM attendance WHERE shop_id=$1 AND attendance_id=$2 FOR UPDATE',[shopId,fields.id])).rows[0]
      if(!before)throw new HttpError(404,'Attendance not found.')
      try {await client.query('UPDATE attendance SET time_in=$3,time_out=$4 WHERE shop_id=$1 AND attendance_id=$2',[shopId,fields.id,start,end])}
      catch(error){if(error && typeof error==='object' && 'code' in error && error.code==='23505')throw new HttpError(409,'This member already has an open attendance record.');throw error}
      await writeAudit(client,{shopId,userId,action:'CORRECT_ATTENDANCE',recordId:fields.id,tableName:'attendance',before,after:{start,end,reason}})
      return
    }
    throw new HttpError(404,'Not found')
  })
  response.writeHead(204).end()
}
