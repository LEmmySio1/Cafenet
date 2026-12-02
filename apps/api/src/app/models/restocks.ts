import type { PoolClient } from 'pg'
import { pool } from '../../database/database.js'

export type ReceivedItem = { ingredientId: string; quantityReceived: string; unitCost: string; expiryDate: string; batchCode: string | null }
export type RestockInput = { supplierId: string | null; receivedAt: Date; referenceNumber: string | null; notes: string | null; items: ReceivedItem[] }
export type RequestedItem = { ingredientId: string; quantityRequested: string }
export type RequestInput = { notes: string | null; items: RequestedItem[] }
export type ReviewStatus = 'APPROVED' | 'REJECTED'
type Restock = {
  restockId: string; supplierId: string | null; supplierName: string | null; receivedAt: Date; receivedByName: string
  referenceNumber: string | null; notes: string | null; items: Batch[]
}
type Batch = Omit<ReceivedItem, 'batchCode' | 'unitCost'> & {
  batchId: string; ingredientName: string; unitSymbol: string; batchCode: string; unitCost?: string; quantityRemaining: string
}
type RestockRequest = {
  requestId: string; status: 'PENDING' | ReviewStatus | 'CANCELLED'; notes: string | null; requestedByUserId: string
  requestedByName: string; createdAt: Date; reviewedAt: Date | null; reviewedByName: string | null; reviewNotes: string | null
  items: Array<RequestedItem & { ingredientName: string; unitSymbol: string }>
}

export async function shopBusinessDate(client: PoolClient, shopId: string): Promise<string> {
  const { rows } = await client.query<{ today: string }>(
    `SELECT TO_CHAR(statement_timestamp() AT TIME ZONE timezone, 'YYYY-MM-DD') AS today FROM shops WHERE shop_id = $1`, [shopId])
  return rows[0]!.today
}

export async function readRestocks(shopId: string, id: string | null = null, db: PoolClient | typeof pool = pool, page = 1): Promise<Restock[]> {
  const { rows } = await db.query<Restock>(
    `SELECT r.restock_id::text AS "restockId", r.supplier_id::text AS "supplierId", s.name AS "supplierName",
       r.received_at AS "receivedAt", CONCAT_WS(' ', u.first_name, u.last_name) AS "receivedByName",
       r.reference_number AS "referenceNumber", r.notes, COALESCE(items.list, '[]'::jsonb) AS items
     FROM (
       SELECT * FROM restocks WHERE shop_id = $1 AND ($2::bigint IS NULL OR restock_id = $2)
       ORDER BY received_at DESC, restock_id DESC LIMIT 25 OFFSET $3
     ) r JOIN users u ON u.user_id = r.received_by_user_id
     LEFT JOIN suppliers s ON s.shop_id = r.shop_id AND s.supplier_id = r.supplier_id
     LEFT JOIN LATERAL (
       SELECT jsonb_agg(jsonb_build_object('ingredientId', i.ingredient_id::text, 'ingredientName', i.name,
         'unitSymbol', unit.symbol, 'batchId', b.batch_id::text, 'batchCode', b.batch_code,
         'quantityReceived', b.quantity_received::text, 'quantityRemaining', b.quantity_remaining::text,
         'unitCost', ri.unit_cost::text, 'expiryDate', TO_CHAR(b.expiry_date, 'YYYY-MM-DD')) ORDER BY b.batch_id) AS list
       FROM restock_items ri JOIN ingredients i ON i.shop_id = ri.shop_id AND i.ingredient_id = ri.ingredient_id
       JOIN units unit ON unit.unit_id = i.unit_id
       JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
       WHERE ri.shop_id = r.shop_id AND ri.restock_id = r.restock_id
     ) items ON TRUE
     ORDER BY r.received_at DESC, r.restock_id DESC`, [shopId, id, (page - 1) * 25])
  return rows
}

export async function readIngredientBatches(shopId: string, id: string, canManage: boolean): Promise<Batch[]> {
  const { rows } = await pool.query<Batch>(
    `SELECT i.ingredient_id::text AS "ingredientId", i.name AS "ingredientName", u.symbol AS "unitSymbol",
       b.batch_id::text AS "batchId", b.batch_code AS "batchCode", b.quantity_received AS "quantityReceived",
       b.quantity_remaining AS "quantityRemaining", TO_CHAR(b.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
       CASE WHEN $3 THEN ri.unit_cost END AS "unitCost"
     FROM ingredients i JOIN units u ON u.unit_id = i.unit_id
     JOIN restock_items ri ON ri.shop_id = i.shop_id AND ri.ingredient_id = i.ingredient_id
     JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
     WHERE i.shop_id = $1 AND i.ingredient_id = $2
     ORDER BY b.expiry_date, b.batch_id`, [shopId, id, canManage])
  return canManage ? rows : rows.map(({ unitCost: _cost, ...batch }) => batch)
}

export async function insertRestock(client: PoolClient, shopId: string, userId: string, input: RestockInput): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO restocks (shop_id, supplier_id, received_by_user_id, received_at, reference_number, notes)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING restock_id::text AS id`,
    [shopId, input.supplierId, userId, input.receivedAt, input.referenceNumber, input.notes])
  return rows[0]!.id
}

export async function insertRestockBatch(
  client: PoolClient, shopId: string, userId: string, restockId: string, item: ReceivedItem, code: string,
): Promise<void> {
  await client.query(
    `WITH received AS (
       INSERT INTO restock_items (shop_id, restock_id, ingredient_id, quantity_received, unit_cost)
       VALUES ($1,$2,$3,$4,$5) RETURNING restock_item_id
     ), batch AS (
       INSERT INTO ingredient_batches (shop_id, restock_item_id, batch_code, quantity_received, quantity_remaining, expiry_date)
       SELECT $1, restock_item_id, $6, $4, $4, $7 FROM received RETURNING batch_id
     )
     INSERT INTO stock_movements (shop_id, batch_id, recorded_by_user_id, movement_type, quantity_change)
     SELECT $1, batch_id, $8, 'RESTOCK', $4 FROM batch`,
    [shopId, restockId, item.ingredientId, item.quantityReceived, item.unitCost, code, item.expiryDate, userId])
}

export async function readRestockRequests(
  shopId: string, visibleToUserId: string | null, id: string | null = null, db: PoolClient | typeof pool = pool,
): Promise<RestockRequest[]> {
  const { rows } = await db.query<RestockRequest>(
    `SELECT r.request_id::text AS "requestId", r.status, r.notes, r.requested_by_user_id::text AS "requestedByUserId",
       CONCAT_WS(' ', requester.first_name, requester.last_name) AS "requestedByName", r.created_at AS "createdAt",
       r.reviewed_at AS "reviewedAt", CASE WHEN reviewer.user_id IS NOT NULL THEN
         CONCAT_WS(' ', reviewer.first_name, reviewer.last_name) END AS "reviewedByName",
       r.review_notes AS "reviewNotes", COALESCE(details.items, '[]'::jsonb) AS items
     FROM restock_requests r JOIN users requester ON requester.user_id = r.requested_by_user_id
     LEFT JOIN users reviewer ON reviewer.user_id = r.reviewed_by_user_id
     LEFT JOIN LATERAL (
       SELECT jsonb_agg(jsonb_build_object('ingredientId', i.ingredient_id::text, 'ingredientName', i.name,
         'unitSymbol', u.symbol, 'quantityRequested', item.quantity_requested::text) ORDER BY item.request_item_id) AS items
       FROM restock_request_items item JOIN ingredients i ON i.shop_id = item.shop_id AND i.ingredient_id = item.ingredient_id
       JOIN units u ON u.unit_id = i.unit_id WHERE item.shop_id = r.shop_id AND item.request_id = r.request_id
     ) details ON TRUE
     WHERE r.shop_id = $1 AND ($2::bigint IS NULL OR r.requested_by_user_id = $2)
       AND ($3::bigint IS NULL OR r.request_id = $3) ORDER BY r.created_at DESC, r.request_id DESC`,
    [shopId, visibleToUserId, id])
  return rows
}

export async function insertRestockRequest(client: PoolClient, shopId: string, userId: string, input: RequestInput): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO restock_requests (shop_id, requested_by_user_id, notes) VALUES ($1,$2,$3) RETURNING request_id::text AS id`,
    [shopId, userId, input.notes])
  const id = rows[0]!.id
  await client.query(
    `INSERT INTO restock_request_items (shop_id, request_id, ingredient_id, quantity_requested)
     SELECT $1, $2, ingredient_id, quantity FROM unnest($3::bigint[], $4::numeric[]) AS item(ingredient_id,quantity)`,
    [shopId, id, input.items.map(item => item.ingredientId), input.items.map(item => item.quantityRequested)])
  return id
}

export async function lockRestockRequest(client: PoolClient, shopId: string, id: string): Promise<string | null> {
  const { rows } = await client.query<{ status: string }>(
    'SELECT status FROM restock_requests WHERE shop_id = $1 AND request_id = $2 FOR UPDATE', [shopId, id])
  return rows[0]?.status ?? null
}

export async function setRestockReview(client: PoolClient, shopId: string, id: string, actor: string, status: ReviewStatus, notes: string | null): Promise<void> {
  await client.query(
    `UPDATE restock_requests SET status = $3, reviewed_by_user_id = $4, reviewed_at = clock_timestamp(), review_notes = $5
     WHERE shop_id = $1 AND request_id = $2`, [shopId, id, status, actor, notes])
}
