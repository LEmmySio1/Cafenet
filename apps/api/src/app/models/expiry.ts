import type { PoolClient } from 'pg'
import { env } from '../../config/env.js'
import { pool } from '../../database/database.js'

type ExpiryScope = { today: string; warningDays: number }
export type ExpiredBatch = { batchId: string; ingredientId: string; ingredientName: string; batchCode: string; quantity: string }
type StockAlertCandidate = {
  type: 'LOW_STOCK' | 'OUT_OF_STOCK' | 'EXPIRING'; ingredientId: string; ingredientName: string; batchId: string | null; batchCode: string | null
}

export async function configuredActiveShopId(): Promise<string | null> {
  const { rows } = await pool.query<{ id: string }>("SELECT shop_id::text AS id FROM shops WHERE slug = $1 AND status = 'ACTIVE'", [env.shopSlug])
  return rows[0]?.id ?? null
}

export async function lockAlertScope(client: PoolClient, shopId: string): Promise<ExpiryScope | null> {
  const lock = await client.query<{ acquired: boolean }>(
    `SELECT pg_try_advisory_xact_lock(hashtextextended('cafenet-stock-alert:' || $1::text, 0)) AS acquired`, [shopId])
  if (!lock.rows[0]?.acquired) return null
  const { rows } = await client.query<ExpiryScope>(`
    SELECT TO_CHAR(statement_timestamp() AT TIME ZONE timezone, 'YYYY-MM-DD') AS today,
      expiry_warning_days AS "warningDays" FROM shops WHERE shop_id = $1 AND status = 'ACTIVE' AND slug = $2 FOR SHARE`, [shopId, env.shopSlug])
  return rows[0] ?? null
}

export async function expiredIngredientIds(client: PoolClient, shopId: string, today: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(`
    SELECT DISTINCT ri.ingredient_id::text AS id
    FROM restock_items ri JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
    WHERE ri.shop_id = $1 AND b.expiry_date < $2::date AND b.quantity_remaining > 0`, [shopId, today])
  return rows.map(row => row.id)
}

export async function lockExpiredBatches(client: PoolClient, shopId: string, today: string, ids: string[]): Promise<ExpiredBatch[]> {
  if (!ids.length) return []
  const { rows } = await client.query<ExpiredBatch>(`
    SELECT b.batch_id::text AS "batchId", i.ingredient_id::text AS "ingredientId", i.name AS "ingredientName",
      b.batch_code AS "batchCode", b.quantity_remaining AS quantity
    FROM restock_items ri JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
    JOIN ingredients i ON i.shop_id = ri.shop_id AND i.ingredient_id = ri.ingredient_id
    WHERE ri.shop_id = $1 AND b.expiry_date < $2::date AND b.quantity_remaining > 0 AND i.ingredient_id = ANY($3::bigint[])
    ORDER BY i.ingredient_id, b.expiry_date, b.batch_id FOR UPDATE OF b`, [shopId, today, ids])
  return rows
}

export async function findStockAlertCandidates(
  client: PoolClient, shopId: string, clock: ExpiryScope,
): Promise<StockAlertCandidate[]> {
  const { rows } = await client.query<StockAlertCandidate>(`
    WITH stock AS (
      SELECT i.ingredient_id, i.name, i.minimum_stock, b.batch_id, b.batch_code, b.expiry_date, b.quantity_remaining
      FROM ingredients i LEFT JOIN restock_items ri ON ri.shop_id = i.shop_id AND ri.ingredient_id = i.ingredient_id
      LEFT JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
        AND b.expiry_date >= $2::date AND b.quantity_remaining > 0
      WHERE i.shop_id = $1 AND i.is_active
    )
    SELECT CASE WHEN COALESCE(SUM(quantity_remaining), 0) = 0 THEN 'OUT_OF_STOCK' ELSE 'LOW_STOCK' END AS type,
      ingredient_id::text AS "ingredientId", name AS "ingredientName", NULL::text AS "batchId", NULL::text AS "batchCode"
    FROM stock GROUP BY ingredient_id, name, minimum_stock
    HAVING COALESCE(SUM(quantity_remaining), 0) <= minimum_stock
    UNION ALL
    SELECT 'EXPIRING', ingredient_id::text, name, batch_id::text, batch_code
    FROM stock WHERE expiry_date <= $2::date + $3::integer`, [shopId, clock.today, clock.warningDays])
  return rows
}
