import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestIngredient, createTestShop, readTestRow, receiveTestStock, withIntegrationApp } from './integrationTestApp.js'

test('waste consumes only usable FEFO stock and adjustments stay within original batch limits', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShopId } = await createTestShop(pool, owner.userId, 'Asia/Manila')
    await pool.query("INSERT INTO shop_memberships (shop_id,user_id,role) VALUES ($1,$2,'EMPLOYEE')", [shopId, employee.userId])
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const { ingredientId } = await createTestIngredient(pool, shopId)
    const other = await createTestIngredient(pool, otherShopId)
    const [expired, earliest, last] = await receiveTestStock(pool, shopId, owner.userId, ingredientId, [
      { quantity: '20.000', daysUntilExpiry: -1 }, { quantity: '2.000', daysUntilExpiry: 1 }, { quantity: '3.000', daysUntilExpiry: 4 },
    ])
    const [foreign] = await receiveTestStock(pool, otherShopId, owner.userId, other.ingredientId, [
      { quantity: '5.000', daysUntilExpiry: 1 },
    ])
    await pool.query(
      "UPDATE stock_movements SET created_at = NOW() - INTERVAL '10 days' WHERE shop_id = $1 AND batch_id = $2 AND movement_type = 'RESTOCK'",
      [shopId, earliest.batchId],
    )
    const shop = `/shops/${shopId}`
    const wasteDetails = { ingredientId, quantity: '2.500', type: 'SPILLAGE', reason: randomUUID() }
    const waste = { ...wasteDetails, operationId: randomUUID() }
    const adjust = { operationId: randomUUID(), batchId: last.batchId, quantityChange: '0.500', reason: randomUUID() }
    const balances = async () => (await pool.query<{ quantity_remaining: string }>(
      'SELECT quantity_remaining FROM ingredient_batches WHERE shop_id = $1 ORDER BY expiry_date, batch_id', [shopId],
    )).rows.map(row => row.quantity_remaining)

    assert.equal((await request('POST', `${shop}/adjustments`, adjust, employeeSession)).status, 403)
    assert.equal((await request('POST', `${shop}/waste`, { ...waste, ingredientId: other.ingredientId }, employeeSession)).status, 404)
    assert.equal((await request('POST', `${shop}/waste`, { ...waste, quantity: '5.001' }, employeeSession)).status, 409)
    assert.deepEqual(await balances(), ['20.000', '2.000', '3.000'])
    assert.equal((await pool.query("SELECT 1 FROM stock_movements WHERE shop_id = $1 AND movement_type <> 'RESTOCK'", [shopId])).rowCount, 0)
    assert.equal((await request('POST', `${shop}/waste`, wasteDetails, employeeSession)).status, 400)
    const replays = await Promise.all([
      request('POST', `${shop}/waste`, waste, employeeSession),
      request('POST', `${shop}/waste`, waste, employeeSession),
    ])
    assert.deepEqual(replays.map(response => response.status), [204, 204])
    assert.equal((await request('POST', `${shop}/waste`, { ...waste, quantity: '1.000' }, employeeSession)).status, 409)
    assert.deepEqual(await balances(), ['20.000', '0.000', '2.500'])

    assert.equal((await request('POST', `${shop}/adjustments`, { ...adjust, batchId: foreign.batchId }, ownerSession)).status, 404)
    assert.equal((await request('POST', `${shop}/adjustments`, { ...adjust, quantityChange: '0.501' }, ownerSession)).status, 409)
    assert.equal((await request('POST', `${shop}/adjustments`, { ...adjust, quantityChange: '-2.501' }, ownerSession)).status, 409)
    const adjustments = await Promise.all([adjust, adjust].map(body => request('POST', `${shop}/adjustments`, body, ownerSession)))
    assert.deepEqual(adjustments.map(response => response.status), [204, 204])
    assert.equal((await request('POST', `${shop}/adjustments`, { ...adjust, quantityChange: '-0.100' }, ownerSession)).status, 409)
    assert.equal((await request('POST', `${shop}/adjustments`, { ...adjust, operationId: randomUUID(), batchId: expired.batchId, quantityChange: '-20.000' }, ownerSession)).status, 204)
    assert.equal((await request('POST', `${shop}/adjustments`, { ...adjust, operationId: randomUUID(), batchId: expired.batchId }, ownerSession)).status, 409)
    assert.deepEqual(await balances(), ['0.000', '0.000', '3.000'])

    const recorded = await pool.query(
      `SELECT batch_id::text, recorded_by_user_id::text, movement_type, quantity_change, reason
       FROM stock_movements WHERE shop_id = $1 AND movement_type <> 'RESTOCK' ORDER BY movement_id`, [shopId],
    )
    assert.deepEqual(recorded.rows, [
      { batch_id: earliest.batchId, recorded_by_user_id: employee.userId, movement_type: 'SPILLAGE', quantity_change: '-2.000', reason: waste.reason },
      { batch_id: last.batchId, recorded_by_user_id: employee.userId, movement_type: 'SPILLAGE', quantity_change: '-0.500', reason: waste.reason },
      { batch_id: last.batchId, recorded_by_user_id: owner.userId, movement_type: 'ADJUSTMENT', quantity_change: '0.500', reason: adjust.reason },
      { batch_id: expired.batchId, recorded_by_user_id: owner.userId, movement_type: 'ADJUSTMENT', quantity_change: '-20.000', reason: adjust.reason },
    ])
    const filtered = `${shop}/ingredient-log?ingredientId=${ingredientId}&type=RESTOCK`
    const ownerLog = await readTestRow(await request('GET', `${filtered}&pageSize=1`, undefined, ownerSession), 200)
    assert.ok(Array.isArray(ownerLog.rows) && ownerLog.rows.length === 1)
    assert.equal(Number(ownerLog.total), 3)
    const employeeLog = await readTestRow(await request('GET', filtered, undefined, employeeSession), 200)
    assert.ok(Array.isArray(employeeLog.rows) && employeeLog.rows.length === 2)
    const noOtherShop = await readTestRow(await request('GET', `${shop}/ingredient-log?ingredientId=${other.ingredientId}`, undefined, ownerSession), 200)
    assert.deepEqual(noOtherShop.rows, [])
    assert.equal((await request('GET', `${shop}/ingredient-log?type=UNKNOWN`, undefined, ownerSession)).status, 400)
    const audit = await pool.query('SELECT action, shop_id, user_id FROM audit_logs ORDER BY audit_id')
    assert.deepEqual(audit.rows, [
      { action: 'RECORD_STOCK_WASTE', shop_id: shopId, user_id: employee.userId },
      { action: 'ADJUST_STOCK', shop_id: shopId, user_id: owner.userId },
      { action: 'ADJUST_STOCK', shop_id: shopId, user_id: owner.userId },
    ])
  })
})
