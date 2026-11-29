import type { PoolClient } from 'pg'
import { pool } from '../../database/database.js'

export type StockStatus = 'OUT_OF_STOCK' | 'LOW' | 'EXPIRING' | 'EXPIRED' | 'AVAILABLE'
export type IngredientInput = { name: string; unitId: string; minimumStock: string; targetStock: string }
export type Ingredient = IngredientInput & { ingredientId: string; isActive: boolean }
type IngredientSummary = Ingredient & {
  unitSymbol: string; availableQuantity: string; expiredQuantity: string; nearestExpiryDate: string | null; status: StockStatus
  unitCost?: string | null
}
export type SupplierInput = { name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null }
export type Supplier = SupplierInput & { supplierId: string; isActive: boolean }

const ingredientFields = `ingredient_id::text AS "ingredientId", name, unit_id::text AS "unitId",
  minimum_stock AS "minimumStock", target_stock AS "targetStock", is_active AS "isActive"`
const supplierFields = `supplier_id::text AS "supplierId", name, contact_person AS "contactPerson",
  phone, email, address, is_active AS "isActive"`

export async function listUnits(): Promise<{ unitId: string; name: string; symbol: string }[]> {
  const { rows } = await pool.query<{ unitId: string; name: string; symbol: string }>(
    'SELECT unit_id::text AS "unitId", name, symbol FROM units ORDER BY name, unit_id')
  return rows
}

export async function listIngredients(
  shopId: string, canManage: boolean, ingredientId: string | null = null, db: PoolClient | typeof pool = pool,
): Promise<IngredientSummary[]> {
  const { rows } = await db.query<IngredientSummary & { unitCost: string | null }>(
    `WITH scope AS (
       SELECT shop_id, expiry_warning_days, (statement_timestamp() AT TIME ZONE timezone)::date AS today
       FROM shops WHERE shop_id = $1
     ), stock AS (
       SELECT ri.ingredient_id,
         SUM(b.quantity_remaining) FILTER (WHERE b.expiry_date >= s.today) AS quantity,
         MIN(b.expiry_date) FILTER (WHERE b.expiry_date >= s.today) AS nearest,
         SUM(b.quantity_remaining) FILTER (WHERE b.expiry_date < s.today) AS expired,
         SUM(b.quantity_remaining * ri.unit_cost) FILTER (WHERE b.expiry_date >= s.today) AS value
       FROM scope s
       JOIN restock_items ri ON ri.shop_id = s.shop_id
       JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
       WHERE b.quantity_remaining > 0 AND ($3::bigint IS NULL OR ri.ingredient_id = $3)
       GROUP BY ri.ingredient_id
     )
     SELECT i.ingredient_id::text AS "ingredientId", i.name, i.unit_id::text AS "unitId",
       i.minimum_stock AS "minimumStock", i.target_stock AS "targetStock", i.is_active AS "isActive",
       u.symbol AS "unitSymbol", COALESCE(st.quantity, 0.000) AS "availableQuantity", COALESCE(st.expired, 0.000) AS "expiredQuantity",
       TO_CHAR(st.nearest, 'YYYY-MM-DD') AS "nearestExpiryDate",
       CASE WHEN st.expired > 0 THEN 'EXPIRED'
         WHEN COALESCE(st.quantity, 0) = 0 THEN 'OUT_OF_STOCK'
         WHEN st.quantity <= i.minimum_stock THEN 'LOW'
         WHEN st.nearest <= s.today + s.expiry_warning_days THEN 'EXPIRING' ELSE 'AVAILABLE' END AS status,
       CASE WHEN $2 THEN ROUND(st.value / NULLIF(st.quantity, 0), 4) END AS "unitCost"
     FROM scope s JOIN ingredients i ON i.shop_id = s.shop_id
     JOIN units u ON u.unit_id = i.unit_id
     LEFT JOIN stock st ON st.ingredient_id = i.ingredient_id
     WHERE ($2 OR i.is_active) AND ($3::bigint IS NULL OR i.ingredient_id = $3)
     ORDER BY i.is_active DESC, i.name, i.ingredient_id`, [shopId, canManage, ingredientId])
  return canManage ? rows : rows.map(({ unitCost: _cost, ...visible }) => visible)
}

export async function insertIngredient(client: PoolClient, shopId: string, input: IngredientInput): Promise<Ingredient> {
  const { rows } = await client.query<Ingredient>(
    `INSERT INTO ingredients (shop_id, name, unit_id, minimum_stock, target_stock)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${ingredientFields}`,
    [shopId, input.name, input.unitId, input.minimumStock, input.targetStock])
  return rows[0]!
}

export async function lockIngredient(client: PoolClient, shopId: string, ingredientId: string): Promise<Ingredient | null> {
  const { rows } = await client.query<Ingredient>(
    `SELECT ${ingredientFields} FROM ingredients WHERE shop_id = $1 AND ingredient_id = $2 FOR UPDATE`, [shopId, ingredientId])
  return rows[0] ?? null
}

export async function saveIngredient(client: PoolClient, shopId: string, ingredient: Ingredient): Promise<Ingredient> {
  const { rows } = await client.query<Ingredient>(
    `UPDATE ingredients SET name = $3, unit_id = $4, minimum_stock = $5, target_stock = $6, is_active = $7
     WHERE shop_id = $1 AND ingredient_id = $2 RETURNING ${ingredientFields}`,
    [shopId, ingredient.ingredientId, ingredient.name, ingredient.unitId, ingredient.minimumStock, ingredient.targetStock, ingredient.isActive])
  return rows[0]!
}

export async function ingredientHasHistory(client: PoolClient, shopId: string, ingredientId: string): Promise<boolean> {
  const { rows } = await client.query<{ referenced: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM restock_items WHERE shop_id = $1 AND ingredient_id = $2)
        OR EXISTS (SELECT 1 FROM recipe_items WHERE shop_id = $1 AND ingredient_id = $2)
        OR EXISTS (SELECT 1 FROM restock_request_items WHERE shop_id = $1 AND ingredient_id = $2) AS referenced`,
    [shopId, ingredientId])
  return rows[0]?.referenced ?? false
}

export async function activeRecipeDrinks(client: PoolClient, shopId: string, ingredientId: string): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT DISTINCT d.name FROM recipe_items ri
     JOIN drink_variants v ON v.shop_id = ri.shop_id AND v.variant_id = ri.variant_id
     JOIN drinks d ON d.shop_id = v.shop_id AND d.drink_id = v.drink_id
     WHERE ri.shop_id = $1 AND ri.ingredient_id = $2 AND v.is_active AND d.is_active
     ORDER BY d.name`, [shopId, ingredientId])
  return rows.map(row => row.name)
}

export async function listSuppliers(shopId: string): Promise<Supplier[]> {
  const { rows } = await pool.query<Supplier>(
    `SELECT ${supplierFields} FROM suppliers WHERE shop_id = $1 ORDER BY is_active DESC, name, supplier_id`, [shopId])
  return rows
}

export async function insertSupplier(client: PoolClient, shopId: string, input: SupplierInput): Promise<Supplier> {
  const { rows } = await client.query<Supplier>(
    `INSERT INTO suppliers (shop_id, name, contact_person, phone, email, address) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${supplierFields}`, [shopId, input.name, input.contactPerson, input.phone, input.email, input.address])
  return rows[0]!
}

export async function lockSupplier(client: PoolClient, shopId: string, supplierId: string): Promise<Supplier | null> {
  const { rows } = await client.query<Supplier>(
    `SELECT ${supplierFields} FROM suppliers WHERE shop_id = $1 AND supplier_id = $2 FOR UPDATE`, [shopId, supplierId])
  return rows[0] ?? null
}

export async function saveSupplier(client: PoolClient, shopId: string, supplier: Supplier): Promise<Supplier> {
  const { rows } = await client.query<Supplier>(
    `UPDATE suppliers SET name = $3, contact_person = $4, phone = $5, email = $6, address = $7, is_active = $8
     WHERE shop_id = $1 AND supplier_id = $2 RETURNING ${supplierFields}`,
    [shopId, supplier.supplierId, supplier.name, supplier.contactPerson, supplier.phone, supplier.email, supplier.address, supplier.isActive])
  return rows[0]!
}

export async function lockIngredients(
  client: PoolClient, shopId: string, ids: string[],
): Promise<{ ingredientId: string; name: string; isActive: boolean; minimumStock: string; unitSymbol: string }[]> {
  const { rows } = await client.query<{ ingredientId: string; name: string; isActive: boolean; minimumStock: string; unitSymbol: string }>(
    `SELECT i.ingredient_id::text AS "ingredientId", i.name, i.is_active AS "isActive",
       i.minimum_stock AS "minimumStock", u.symbol AS "unitSymbol"
     FROM ingredients i JOIN units u ON u.unit_id = i.unit_id
     WHERE i.shop_id = $1 AND i.ingredient_id = ANY($2::bigint[])
     ORDER BY i.ingredient_id FOR UPDATE OF i`, [shopId, ids])
  return rows
}

export type StockBatch = {
  batchId: string; ingredientId: string; quantityRemaining: string; quantityReceived: string; expiryDate: string
}

export async function lockBatches(client: PoolClient, shopId: string, ingredientIds: string[], date: string): Promise<StockBatch[]> {
  const { rows } = await client.query<StockBatch>(`
    SELECT b.batch_id::text AS "batchId", ri.ingredient_id::text AS "ingredientId",
      b.quantity_remaining AS "quantityRemaining", b.quantity_received AS "quantityReceived",
      TO_CHAR(b.expiry_date, 'YYYY-MM-DD') AS "expiryDate"
    FROM restock_items ri JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
    WHERE ri.shop_id = $1 AND ri.ingredient_id = ANY($2::bigint[])
      AND b.expiry_date >= $3::date AND b.quantity_remaining > 0
    ORDER BY ri.ingredient_id, b.expiry_date, b.batch_id FOR UPDATE OF b`, [shopId, ingredientIds, date])
  return rows
}

export async function setBatchBalances(client: PoolClient, shopId: string, balances: Map<string, string>): Promise<void> {
  await client.query(`
    UPDATE ingredient_batches b SET quantity_remaining = updated.balance
    FROM unnest($2::bigint[], $3::numeric[]) AS updated(batch_id, balance)
    WHERE b.shop_id = $1 AND b.batch_id = updated.batch_id`, [shopId, [...balances.keys()], [...balances.values()]])
}
