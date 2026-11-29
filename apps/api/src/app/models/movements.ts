import type { PoolClient } from 'pg'
import { pool } from '../../database/database.js'
import type { StockBatch } from './inventory.js'

export const movementTypes = ['RESTOCK', 'ORDER_USAGE', 'SPILLAGE', 'SPOILAGE', 'EXPIRY', 'ADJUSTMENT'] as const
export type MovementType = typeof movementTypes[number]
export type WasteType = 'SPILLAGE' | 'SPOILAGE'
export type MovementFilters = {
  ingredientId: string | null; type: MovementType | null; from: string | null; to: string | null; page: number; pageSize: number
}

export async function readIngredientLog(shopId: string, all: boolean, filters: MovementFilters) {
  const { rows } = await pool.query<{ timezone: string; total: number; rows: object[] }>(`
    WITH scope AS (
      SELECT shop_id, timezone, (statement_timestamp() AT TIME ZONE timezone)::date AS today
      FROM shops WHERE shop_id = $1
    ), matches AS (
      SELECT m.movement_id, m.movement_type, m.quantity_change, m.reason, m.created_at,
        b.batch_id, b.batch_code, i.ingredient_id, i.name AS ingredient_name, u.symbol,
        CASE WHEN actor.user_id IS NOT NULL THEN CONCAT_WS(' ', actor.first_name, actor.last_name) END AS actor
      FROM scope s JOIN stock_movements m ON m.shop_id = s.shop_id
      JOIN ingredient_batches b ON b.shop_id = m.shop_id AND b.batch_id = m.batch_id
      JOIN restock_items ri ON ri.shop_id = b.shop_id AND ri.restock_item_id = b.restock_item_id
      JOIN ingredients i ON i.shop_id = ri.shop_id AND i.ingredient_id = ri.ingredient_id
      JOIN units u ON u.unit_id = i.unit_id
      LEFT JOIN users actor ON actor.user_id = m.recorded_by_user_id
      CROSS JOIN LATERAL (SELECT (m.created_at AT TIME ZONE s.timezone)::date AS day) dates
      WHERE ($2 OR dates.day >= s.today - 6)
        AND ($3::bigint IS NULL OR i.ingredient_id = $3)
        AND ($4::text IS NULL OR m.movement_type = $4)
        AND ($5::date IS NULL OR dates.day >= $5)
        AND ($6::date IS NULL OR dates.day <= $6)
    ), page AS (SELECT * FROM matches ORDER BY created_at DESC, movement_id DESC LIMIT $7 OFFSET $8)
    SELECT s.timezone, (SELECT COUNT(*)::integer FROM matches) AS total,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('movementId', p.movement_id::text, 'type', p.movement_type,
        'ingredientId', p.ingredient_id::text, 'ingredientName', p.ingredient_name, 'batchId', p.batch_id::text,
        'batchCode', p.batch_code, 'unitSymbol', p.symbol, 'quantityChange', p.quantity_change::text,
        'reason', p.reason, 'recordedByName', p.actor, 'createdAt', p.created_at)
        ORDER BY p.created_at DESC, p.movement_id DESC) FROM page p), '[]'::jsonb) AS rows
    FROM scope s`, [shopId, all, filters.ingredientId, filters.type, filters.from, filters.to,
      filters.pageSize, (filters.page - 1) * filters.pageSize])
  return { ...rows[0]!, page: filters.page, pageSize: filters.pageSize }
}

export async function getStockBatch(client: PoolClient, shopId: string, batchId: string, lock = false): Promise<StockBatch | null> {
  const sql = `SELECT b.batch_id::text AS "batchId", ri.ingredient_id::text AS "ingredientId",
      b.quantity_remaining AS "quantityRemaining", b.quantity_received AS "quantityReceived",
      TO_CHAR(b.expiry_date, 'YYYY-MM-DD') AS "expiryDate"
    FROM ingredient_batches b JOIN restock_items ri ON ri.shop_id = b.shop_id AND ri.restock_item_id = b.restock_item_id
    WHERE b.shop_id = $1 AND b.batch_id = $2`
  const { rows } = await client.query<StockBatch>(lock ? sql + ' FOR UPDATE OF b' : sql, [shopId, batchId])
  return rows[0] ?? null
}

export async function addStockMovements(
  client: PoolClient, shopId: string, userId: string | null, type: WasteType | 'ADJUSTMENT' | 'EXPIRY', reason: string | null,
  changes: Map<string, string>,
): Promise<string[]> {
  const { rows } = await client.query<{ movementId: string }>(`
    INSERT INTO stock_movements (shop_id, batch_id, recorded_by_user_id, movement_type, quantity_change, reason)
    SELECT $1, batch_id, $2, $3, quantity, $4 FROM unnest($5::bigint[], $6::numeric[]) AS items(batch_id,quantity)
    RETURNING movement_id::text AS "movementId"`, [shopId, userId, type, reason, [...changes.keys()], [...changes.values()]])
  return rows.map(row => row.movementId)
}
