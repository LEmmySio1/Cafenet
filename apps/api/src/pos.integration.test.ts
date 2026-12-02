import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import {
  createTestAccount, createTestIngredient, createTestShop, readTestRow, receiveTestStock, withIntegrationApp,
} from './integrationTestApp.js'

test('POS orders use server prices and FEFO without overselling the last drink', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const outsider = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShopId } = await createTestShop(pool, outsider.userId, 'Asia/Manila')
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, employee.userId])
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const ingredient = await createTestIngredient(pool, shopId, '2.500')
    const [expired, earliest, later] = await receiveTestStock(pool, shopId, owner.userId, ingredient.ingredientId, [
      { quantity: '10.000', daysUntilExpiry: -1 }, { quantity: '2.000', daysUntilExpiry: 1 },
      { quantity: '3.000', daysUntilExpiry: 4 },
    ])
    const shop = `/shops/${shopId}`
    const drink = await readTestRow(await request('POST', `${shop}/drinks`, {
      name: randomUUID(), category: randomUUID(), isActive: true,
    }, ownerSession), 201)
    const variants = `${shop}/drinks/${drink.drinkId}/variants`
    const size = await readTestRow(await request('POST', variants, { name: randomUUID(), sellingPrice: '2.75' }, ownerSession), 201)
    const variant = `${variants}/${size.variantId}`
    await readTestRow(await request('PUT', `${variant}/recipe`, { items: [
      { ingredientId: ingredient.ingredientId, quantityRequired: '2.500' },
    ] }, ownerSession), 200)
    await readTestRow(await request('PATCH', variant, { isActive: true }, ownerSession), 200)
    const orders = `${shop}/orders`
    const place = {
      lines: [{ variantId: size.variantId, quantity: 1 }],
      discountAmount: '0.25',
      payment: { method: 'CASH', amountTendered: '10.00' },
    }
    const balances = () => pool.query(
      'SELECT batch_id::text, quantity_remaining FROM ingredient_batches WHERE shop_id = $1 ORDER BY expiry_date, batch_id',
      [shopId],
    )
    const initial = await balances()
    assert.equal((await request('POST', orders, place, employeeSession)).status, 400)
    const insufficient = await request('POST', orders, { ...place, discountAmount: '0', checkoutKey: randomUUID(), payment: { method: 'CASH', amountTendered: '0.01' } }, employeeSession)
    assert.equal(insufficient.status, 400)
    assert.deepEqual((await balances()).rows, initial.rows)
    assert.equal((await pool.query('SELECT 1 FROM orders WHERE shop_id = $1', [shopId])).rowCount, 0)
    assert.equal((await request('POST', orders, place)).status, 401)
    assert.equal((await request('POST', `/shops/${otherShopId}/orders`, place, ownerSession)).status, 404)

    assert.equal((await request('POST', orders, { ...place, checkoutKey: randomUUID(), discountReason: 'QA discount' }, employeeSession)).status, 403)
    assert.equal((await request('POST', orders, { ...place, checkoutKey: randomUUID() }, ownerSession)).status, 400)
    assert.deepEqual((await balances()).rows, initial.rows)
    const approved = { ...place, discountReason: 'QA discount' }
    const checkoutKey = randomUUID().toUpperCase()
    const blocker = await pool.connect()
    let firstResponse: Promise<Response>
    let replayResponse: Promise<Response>
    let unlockedAt: Date
    try {
      await blocker.query('BEGIN')
      await blocker.query('SELECT 1 FROM ingredients WHERE ingredient_id = $1 FOR UPDATE', [ingredient.ingredientId])
      const { pid } = (await blocker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!
      firstResponse = request('POST', orders, {
        ...approved, checkoutKey, lines: [{ ...place.lines[0], unitPrice: '0.01' }],
      }, ownerSession)
      const deadline = Date.now() + 5000
      while (!(await pool.query(
        'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [pid],
      )).rowCount) {
        assert.ok(Date.now() < deadline, 'Checkout did not wait on the ingredient lock')
        await delay(20)
      }
      replayResponse = request('POST', orders, { ...approved, checkoutKey }, ownerSession)
      unlockedAt = (await blocker.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0]!.now
    } finally {
      try {
        await blocker.query('ROLLBACK')
      } finally {
        blocker.release()
      }
    }

    const [first, replay] = await Promise.all([
      firstResponse.then(response => readTestRow(response, 201)),
      replayResponse.then(response => readTestRow(response, 201)),
    ])
    const { created_at: placedAt } = (await pool.query<{ created_at: Date }>(
      'SELECT created_at FROM orders WHERE order_id = $1', [first.orderId],
    )).rows[0]!
    assert.ok(placedAt >= unlockedAt, 'Checkout must use a business clock sampled after acquiring the ingredient lock')
    assert.equal(replay.orderId, first.orderId)
    const checkoutPath = `${orders}/checkouts/${checkoutKey}`
    assert.deepEqual(await readTestRow(await request('GET', checkoutPath, undefined, ownerSession), 200), {
      orderId: first.orderId, orderNumber: first.orderNumber, warnings: [],
    })
    assert.equal((await request('GET', checkoutPath)).status, 401)
    assert.equal((await request('GET', checkoutPath, undefined, employeeSession)).status, 404)
    assert.equal((await request('GET', `${orders}/checkouts/${randomUUID()}`, undefined, employeeSession)).status, 404)
    assert.equal((await request('GET', `${orders}/checkouts/invalid`, undefined, employeeSession)).status, 400)
    assert.equal((await request('GET', `/shops/${otherShopId}/orders/checkouts/${checkoutKey}`, undefined, employeeSession)).status, 404)
    assert.equal((await request('POST', orders, {...approved, checkoutKey, discountAmount:'0.10'}, ownerSession)).status,409)
    assert.ok(typeof first.orderNumber === 'string' && /-0001$/.test(first.orderNumber))
    assert.ok(Array.isArray(first.warnings) && first.warnings.length > 0)
    assert.deepEqual((await balances()).rows, [
      { batch_id: expired.batchId, quantity_remaining: '10.000' },
      { batch_id: earliest.batchId, quantity_remaining: '0.000' },
      { batch_id: later.batchId, quantity_remaining: '2.500' },
    ])
    const moves = await pool.query(
      `SELECT s.batch_id::text, s.quantity_change
       FROM stock_movements s JOIN order_items i USING (shop_id, order_item_id)
       WHERE s.shop_id = $1 AND i.order_id = $2 AND s.movement_type = 'ORDER_USAGE' ORDER BY s.batch_id`,
      [shopId, first.orderId],
    )
    assert.deepEqual(moves.rows, [
      { batch_id: earliest.batchId, quantity_change: '-2.000' },
      { batch_id: later.batchId, quantity_change: '-0.500' },
    ])
    const saved = await pool.query(
      `SELECT o.status, o.subtotal, o.discount_amount, o.total_amount, i.unit_price,
         i.drink_name_snapshot, i.variant_name_snapshot, p.payment_method, p.status AS payment_status, p.amount
       FROM orders o JOIN order_items i USING (shop_id, order_id) JOIN payments p USING (shop_id, order_id)
       WHERE o.shop_id = $1 AND o.order_id = $2`, [shopId, first.orderId],
    )
    assert.deepEqual(saved.rows, [{
      status: 'PLACED', subtotal: '2.75', discount_amount: '0.25', total_amount: '2.50', unit_price: '2.75',
      drink_name_snapshot: drink.name, variant_name_snapshot: size.name, payment_method: 'CASH', payment_status: 'COMPLETED', amount: '2.50',
    }])
    const discountAudit = await pool.query("SELECT new_values->>'discountReason' AS reason FROM audit_logs WHERE shop_id=$1 AND user_id=$2 AND action='CREATE_ORDER'", [shopId, owner.userId])
    assert.deepEqual(discountAudit.rows, [{ reason: approved.discountReason }])
    const receiptPath = `${orders}/${first.orderId}/receipt`
    const receipt = await readTestRow(await request('GET', receiptPath, undefined, employeeSession), 200)
    assert.equal(receipt.orderNumber, first.orderNumber)
    assert.equal(receipt.paymentMethod, 'CASH')
    assert.equal(receipt.amountTendered, '10.00')
    assert.equal(receipt.changeAmount, '7.50')
    assert.equal((await request('GET', `/shops/${otherShopId}/orders/${first.orderId}/receipt`, undefined, ownerSession)).status, 404)

    const race = await Promise.all([
      request('POST', orders, { ...place, discountAmount: '0', checkoutKey: randomUUID() }, employeeSession),
      request('POST', orders, { ...place, discountAmount: '0', checkoutKey: randomUUID() }, employeeSession),
    ])
    assert.deepEqual(race.map(response => response.status).sort(), [201, 409])
    const failure = await readTestRow(race.find(response => response.status === 409)!, 409)
    assert.ok(typeof failure.message === 'string' && failure.message.includes(ingredient.name))
    const last = await readTestRow(race.find(response => response.status === 201)!, 201)
    assert.equal(last.orderNumber, first.orderNumber.replace(/0001$/, '0002'))
    assert.deepEqual((await balances()).rows, [
      { batch_id: expired.batchId, quantity_remaining: '10.000' },
      { batch_id: earliest.batchId, quantity_remaining: '0.000' },
      { batch_id: later.batchId, quantity_remaining: '0.000' },
    ])
    const audit = await pool.query(
      `SELECT count(*)::int AS orders,
         (SELECT count(*)::int FROM payments WHERE shop_id = $1) AS payments,
         (SELECT count(*)::int FROM order_status_history WHERE shop_id = $1 AND new_status = 'PLACED') AS placements
       FROM orders WHERE shop_id = $1`, [shopId],
    )
    assert.deepEqual(audit.rows, [{ orders: 2, payments: 2, placements: 2 }])
  })
})
