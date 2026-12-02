import type { PoolClient } from 'pg'
import { pool } from '../../database/database.js'

export const paymentMethods = ['CASH', 'GCASH', 'MAYA', 'CARD', 'BANK_TRANSFER'] as const
export type PaymentMethod = typeof paymentMethods[number]
export type OrderStatus = 'PLACED' | 'PREPARING' | 'SERVED' | 'CANCELLED'
export type OrderLineInput = { variantId: string; quantity: number; notes: string | null }
export type OrderInput = {
  checkoutKey: string
  lines: OrderLineInput[]
  discountAmount: string
  discountReason?: string
  payment: { method: PaymentMethod; amountTendered: string; referenceNumber: string | null }
}
type SellableVariant = { variantId: string; variantName: string; drinkName: string; sellingPrice: string; isActive: boolean }
type OrderRecipe = { variantId: string; ingredientId: string; quantityRequired: string }
type OrderClock = { placedAt: Date; today: string; prefix: string }
export type StockAllocation = { batchId: string; orderItemId: string; quantityChange: string }
type ReceiptHead = {
  orderId: string; orderNumber: string; status: OrderStatus; createdAt: Date; shopName: string; shopAddress: string | null
  currency: string; timezone: string; cashierName: string; subtotal: string; discountAmount: string; taxAmount: string; totalAmount: string
  paymentMethod: PaymentMethod | null; amountTendered: string | null; changeAmount: string | null; referenceNumber: string | null
  cancellationReason: string | null; cancelledAt: Date | null; refundedAmount: string
}
type ReceiptLine = { drinkName: string; variantName: string; quantity: number; unitPrice: string; lineTotal: string; notes: string | null }

export async function findCheckout(shopId: string, userId: string, checkoutKey: string, database: Pick<PoolClient, 'query'> = pool) {
  const { rows } = await database.query<{ orderId: string; orderNumber: string; checkoutHash: string }>(
    `SELECT order_id AS "orderId", order_number AS "orderNumber", checkout_hash AS "checkoutHash"
     FROM orders WHERE shop_id = $1 AND created_by_user_id = $2 AND checkout_key = $3`,
    [shopId, userId, checkoutKey],
  )
  return rows[0] ?? null
}

export async function lockShopForOrder(client: PoolClient, shopId: string): Promise<void> {
  await client.query('SELECT 1 FROM shops WHERE shop_id = $1 FOR NO KEY UPDATE', [shopId])
}

export async function readOrderClock(client: PoolClient, shopId: string): Promise<OrderClock> {
  const { rows } = await client.query<OrderClock>(`
    SELECT statement_timestamp() AS "placedAt",
      TO_CHAR(statement_timestamp() AT TIME ZONE timezone, 'YYYY-MM-DD') AS today,
      TO_CHAR(statement_timestamp() AT TIME ZONE timezone, 'YYYYMMDD') AS prefix
    FROM shops WHERE shop_id = $1`, [shopId])
  return rows[0]!
}

export async function nextOrderNumber(client: PoolClient, shopId: string, prefix: string): Promise<string> {
  const { rows } = await client.query<{ candidate: string }>(
    `SELECT (COALESCE(MAX(CASE WHEN order_number ~ '^[0-9]{8}-[0-9]{1,16}$'
         THEN SPLIT_PART(order_number, '-', 2)::bigint END), 0) + 1)::text AS candidate
     FROM orders WHERE shop_id = $1 AND order_number LIKE $2 || '-%'`, [shopId, prefix])
  return `${prefix}-${rows[0]!.candidate.padStart(4, '0')}`
}

export async function lockSellableVariants(client: PoolClient, shopId: string, variantIds: string[]): Promise<SellableVariant[]> {
  const { rows } = await client.query<SellableVariant>(`
    SELECT v.variant_id::text AS "variantId", v.name AS "variantName", d.name AS "drinkName",
      v.selling_price AS "sellingPrice", (v.is_active AND d.is_active) AS "isActive"
    FROM drinks d JOIN drink_variants v ON v.shop_id = d.shop_id AND v.drink_id = d.drink_id
    WHERE d.shop_id = $1 AND v.variant_id = ANY($2::bigint[])
    ORDER BY d.drink_id, v.variant_id FOR SHARE OF d, v`, [shopId, variantIds])
  return rows
}

export async function orderRecipes(client: PoolClient, shopId: string, variantIds: string[]): Promise<OrderRecipe[]> {
  const { rows } = await client.query<OrderRecipe>(`
    SELECT variant_id::text AS "variantId", ingredient_id::text AS "ingredientId", quantity_required AS "quantityRequired"
    FROM recipe_items WHERE shop_id = $1 AND variant_id = ANY($2::bigint[])
    ORDER BY variant_id, ingredient_id`, [shopId, variantIds])
  return rows
}

export async function insertOrder(
  client: PoolClient, shopId: string, cashierId: string, orderNumber: string, placedAt: Date,
  totals: { subtotal: string; discountAmount: string; totalAmount: string },
): Promise<string> {
  const { rows } = await client.query<{ orderId: string }>(`
    INSERT INTO orders (shop_id, order_number, created_by_user_id, created_at, subtotal, discount_amount, total_amount)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING order_id::text AS "orderId"`,
    [shopId, orderNumber, cashierId, placedAt, totals.subtotal, totals.discountAmount, totals.totalAmount])
  return rows[0]!.orderId
}

export async function insertOrderLine(
  client: PoolClient, shopId: string, orderId: string, variant: SellableVariant, input: OrderLineInput, lineTotal: string,
): Promise<string> {
  const { rows } = await client.query<{ itemId: string }>(`
    INSERT INTO order_items (shop_id, order_id, variant_id, drink_name_snapshot, variant_name_snapshot,
      quantity, unit_price, line_total, notes)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING order_item_id::text AS "itemId"`,
    [shopId, orderId, variant.variantId, variant.drinkName, variant.variantName,
      input.quantity, variant.sellingPrice, lineTotal, input.notes])
  return rows[0]!.itemId
}

export async function insertOrderPayment(
  client: PoolClient, shopId: string, orderId: string, cashierId: string,
  payment: OrderInput['payment'], total: string, change: string | null, placedAt: Date,
): Promise<void> {
  await client.query(`
    INSERT INTO payments (shop_id, order_id, received_by_user_id, payment_method, amount, status, reference_number,
      amount_tendered, change_amount, paid_at)
    VALUES ($1,$2,$3,$4,$5,'COMPLETED',$6,$7,$8,$9)`,
    [shopId, orderId, cashierId, payment.method, total, payment.referenceNumber,
      payment.method === 'CASH' ? payment.amountTendered : null, change, placedAt])
}

export async function writeOrderStatus(
  client: PoolClient, shopId: string, orderId: string, userId: string, from: OrderStatus | null, to: OrderStatus, reason: string | null, disposition?: Disposition[],
): Promise<void> {
  await client.query(`
    INSERT INTO order_status_history (shop_id, order_id, changed_by_user_id, previous_status, new_status, reason, stock_disposition)
    VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`, [shopId, orderId, userId, from, to, reason, disposition ? JSON.stringify(disposition) : null])
}

export async function writeOrderUsage(client: PoolClient, shopId: string, userId: string, allocations: StockAllocation[]): Promise<void> {
  await client.query(`
    INSERT INTO stock_movements (shop_id, recorded_by_user_id, batch_id, order_item_id, movement_type, quantity_change)
    SELECT $1, $2, batch_id, item_id, 'ORDER_USAGE', quantity
    FROM unnest($3::bigint[], $4::bigint[], $5::numeric[]) AS deductions(batch_id,item_id,quantity)`,
    [shopId, userId, allocations.map(row => row.batchId), allocations.map(row => row.orderItemId), allocations.map(row => row.quantityChange)])
}

export async function getReceipt(
  shopId: string, orderId: string, userId: string, canSeeAll: boolean,
): Promise<(ReceiptHead & { lines: ReceiptLine[] }) | null> {
  const { rows } = await pool.query<ReceiptHead & { lines: ReceiptLine[] }>(`
    SELECT o.order_id::text AS "orderId", o.order_number AS "orderNumber", o.status, o.created_at AS "createdAt",
      s.name AS "shopName", s.address AS "shopAddress", s.currency, s.timezone,
      CONCAT_WS(' ', u.first_name, u.last_name) AS "cashierName", o.subtotal,
      o.discount_amount AS "discountAmount", o.tax_amount AS "taxAmount", o.total_amount AS "totalAmount",
      p.payment_method AS "paymentMethod", p.amount_tendered AS "amountTendered", p.change_amount AS "changeAmount",
      p.reference_number AS "referenceNumber", o.cancellation_reason AS "cancellationReason",
      o.cancelled_at AS "cancelledAt", COALESCE((SELECT SUM(r.amount) FROM refunds r JOIN payments paid
        ON paid.shop_id = r.shop_id AND paid.payment_id = r.payment_id
        WHERE paid.shop_id = o.shop_id AND paid.order_id = o.order_id), 0.00) AS "refundedAmount", COALESCE(items.lines, '[]'::jsonb) AS lines
    FROM orders o JOIN shops s ON s.shop_id = o.shop_id JOIN users u ON u.user_id = o.created_by_user_id
    LEFT JOIN LATERAL (
      SELECT payment_method, amount_tendered, change_amount, reference_number
      FROM payments WHERE shop_id = o.shop_id AND order_id = o.order_id AND status = 'COMPLETED'
      ORDER BY payment_id LIMIT 1
    ) p ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('drinkName', drink_name_snapshot, 'variantName', variant_name_snapshot,
        'quantity', quantity, 'unitPrice', unit_price::text, 'lineTotal', line_total::text, 'notes', notes)
        ORDER BY order_item_id) AS lines
      FROM order_items WHERE shop_id = o.shop_id AND order_id = o.order_id
    ) items ON TRUE
    WHERE o.shop_id = $1 AND o.order_id = $2 AND ($4 OR o.created_by_user_id = $3
      OR (o.created_at AT TIME ZONE s.timezone)::date = (statement_timestamp() AT TIME ZONE s.timezone)::date)`,
    [shopId, orderId, userId, canSeeAll])
  return rows[0] ?? null
}

export type OrderFilters = {
  status: OrderStatus | null; date: 'today' | 'yesterday' | 'week' | 'custom' | null
  from: string | null; to: string | null; search: string; page: number; pageSize: number
}
export type Deduction = {
  movementId: string; orderItemId: string; batchId: string; ingredientId: string
  ingredientName: string; batchCode: string; unitSymbol: string; quantityUsed: string; expiryDate: string
  quantityReceived: string; quantityRemaining: string
}
export type Disposition = Pick<Deduction, 'movementId' | 'orderItemId' | 'batchId' | 'ingredientId' | 'quantityUsed'> & {
  quantityReturned: string; quantityKept: string; limitedBy: 'EXPIRED' | 'CAPACITY' | null
}

export async function listOrders(shopId: string, userId: string, all: boolean, filters: OrderFilters) {
  const { rows } = await pool.query<{
    orders: object[]; total: number; timezone: string; currency: string; orderDelayMinutes: number
  }>(`
    WITH scope AS (
      SELECT shop_id, timezone, currency, order_delay_minutes,
        (statement_timestamp() AT TIME ZONE timezone)::date AS today
      FROM shops WHERE shop_id = $1
    ), matches AS (
      SELECT o.order_id, o.order_number, o.status, o.created_at, o.total_amount,
        CONCAT_WS(' ', u.first_name, u.last_name) AS cashier
      FROM scope s JOIN orders o ON o.shop_id = s.shop_id
      JOIN users u ON u.user_id = o.created_by_user_id
      CROSS JOIN LATERAL (SELECT (o.created_at AT TIME ZONE s.timezone)::date AS day) dates
      WHERE ($3 OR o.created_by_user_id = $2 OR dates.day = s.today)
        AND ($4::text IS NULL OR o.status = $4)
        AND CASE $5::text
           WHEN 'today' THEN dates.day = s.today
           WHEN 'yesterday' THEN dates.day = s.today - 1
           WHEN 'week' THEN dates.day >= DATE_TRUNC('week', s.today::timestamp)::date
                AND dates.day < DATE_TRUNC('week', s.today::timestamp)::date + 7
           WHEN 'custom' THEN dates.day BETWEEN $6::date AND $7::date ELSE TRUE END
        AND ($8 = '' OR STRPOS(LOWER(CONCAT_WS(' ', u.first_name, u.last_name)), LOWER($8)) > 0
          OR STRPOS(LOWER(o.order_number), LOWER($8)) > 0
          OR EXISTS (SELECT 1 FROM order_items i WHERE i.shop_id = o.shop_id AND i.order_id = o.order_id
            AND STRPOS(LOWER(i.drink_name_snapshot), LOWER($8)) > 0))
    ), page AS (
      SELECT * FROM matches ORDER BY created_at DESC, order_id DESC LIMIT $9 OFFSET $10
    )
    SELECT s.timezone, s.currency, s.order_delay_minutes AS "orderDelayMinutes",
      (SELECT COUNT(*)::integer FROM matches) AS total,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('orderId', p.order_id::text, 'orderNumber', p.order_number,
        'status', p.status, 'createdAt', p.created_at, 'cashierName', p.cashier,
        'refundDue', p.status='CANCELLED' AND EXISTS (SELECT 1 FROM payments pay WHERE pay.shop_id=s.shop_id AND pay.order_id=p.order_id AND pay.status='COMPLETED' AND pay.amount>COALESCE((SELECT sum(f.amount) FROM refunds f WHERE f.shop_id=pay.shop_id AND f.payment_id=pay.payment_id),0)), 'totalAmount', p.total_amount::text, 'lines', COALESCE(lines.items, '[]'::jsonb))
        ORDER BY p.created_at DESC, p.order_id DESC)
        FROM page p LEFT JOIN LATERAL (
          SELECT jsonb_agg(jsonb_build_object('orderItemId', i.order_item_id::text, 'drinkName', i.drink_name_snapshot,
            'variantName', i.variant_name_snapshot, 'quantity', i.quantity, 'notes', i.notes) ORDER BY i.order_item_id) AS items
          FROM order_items i WHERE i.shop_id = s.shop_id AND i.order_id = p.order_id
        ) lines ON TRUE), '[]'::jsonb) AS orders
    FROM scope s`, [shopId, userId, all, filters.status, filters.date, filters.from, filters.to,
      filters.search, filters.pageSize, (filters.page - 1) * filters.pageSize])
  return { ...rows[0]!, page: filters.page, pageSize: filters.pageSize }
}

export async function lockOrder(client: PoolClient, shopId: string, orderId: string, userId: string, all: boolean): Promise<OrderStatus | null> {
  const { rows } = await client.query<{ status: OrderStatus }>(`
    SELECT o.status FROM orders o JOIN shops s ON s.shop_id = o.shop_id
    WHERE o.shop_id = $1 AND o.order_id = $2 AND ($4 OR o.created_by_user_id = $3
      OR (o.created_at AT TIME ZONE s.timezone)::date = (statement_timestamp() AT TIME ZONE s.timezone)::date)
    FOR UPDATE OF o`, [shopId, orderId, userId, all])
  return rows[0]?.status ?? null
}

export async function advanceOrder(client: PoolClient, shopId: string, orderId: string, userId: string, status: 'PREPARING' | 'SERVED'): Promise<void> {
  await client.query(`
    UPDATE orders SET status = $4::varchar,
      served_by_user_id = CASE WHEN $4::varchar = 'SERVED' THEN $3::bigint END,
      served_at = CASE WHEN $4::varchar = 'SERVED' THEN clock_timestamp() END
    WHERE shop_id = $1 AND order_id = $2`, [shopId, orderId, userId, status])
}

export async function getOrderDeductions(shopId: string, orderId: string, client?: PoolClient, lock = false): Promise<Deduction[]> {
  const sql = `
    SELECT m.movement_id::text AS "movementId", oi.order_item_id::text AS "orderItemId",
      b.batch_id::text AS "batchId", i.ingredient_id::text AS "ingredientId", i.name AS "ingredientName",
      b.batch_code AS "batchCode", u.symbol AS "unitSymbol", -m.quantity_change AS "quantityUsed",
      b.quantity_received AS "quantityReceived", b.quantity_remaining AS "quantityRemaining",
      TO_CHAR(b.expiry_date, 'YYYY-MM-DD') AS "expiryDate"
    FROM orders o JOIN order_items oi ON oi.shop_id = o.shop_id AND oi.order_id = o.order_id
    JOIN stock_movements m ON m.shop_id = oi.shop_id AND m.order_item_id = oi.order_item_id
    JOIN ingredient_batches b ON b.shop_id = m.shop_id AND b.batch_id = m.batch_id
    JOIN restock_items ri ON ri.shop_id = b.shop_id AND ri.restock_item_id = b.restock_item_id
    JOIN ingredients i ON i.shop_id = ri.shop_id AND i.ingredient_id = ri.ingredient_id
    JOIN units u ON u.unit_id = i.unit_id
    WHERE o.shop_id = $1 AND o.order_id = $2 AND m.movement_type = 'ORDER_USAGE'
    ORDER BY i.ingredient_id, b.expiry_date, b.batch_id, m.movement_id`
  const { rows } = await (client ?? pool).query<Deduction>(lock ? sql + ' FOR UPDATE OF b' : sql, [shopId, orderId])
  return rows
}

export async function readCancellationStatus(shopId: string, orderId: string): Promise<{ status: OrderStatus; today: string } | null> {
  const { rows } = await pool.query<{ status: OrderStatus; today: string }>(`
    SELECT o.status, TO_CHAR(statement_timestamp() AT TIME ZONE s.timezone, 'YYYY-MM-DD') AS today
    FROM orders o JOIN shops s ON s.shop_id = o.shop_id WHERE o.shop_id = $1 AND o.order_id = $2`, [shopId, orderId])
  return rows[0] ?? null
}

export async function insertOrderReturns(client: PoolClient, shopId: string, userId: string, reason: string, returns: StockAllocation[]): Promise<void> {
  if (!returns.length) return
  await client.query(`
    INSERT INTO stock_movements (shop_id, recorded_by_user_id, batch_id, order_item_id, movement_type, quantity_change, reason)
    SELECT $1, $2, batch_id, order_item_id, 'ADJUSTMENT', quantity, $3
    FROM unnest($4::bigint[], $5::bigint[], $6::numeric[]) AS recovered(batch_id, order_item_id, quantity)`,
  [shopId, userId, reason, returns.map(row => row.batchId), returns.map(row => row.orderItemId), returns.map(row => row.quantityChange)])
}

export async function lockPayments(client: PoolClient, shopId: string, orderId: string): Promise<string[]> {
  const { rows } = await client.query<{ paymentId: string }>(`
    SELECT payment_id::text AS "paymentId" FROM payments
    WHERE shop_id = $1 AND order_id = $2 AND status = 'COMPLETED' AND amount > 0
    ORDER BY payment_id FOR UPDATE`, [shopId, orderId])
  return rows.map(row => row.paymentId)
}

export async function refundOrderPayments(client: PoolClient, shopId: string, userId: string, paymentIds: string[], reason: string): Promise<number> {
  if (!paymentIds.length) return 0
  const result = await client.query(`
    INSERT INTO refunds (shop_id, payment_id, processed_by_user_id, amount, reason)
    SELECT $1, p.payment_id, $2, p.amount - COALESCE(existing.total, 0), $4
    FROM payments p LEFT JOIN LATERAL (
      SELECT SUM(r.amount) AS total FROM refunds r WHERE r.shop_id = p.shop_id AND r.payment_id = p.payment_id
    ) existing ON TRUE
    WHERE p.shop_id = $1 AND p.payment_id = ANY($3::bigint[]) AND p.amount > COALESCE(existing.total, 0)`,
  [shopId, userId, paymentIds, reason])
  return result.rowCount ?? 0
}

export async function markOrderCancelled(client: PoolClient, shopId: string, orderId: string, reason: string): Promise<void> {
  await client.query(`
    UPDATE orders SET status = 'CANCELLED', cancelled_at = clock_timestamp(), cancellation_reason = $3
    WHERE shop_id = $1 AND order_id = $2`, [shopId, orderId, reason])
}
