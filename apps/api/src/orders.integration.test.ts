import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import {
  createTestAccount, createTestIngredient, createTestShop, readTestRow, receiveTestStock, withIntegrationApp,
} from './integrationTestApp.js'

test('order cancellation restores only eligible stock and records one refund and disposition', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, employee.userId])
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const { ingredientId } = await createTestIngredient(pool, shopId)
    const [earliest, later] = await receiveTestStock(pool, shopId, owner.userId, ingredientId, [
      { quantity: '4.000', daysUntilExpiry: 1 }, { quantity: '8.000', daysUntilExpiry: 5 },
    ])
    const menu = await pool.query<{ variant_id: string }>(
      `WITH drink AS (
         INSERT INTO drinks (shop_id, name, category) VALUES ($1, $2, $2) RETURNING drink_id
       ), variant AS (
         INSERT INTO drink_variants (shop_id, drink_id, name, selling_price)
         SELECT $1, drink_id, $3, 5 FROM drink RETURNING variant_id
       )
       INSERT INTO recipe_items (shop_id, variant_id, ingredient_id, quantity_required)
       SELECT $1, variant_id, $4, 3 FROM variant RETURNING variant_id`,
      [shopId, randomUUID(), randomUUID(), ingredientId],
    )
    const variantId = menu.rows[0]?.variant_id
    assert.ok(variantId)
    const orders = `/shops/${shopId}/orders`
    const place = (
      quantity: number, session: string, payment: { method: string; amountTendered: string; referenceNumber?: string } =
        { method: 'CASH', amountTendered: '20.00' },
    ) => request('POST', orders, {
      checkoutKey: randomUUID(), lines: [{ variantId, quantity }], payment,
    }, session).then(response => readTestRow(response, 201))
    const balances = async () => (await pool.query<{ quantity_remaining: string }>(
      'SELECT quantity_remaining FROM ingredient_batches WHERE shop_id = $1 ORDER BY expiry_date, batch_id', [shopId],
    )).rows.map(row => row.quantity_remaining)
    const reason = randomUUID()

    const placed = await place(1, employeeSession)
    const placedPath = `${orders}/${placed.orderId}`
    assert.deepEqual(await balances(), ['1.000', '8.000'])
    assert.equal((await request('POST', `${placedPath}/cancel`, { reason }, employeeSession)).status, 403)
    assert.equal((await request('POST', `${placedPath}/cancel`, { reason: '' }, ownerSession)).status, 400)
    assert.deepEqual(await balances(), ['1.000', '8.000'])
    assert.equal((await request('POST', `${placedPath}/cancel`, { reason }, ownerSession)).status, 204)
    assert.deepEqual(await balances(), ['4.000', '8.000'])

    const preparing = await place(2, employeeSession, {
      method: 'CARD', amountTendered: '10.00', referenceNumber: randomUUID(),
    })
    const preparingPath = `${orders}/${preparing.orderId}`
    assert.deepEqual(await balances(), ['0.000', '6.000'])
    assert.equal((await request('PATCH', `${preparingPath}/status`, { status: 'PREPARING' }, employeeSession)).status, 204)
    assert.equal((await request('GET', `${preparingPath}/cancellation`, undefined, employeeSession)).status, 403)
    const preview = await readTestRow(await request('GET', `${preparingPath}/cancellation`, undefined, ownerSession), 200)
    assert.ok(Array.isArray(preview.deductions) && preview.deductions.length === 2)
    const deduction = preview.deductions.find(row => row.batchId === earliest.batchId)
    assert.ok(deduction?.canReturn && deduction.quantityUsed === '4.000')
    const none = preview.deductions.find(row => row.batchId === later.batchId)
    assert.ok(none?.canReturn && none.quantityUsed === '2.000')
    const returns = { reason, returns: [{ movementId: deduction.movementId, quantity: '1.250' }] }
    const competing = await Promise.all([
      request('POST', `${preparingPath}/cancel`, returns, ownerSession),
      request('POST', `${preparingPath}/cancel`, returns, ownerSession),
    ])
    assert.deepEqual(competing.map(result => result.status).sort(), [204, 409])
    assert.deepEqual(await balances(), ['1.250', '6.000'])

    assert.equal((await pool.query('SELECT 1 FROM refunds WHERE shop_id = $1', [shopId])).rowCount, 0)
    const cancelled = await readTestRow(await request('GET', `${orders}?status=CANCELLED`, undefined, ownerSession), 200)
    assert.ok(Array.isArray(cancelled.orders) && cancelled.orders.length === 2)
    assert.ok(cancelled.orders.every(row => row.refundDue === true))
    const cashRefund = `${placedPath}/refund`
    const cardRefund = `${preparingPath}/refund`
    assert.equal((await request('POST', cashRefund, { reference: '' }, employeeSession)).status, 403)
    assert.equal((await request('POST', cashRefund, { reference: '' }, ownerSession)).status, 204)
    assert.equal((await request('POST', cashRefund, { reference: '' }, ownerSession)).status, 409)
    assert.equal((await request('POST', cardRefund, { reference: '' }, ownerSession)).status, 400)
    const externalRefund = { reference: randomUUID() }
    const confirmations = await Promise.all([
      request('POST', cardRefund, externalRefund, ownerSession),
      request('POST', cardRefund, externalRefund, ownerSession),
    ])
    assert.deepEqual(confirmations.map(response => response.status).sort(), [204, 409])
    assert.deepEqual(await balances(), ['1.250', '6.000'])


    const transactions = await pool.query(
      `SELECT o.order_id::text, o.status, o.cancellation_reason, p.amount AS paid, r.amount AS refunded
       FROM orders o JOIN payments p USING (shop_id, order_id) JOIN refunds r USING (shop_id, payment_id)
       WHERE o.shop_id = $1 ORDER BY o.order_id`, [shopId],
    )
    assert.deepEqual(transactions.rows, [
      { order_id: placed.orderId, status: 'CANCELLED', cancellation_reason: reason, paid: '5.00', refunded: '5.00' },
      { order_id: preparing.orderId, status: 'CANCELLED', cancellation_reason: reason, paid: '10.00', refunded: '10.00' },
    ])
    const movements = await pool.query(
      `SELECT i.order_id::text, m.batch_id::text, m.quantity_change
       FROM stock_movements m JOIN order_items i USING (shop_id, order_item_id)
       WHERE m.shop_id = $1 ORDER BY m.movement_id`, [shopId],
    )
    assert.deepEqual(movements.rows, [
      { order_id: placed.orderId, batch_id: earliest.batchId, quantity_change: '-3.000' },
      { order_id: placed.orderId, batch_id: earliest.batchId, quantity_change: '3.000' },
      { order_id: preparing.orderId, batch_id: earliest.batchId, quantity_change: '-4.000' },
      { order_id: preparing.orderId, batch_id: later.batchId, quantity_change: '-2.000' },
      { order_id: preparing.orderId, batch_id: earliest.batchId, quantity_change: '1.250' },
    ])

    const third = await place(1, ownerSession)
    const statusPath = `${orders}/${third.orderId}/status`
    assert.equal((await request('PATCH', statusPath, { status: 'SERVED' }, employeeSession)).status, 409)
    assert.equal((await request('PATCH', statusPath, { status: 'PREPARING' }, employeeSession)).status, 204)
    assert.equal((await request('PATCH', statusPath, { status: 'SERVED' }, employeeSession)).status, 204)
    assert.equal((await request('PATCH', statusPath, { status: 'PREPARING' }, employeeSession)).status, 409)
    const served = await pool.query('SELECT status, served_by_user_id, served_at FROM orders WHERE order_id = $1', [third.orderId])
    assert.equal(served.rows[0]?.status, 'SERVED')
    assert.equal(served.rows[0]?.served_by_user_id, employee.userId)
    assert.ok(served.rows[0]?.served_at instanceof Date)
    const history = await pool.query(
      'SELECT new_status FROM order_status_history WHERE order_id = $1 ORDER BY history_id', [third.orderId],
    )
    assert.deepEqual(history.rows.map(row => row.new_status), ['PLACED', 'PREPARING', 'SERVED'])

    await pool.query(
      `UPDATE orders o SET created_at =
         (((CURRENT_TIMESTAMP AT TIME ZONE s.timezone)::date - 1) + TIME '12:00') AT TIME ZONE s.timezone
       FROM shops s WHERE o.shop_id = s.shop_id AND o.order_id IN ($1, $2)`,
      [preparing.orderId, third.orderId],
    )
    const mine = await readTestRow(await request('GET', `${orders}?date=yesterday`, undefined, employeeSession), 200)
    const all = await readTestRow(await request('GET', `${orders}?date=yesterday`, undefined, ownerSession), 200)
    assert.ok(Array.isArray(mine.orders) && Array.isArray(all.orders))
    assert.deepEqual(mine.orders.map(row => row.orderId), [preparing.orderId])
    assert.deepEqual(new Set(all.orders.map(row => row.orderId)), new Set([preparing.orderId, third.orderId]))
  })
})
