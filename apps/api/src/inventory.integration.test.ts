import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestIngredient, createTestShop, readTestRow, readTestRows, withIntegrationApp } from './integrationTestApp.js'

test('inventory reads and writes respect shop permissions, dated stock, and active recipes', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const manager = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const otherOwner = await createTestAccount(pool)
    // Choose a shop calendar date different from Manila to detect use of a fixed timezone.
    const clocks = await pool.query<{ timezone: string }>(
      `SELECT timezone FROM (VALUES ('Pacific/Kiritimati'), ('Etc/GMT+12')) choices(timezone)
       WHERE (CURRENT_TIMESTAMP AT TIME ZONE timezone)::date <>
             (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date
       ORDER BY ABS(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP AT TIME ZONE timezone)::time) - 43200)
       LIMIT 1`,
    )
    assert.ok(clocks.rows[0])
    const { shopId } = await createTestShop(pool, owner.userId, clocks.rows[0].timezone, shopSlug)
    const { shopId: otherShopId } = await createTestShop(pool, otherOwner.userId, 'Pacific/Honolulu')
    await pool.query(
      "INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'MANAGER'), ($1, $3, 'EMPLOYEE')",
      [shopId, manager.userId, employee.userId],
    )
    const managerSession = await login(manager.email, manager.password)
    const employeeSession = await login(employee.email, employee.password)
    assert.equal((await request('POST', '/auth/login', { email: otherOwner.email, password: otherOwner.password })).status, 401)
    const ingredients = `/shops/${shopId}/ingredients`
    const otherIngredients = `/shops/${otherShopId}/ingredients`
    const suppliers = `/shops/${shopId}/suppliers`

    assert.equal((await request('GET', '/units')).status, 401)
    const units = await readTestRows(await request('GET', '/units', undefined, employeeSession))
    const unitId = units[0]?.unitId
    assert.equal(typeof unitId, 'string')
    assert.equal(typeof units[0]?.symbol, 'string')
    const name = randomUUID()
    const ingredientInput = { name, unitId, minimumStock: '2.000', targetStock: '12.000' }
    assert.equal((await request('POST', ingredients, ingredientInput, employeeSession)).status, 403)
    assert.equal((await request('POST', ingredients, { ...ingredientInput, minimumStock: '12.001' }, managerSession)).status, 400)
    const first = await readTestRow(await request('POST', ingredients, ingredientInput, managerSession), 201)
    const ingredientId = first.ingredientId
    assert.equal(typeof ingredientId, 'string')
    assert.equal(first.status, 'OUT_OF_STOCK')
    assert.equal(first.availableQuantity, '0.000')
    assert.equal(first.nearestExpiryDate, null)
    assert.equal((await request('POST', ingredients, ingredientInput, managerSession)).status, 409)

    const otherIngredient = await createTestIngredient(pool, otherShopId)
    assert.equal((await request('GET', otherIngredients, undefined, managerSession)).status, 404)
    assert.equal((await request('PATCH', `${ingredients}/${otherIngredient.ingredientId}`, { name: randomUUID() }, managerSession)).status, 404)

    const available = await readTestRow(await request('POST', ingredients, { ...ingredientInput, name: randomUUID() }, managerSession), 201)
    const low = await readTestRow(await request('POST', ingredients, { ...ingredientInput, name: randomUUID() }, managerSession), 201)
    const expiring = await readTestRow(await request('POST', ingredients, { ...ingredientInput, name: randomUUID() }, managerSession), 201)
    const batch = await pool.query<{ expiry_date: string }>(
      `WITH restock AS (
         INSERT INTO restocks (shop_id, received_by_user_id, received_at) VALUES ($1, $2, NOW())
         RETURNING shop_id, restock_id
       ), items AS (
         INSERT INTO restock_items (shop_id, restock_id, ingredient_id, quantity_received, unit_cost)
         SELECT r.shop_id, r.restock_id, b.ingredient_id, b.quantity, b.cost
         FROM restock r CROSS JOIN (VALUES
           ($3::bigint, 3.125, 1.1234), ($3::bigint, 1.875, 3.1234), ($3::bigint, 25, 25),
           ($4::bigint, 6, 2), ($5::bigint, 2, 2), ($6::bigint, 6, 2)
         ) AS b(ingredient_id, quantity, cost)
         RETURNING shop_id, restock_item_id, ingredient_id, quantity_received, unit_cost
       ), batches AS (
         INSERT INTO ingredient_batches (shop_id, restock_item_id, batch_code, quantity_received, quantity_remaining, expiry_date)
         SELECT shop_id, restock_item_id, restock_item_id::text, quantity_received, quantity_received,
           (CURRENT_TIMESTAMP AT TIME ZONE (SELECT timezone FROM shops WHERE shop_id = $1))::date +
             CASE WHEN unit_cost = 25 THEN -1 WHEN unit_cost = 1.1234 THEN 0
                  WHEN ingredient_id = $6 THEN 5 ELSE 8 END
         FROM items RETURNING expiry_date
       ) SELECT MIN(expiry_date) FILTER (WHERE expiry_date =
         (CURRENT_TIMESTAMP AT TIME ZONE (SELECT timezone FROM shops WHERE shop_id = $1))::date)::text AS expiry_date
       FROM batches`, [shopId, manager.userId, ingredientId, available.ingredientId, low.ingredientId, expiring.ingredientId],
    )
    const inventory = await readTestRows(await request('GET', ingredients, undefined, managerSession))
    const staffInventory = await readTestRows(await request('GET', ingredients, undefined, employeeSession))
    assert.ok(!inventory.some(item => item.ingredientId === otherIngredient.ingredientId))
    const dated = inventory.find(item => item.ingredientId === ingredientId)
    assert.ok(dated)
    assert.equal(dated.availableQuantity, '5.000')
    assert.equal(dated.nearestExpiryDate, batch.rows[0]?.expiry_date)
    assert.equal(dated.status, 'EXPIRED')
    assert.equal(dated.unitCost, '1.8734')
    assert.ok(staffInventory.some(item => item.ingredientId === ingredientId))
    assert.ok(staffInventory.every(item => Object.keys(item).every(key => !/cost/i.test(key))))
    assert.equal(inventory.find(item => item.ingredientId === available.ingredientId)?.status, 'AVAILABLE')
    assert.equal(inventory.find(item => item.ingredientId === low.ingredientId)?.status, 'LOW')
    assert.equal(inventory.find(item => item.ingredientId === expiring.ingredientId)?.status, 'EXPIRING')
    assert.equal((await request('PATCH', `${ingredients}/${ingredientId}`, { targetStock: '15.000' }, employeeSession)).status, 403)
    const edited = await readTestRow(await request('PATCH', `${ingredients}/${ingredientId}`, { targetStock: '15.000' }, managerSession), 200)
    assert.equal(edited.targetStock, '15.000')

    const drinkName = randomUUID()
    const recipe = await pool.query<{ variant_id: string }>(
      `WITH drink AS (
         INSERT INTO drinks (shop_id, name, category) VALUES ($1, $2, $2) RETURNING shop_id, drink_id
       ), variant AS (
         INSERT INTO drink_variants (shop_id, drink_id, name, selling_price)
         SELECT shop_id, drink_id, $2, 1 FROM drink RETURNING shop_id, variant_id
       )
       INSERT INTO recipe_items (shop_id, variant_id, ingredient_id, quantity_required)
       SELECT shop_id, variant_id, $3, 1 FROM variant RETURNING variant_id`,
      [shopId, drinkName, ingredientId],
    )
    const blocked = await readTestRow(await request('DELETE', `${ingredients}/${ingredientId}`, undefined, managerSession), 409)
    assert.ok(typeof blocked.message === 'string' && blocked.message.includes(drinkName))
    await pool.query('UPDATE drink_variants SET is_active = FALSE WHERE variant_id = $1', [recipe.rows[0]?.variant_id])
    assert.equal((await request('DELETE', `${ingredients}/${ingredientId}`, undefined, managerSession)).status, 204)
    const archived = await readTestRows(await request('GET', ingredients, undefined, managerSession))
    assert.equal(archived.find(item => item.ingredientId === ingredientId)?.isActive, false)
    assert.ok(!(await readTestRows(await request('GET', ingredients, undefined, employeeSession))).some(item => item.ingredientId === ingredientId))

    const supplierInput = { name: randomUUID(), email: `${randomUUID()}@example.invalid` }
    assert.equal((await request('GET', suppliers, undefined, employeeSession)).status, 403)
    assert.equal((await request('POST', suppliers, supplierInput, employeeSession)).status, 403)
    const supplier = await readTestRow(await request('POST', suppliers, supplierInput, managerSession), 201)
    const relatedSupplier = await pool.query<{ supplierId: string }>(
      'INSERT INTO suppliers (shop_id, name) VALUES ($1, $2) RETURNING supplier_id::text AS "supplierId"', [otherShopId, randomUUID()],
    )
    const otherSupplier = relatedSupplier.rows[0]
    assert.ok(otherSupplier)
    assert.equal((await request('PATCH', `${suppliers}/${otherSupplier.supplierId}`, { name: randomUUID() }, managerSession)).status, 404)
    assert.equal((await request('DELETE', `${suppliers}/${otherSupplier.supplierId}`, undefined, managerSession)).status, 404)
    const supplierPath = `${suppliers}/${supplier.supplierId}`
    const contactPerson = randomUUID()
    const updatedSupplier = await readTestRow(await request('PATCH', supplierPath, { contactPerson }, managerSession), 200)
    assert.equal(updatedSupplier.contactPerson, contactPerson)
    assert.equal((await request('DELETE', supplierPath, undefined, managerSession)).status, 204)
    const supplierList = await readTestRows(await request('GET', suppliers, undefined, managerSession))
    assert.deepEqual(supplierList.map(item => [item.supplierId, item.isActive]), [[supplier.supplierId, false]])
  })
})
