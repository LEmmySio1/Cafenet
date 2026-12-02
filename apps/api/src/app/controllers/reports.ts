import { canPerform, requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { HttpError } from '../../http/errors.js'
import { sendJson } from '../../http/json.js'
import type { Route } from '../../routes.js'

const period = `WITH bounds AS (
  SELECT COALESCE($2::date,(now() AT TIME ZONE timezone)::date)::timestamp AT TIME ZONE timezone AS start,
    (COALESCE($3::date,(now() AT TIME ZONE timezone)::date)+1)::timestamp AT TIME ZONE timezone AS finish
  FROM shops WHERE shop_id=$1)`
const sales = `, receipts AS (
  SELECT p.order_id,p.payment_method,p.amount,COALESCE((SELECT sum(r.amount) FROM refunds r
    WHERE r.shop_id=p.shop_id AND r.payment_id=p.payment_id),0) AS refunded
  FROM payments p JOIN orders o USING(shop_id,order_id),bounds
  WHERE o.shop_id=$1 AND o.status='SERVED' AND p.status='COMPLETED' AND o.served_at >= start AND o.served_at < finish),
  totals AS (SELECT order_id,sum(amount-refunded) net,sum(refunded) refunded FROM receipts GROUP BY order_id)`

function date(value: string | null) {
  if (!value) return null
  const parsed = new Date(value + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0,10)!==value)
    throw new HttpError(400,'Enter a valid date.')
  return value
}

export const getReport: Route['handle'] = async (request,response,principal,params) => {
  if (!principal) throw new HttpError(401,'Authentication required')
  const kind=params.kind
  if (!['sales','best-sellers','audit','dashboard'].includes(kind ?? '')) throw new HttpError(404,'Not found')
  const shopId=await requireRouteShop(principal.userId,params,kind==='audit'?'audit.view':kind==='dashboard'?'pos.use':'finance.view')
  const query=new URL(request.url ?? '/', 'http://localhost').searchParams
  const from=date(query.get('from')), to=date(query.get('to'))
  if (Boolean(from)!==Boolean(to) || (from && to && from>to)) throw new HttpError(400,'Choose a start and end date in order.')
  const values=[shopId,from,to]
  if (kind==='dashboard') {
    const result=await pool.query(period+` SELECT
      (SELECT count(*) FROM orders WHERE shop_id=$1 AND status IN ('PLACED','PREPARING')) AS "Open orders",
      (SELECT count(*) FROM orders,bounds WHERE shop_id=$1 AND created_by_user_id=$4 AND created_at>=start AND created_at<finish) AS "My orders",
      (SELECT count(*) FROM notifications n JOIN notification_recipients r USING(shop_id,notification_id)
       WHERE n.shop_id=$1 AND r.user_id=$4 AND n.resolved_at IS NULL) AS "Open alerts"`,[...values,principal.userId])
    const role = await requireShopPermission(principal.userId, shopId, 'pos.use')
    if (!canPerform(role, 'finance.view')) return sendJson(response, 200, { Overview: result.rows })
    const trend = await pool.query(`WITH calendar AS (
      SELECT timezone, currency, (now() AT TIME ZONE timezone)::date AS today FROM shops WHERE shop_id=$1
    ), bounds AS (
      SELECT (today-6)::timestamp AT TIME ZONE timezone AS start,
        (today+1)::timestamp AT TIME ZONE timezone AS finish FROM calendar
    )` + sales + `, daily AS (
      SELECT (o.served_at AT TIME ZONE c.timezone)::date AS day, count(*) AS served, sum(t.net) AS net
      FROM totals t JOIN orders o USING(order_id) CROSS JOIN calendar c GROUP BY 1
    )
    SELECT to_char(c.today-n.offset_day,'YYYY-MM-DD') AS day, c.currency,
      coalesce(d.served,0)::text AS served, coalesce(d.net,0)::text AS net
    FROM calendar c CROSS JOIN generate_series(0,6) AS n(offset_day)
    LEFT JOIN daily d ON d.day=c.today-n.offset_day ORDER BY day`, [shopId])
    return sendJson(response, 200, { Overview: result.rows, Trend: trend.rows })
  }
  if (kind==='audit') {
    const page=Number(query.get('page') ?? 1)
    if (!Number.isSafeInteger(page)||page<1||page>100000) throw new HttpError(400,'Invalid page.')
    const result=await pool.query(period+` SELECT a.created_at AS "Time",a.action AS "Action",
      COALESCE(u.first_name||' '||u.last_name,'System') AS "Person",a.table_name AS "Table",a.record_id AS "Record",
      a.old_values AS "Before",a.new_values AS "After" FROM audit_logs a LEFT JOIN users u USING(user_id),bounds
      WHERE a.shop_id=$1 AND ($2::date IS NULL OR (a.created_at>=start AND a.created_at<finish))
      AND (a.action ILIKE '%'||$4||'%' OR concat_ws(' ',u.first_name,u.last_name) ILIKE '%'||$4||'%')
      ORDER BY a.created_at DESC,a.audit_id DESC LIMIT 50 OFFSET $5`,[...values,(query.get('search')??'').slice(0,150),(page-1)*50])
    return sendJson(response,200,{Entries:result.rows})
  }
  if(kind==='best-sellers') {
    const result=await pool.query(period+sales+` SELECT i.drink_name_snapshot AS "Drink",i.variant_name_snapshot AS "Size",
      sum(i.quantity) AS "Quantity",sum(i.line_total) AS "Gross item sales" FROM order_items i JOIN totals t USING(order_id)
      WHERE i.shop_id=$1 GROUP BY i.variant_id,i.drink_name_snapshot,i.variant_name_snapshot
      ORDER BY CASE WHEN $4='sales' THEN sum(i.line_total) ELSE sum(i.quantity) END DESC,
        sum(i.line_total) DESC,i.drink_name_snapshot,i.variant_name_snapshot`,[...values,query.get('sort')??'quantity'])
    return sendJson(response,200,{'Best sellers':result.rows})
  }
  const result=await pool.query(period+sales+` SELECT
    (SELECT row_to_json(summary) FROM (SELECT count(*) AS "Served orders",coalesce(sum(o.subtotal),0)::text AS "Gross sales",
      coalesce(sum(o.discount_amount),0)::text AS "Order discounts",coalesce(sum(t.refunded),0)::text AS "Refunds",
      coalesce(sum(t.net),0)::text AS "Net sales",coalesce(round(avg(t.net),2),0)::text AS "Average order",
      (SELECT count(*) FROM orders,bounds WHERE shop_id=$1 AND status='CANCELLED' AND cancelled_at>=start AND cancelled_at<finish) AS "Cancelled orders",
      (SELECT coalesce(sum(r.amount),0.00)::text
       FROM refunds r JOIN payments p USING(shop_id,payment_id) JOIN orders cancelled USING(shop_id,order_id),bounds
       WHERE r.shop_id=$1 AND p.status='COMPLETED' AND cancelled.status='CANCELLED'
         AND r.refunded_at>=start AND r.refunded_at<finish) AS "Cancelled-order refunds"
      FROM totals t JOIN orders o USING(order_id)) summary) AS summary,
    (SELECT json_agg(m) FROM (SELECT payment_method AS "Method",sum(amount-refunded)::text AS "Net sales" FROM receipts GROUP BY payment_method ORDER BY payment_method) m) AS methods,
    (SELECT json_agg(c) FROM (SELECT concat_ws(' ',u.first_name,u.last_name) AS "Cashier",count(*) AS "Orders",sum(t.net)::text AS "Net sales"
      FROM totals t JOIN orders o USING(order_id) JOIN users u ON u.user_id=o.created_by_user_id GROUP BY u.user_id ORDER BY sum(t.net) DESC) c) AS cashiers`,values)
  const {summary,methods,cashiers}=result.rows[0]
  sendJson(response,200,{Summary:[summary],'Payment methods':methods??[],Cashiers:cashiers??[]})
}
