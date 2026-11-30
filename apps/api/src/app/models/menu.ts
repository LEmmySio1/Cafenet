import type { PoolClient } from 'pg'
import { pool } from '../../database/database.js'

export type DrinkFields = { name: string; description: string | null; category: string; isActive: boolean; imagePath?: string | null }
export type Drink = DrinkFields & { drinkId: string }
export type VariantFields = { name: string; sellingPrice: string; isActive: boolean }
export type RecipeItem = { ingredientId: string; quantityRequired: string }
export type Variant = VariantFields & { variantId: string; recipeItems: RecipeItem[] }
export type DrinkDetails = Drink & { variants: Variant[] }
export type PosMenu = {
  timezone: string; currency: string
  drinks: Array<Omit<Drink, 'isActive'> & {
    variants: Array<Pick<Variant, 'variantId' | 'name' | 'sellingPrice'> & { available: boolean; unavailableReason: string | null }>
  }>
}

const drinkFields = `drink_id::text AS "drinkId", name, description, category, image_path AS "imagePath", is_active AS "isActive"`
const variantFields = `variant_id::text AS "variantId", name, selling_price::text AS "sellingPrice", is_active AS "isActive"`

export async function listDrinks(shopId: string, drinkId: string | null = null, db: PoolClient | typeof pool = pool): Promise<DrinkDetails[]> {
  const { rows } = await db.query<DrinkDetails>(`
    SELECT ${drinkFields}, COALESCE(variants.items, '[]'::jsonb) AS variants
    FROM drinks d
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('variantId', v.variant_id::text, 'name', v.name,
        'sellingPrice', v.selling_price::text, 'isActive', v.is_active,
        'recipeItems', COALESCE(recipe.items, '[]'::jsonb)) ORDER BY v.variant_id) AS items
      FROM drink_variants v
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('ingredientId', r.ingredient_id::text,
          'quantityRequired', r.quantity_required::text) ORDER BY r.ingredient_id) AS items
        FROM recipe_items r WHERE r.shop_id = v.shop_id AND r.variant_id = v.variant_id
      ) recipe ON TRUE
      WHERE v.shop_id = d.shop_id AND v.drink_id = d.drink_id
    ) variants ON TRUE
    WHERE d.shop_id = $1 AND ($2::bigint IS NULL OR d.drink_id = $2)
    ORDER BY d.is_active DESC, d.category, d.name, d.drink_id`, [shopId, drinkId])
  return rows
}

export async function getPosMenu(shopId: string): Promise<PosMenu | null> {
  const { rows } = await pool.query<PosMenu>(`
    WITH scope AS (
      SELECT shop_id, timezone, currency, (statement_timestamp() AT TIME ZONE timezone)::date AS today
      FROM shops WHERE shop_id = $1
    ), stock AS (
      SELECT ri.ingredient_id, SUM(b.quantity_remaining) AS quantity
      FROM scope s
      JOIN restock_items ri ON ri.shop_id = s.shop_id
      JOIN ingredient_batches b ON b.shop_id = ri.shop_id AND b.restock_item_id = ri.restock_item_id
      WHERE b.expiry_date >= s.today AND b.quantity_remaining > 0
      GROUP BY ri.ingredient_id
    )
    SELECT s.timezone, s.currency, COALESCE(menu.items, '[]'::jsonb) AS drinks
    FROM scope s
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('drinkId', d.drink_id::text, 'name', d.name,
        'description', d.description, 'category', d.category, 'imagePath', d.image_path, 'variants', variants.items)
        ORDER BY d.category, d.name, d.drink_id) AS items
      FROM drinks d
      JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('variantId', v.variant_id::text, 'name', v.name,
          'sellingPrice', v.selling_price::text, 'available', reason.message IS NULL,
          'unavailableReason', reason.message) ORDER BY v.variant_id) AS items
        FROM drink_variants v
        CROSS JOIN LATERAL (
          SELECT CASE WHEN COUNT(*) = 0 THEN 'Recipe not configured.'
                 WHEN COUNT(*) FILTER (WHERE NOT i.is_active OR COALESCE(st.quantity, 0) < r.quantity_required) > 0
                 THEN 'Unavailable ingredients: ' || STRING_AGG(i.name, ', ' ORDER BY i.name)
                   FILTER (WHERE NOT i.is_active OR COALESCE(st.quantity, 0) < r.quantity_required) END AS message
          FROM recipe_items r JOIN ingredients i ON i.shop_id = r.shop_id AND i.ingredient_id = r.ingredient_id
          LEFT JOIN stock st ON st.ingredient_id = r.ingredient_id
          WHERE r.shop_id = v.shop_id AND r.variant_id = v.variant_id
        ) reason
        WHERE v.shop_id = d.shop_id AND v.drink_id = d.drink_id AND v.is_active
      ) variants ON variants.items IS NOT NULL
      WHERE d.shop_id = s.shop_id AND d.is_active
    ) menu ON TRUE`, [shopId])
  return rows[0] ?? null
}

export async function insertDrink(client: PoolClient, shopId: string, fields: DrinkFields): Promise<Drink> {
  const { rows } = await client.query<Drink>(
    `INSERT INTO drinks (shop_id, name, description, category, is_active, image_path) VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING ${drinkFields}`, [shopId, fields.name, fields.description, fields.category, fields.isActive, fields.imagePath ?? null])
  return rows[0]!
}

export async function lockDrink(client: PoolClient, shopId: string, drinkId: string): Promise<Drink | null> {
  const { rows } = await client.query<Drink>(
    `SELECT ${drinkFields} FROM drinks WHERE shop_id = $1 AND drink_id = $2 FOR UPDATE`, [shopId, drinkId])
  return rows[0] ?? null
}

export async function saveDrink(client: PoolClient, shopId: string, drink: Drink): Promise<Drink> {
  const { rows } = await client.query<Drink>(
    `UPDATE drinks SET name = $3, description = $4, category = $5, is_active = $6, image_path = $7
     WHERE shop_id = $1 AND drink_id = $2 RETURNING ${drinkFields}`,
    [shopId, drink.drinkId, drink.name, drink.description, drink.category, drink.isActive, drink.imagePath ?? null])
  return rows[0]!
}

export async function insertVariant(client: PoolClient, shopId: string, drinkId: string, fields: VariantFields): Promise<Variant> {
  const { rows } = await client.query<Omit<Variant, 'recipeItems'>>(
    `INSERT INTO drink_variants (shop_id, drink_id, name, selling_price, is_active) VALUES ($1,$2,$3,$4,$5)
     RETURNING ${variantFields}`, [shopId, drinkId, fields.name, fields.sellingPrice, fields.isActive])
  return { ...rows[0]!, recipeItems: [] }
}

export async function saveVariant(client: PoolClient, shopId: string, drinkId: string, variant: Variant): Promise<Variant> {
  const { rows } = await client.query<Omit<Variant, 'recipeItems'>>(
    `UPDATE drink_variants SET name = $4, selling_price = $5, is_active = $6
     WHERE shop_id = $1 AND drink_id = $2 AND variant_id = $3 RETURNING ${variantFields}`,
    [shopId, drinkId, variant.variantId, variant.name, variant.sellingPrice, variant.isActive])
  return { ...rows[0]!, recipeItems: variant.recipeItems }
}

export async function replaceRecipe(client: PoolClient, shopId: string, variantId: string, items: RecipeItem[]): Promise<RecipeItem[]> {
  await client.query('DELETE FROM recipe_items WHERE shop_id = $1 AND variant_id = $2', [shopId, variantId])
  if (!items.length) return []
  const { rows } = await client.query<RecipeItem>(
    `INSERT INTO recipe_items (shop_id, variant_id, ingredient_id, quantity_required)
     SELECT $1, $2, ingredient_id, quantity_required
     FROM unnest($3::bigint[], $4::numeric[]) AS recipe(ingredient_id, quantity_required)
     RETURNING ingredient_id::text AS "ingredientId", quantity_required::text AS "quantityRequired"`,
    [shopId, variantId, items.map(item => item.ingredientId), items.map(item => item.quantityRequired)])
  return rows
}
