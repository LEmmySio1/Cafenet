import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import {
  createTestAccount, createTestIngredient, createTestShop, readTestRow, receiveTestStock, withIntegrationApp,
} from './integrationTestApp.js'

// Regression tests for DB-01 (refund cap), DB-02 (order number allocation) and DB-03 (reconciliation views).
test('DB-01..03: refund cap trigger, order numbers with odd suffixes, and empty reconciliation views', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const session = await login(owner.email, owner.password)
    const ingredient = await createTestIngredient(pool, shopId)
    await receiveTestStock(pool, shopId, owner.userId, ingredient.ingredientId, [{ quantity: '50.000', daysUntilExpiry: 5 }])
    const shop = `/shops/${shopId}`
    const drink = await readTestRow(await request('POST', `${shop}/drinks`, { name: randomUUID(), category: randomUUID(), isActive: true }, session), 201)
    const size = await readTestRow(await request('POST', `${shop}/drinks/${drink.drinkId}/variants`, { name: randomUUID(), sellingPrice: '10.00' }, session), 201)
    const variant = `${shop}/drinks/${drink.drinkId}/variants/${size.variantId}`
    await readTestRow(await request('PUT', `${variant}/recipe`, { items: [{ ingredientId: ingredient.ingredientId, quantityRequired: '1.000' }] }, session), 200)
    await readTestRow(await request('PATCH', variant, { isActive: true }, session), 200)
    const place = () => request('POST', `${shop}/orders`, {
      lines: [{ variantId: size.variantId, quantity: 1 }], payment: { method: 'CASH', amountTendered: '20.00' }, checkoutKey: randomUUID(),
    }, session)

    const first = await readTestRow(await place(), 201)
    const second = await readTestRow(await place(), 201)
    const third = await readTestRow(await place(), 201)
    assert.equal(typeof first.orderId, 'string')

    // DB-03: views are empty after checkout-created data.
    assert.equal((await pool.query('SELECT 1 FROM batch_ledger_discrepancies WHERE shop_id = $1', [shopId])).rowCount, 0)
    assert.equal((await pool.query('SELECT 1 FROM order_total_discrepancies WHERE shop_id = $1', [shopId])).rowCount, 0)

    // DB-02: a non-numeric suffix on the highest order number must not break the next checkout.
    await pool.query("UPDATE orders SET order_number = split_part(order_number, '-', 1) || '-abc' WHERE order_id = $1", [third.orderId])
    await readTestRow(await place(), 201)

    // DB-01: refund cap enforced in the database.
    const payment = async (orderId: unknown) => (await pool.query<{ paymentId: string; amount: string }>(
      'SELECT payment_id::text AS "paymentId", amount FROM payments WHERE order_id = $1 AND shop_id = $2', [orderId, shopId])).rows[0]!
    const refund = (paymentId: string, amount: string) => pool.query(
      "INSERT INTO refunds (shop_id, payment_id, processed_by_user_id, amount, reason) VALUES ($1, $2, $3, $4, 'qa')", [shopId, paymentId, owner.userId, amount])
    const code = async (run: Promise<unknown>) => { try { await run; return 'ok' } catch (error) { return (error as { code?: string }).code } }
    const paid = await payment(first.orderId)
    assert.equal(paid.amount, '10.00')
    assert.equal(await code(refund(paid.paymentId, '10.01')), '23514', 'single refund above payment')
    assert.equal(await code(refund(paid.paymentId, '6.00')), 'ok')
    assert.equal(await code(refund(paid.paymentId, '4.01')), '23514', 'cumulative refunds above payment')
    assert.equal(await code(refund(paid.paymentId, '4.00')), 'ok')
    assert.equal(await code(refund(paid.paymentId, '0.01')), '23514', 'refund after payment fully refunded')

    const failed = await payment(second.orderId)
    await pool.query("UPDATE payments SET status = 'FAILED' WHERE payment_id = $1", [failed.paymentId])
    assert.equal(await code(refund(failed.paymentId, '1.00')), '23514', 'refund of a non-completed payment')

    const racing = await payment(third.orderId)
    const results = await Promise.all([refund(racing.paymentId, '6.00'), refund(racing.paymentId, '6.00')].map(code))
    assert.deepEqual(results.toSorted(), ['23514', 'ok'], 'concurrent refunds may not exceed the payment')
    const total = await pool.query('SELECT sum(amount)::text AS total FROM refunds WHERE payment_id = $1', [racing.paymentId])
    assert.equal(total.rows[0].total, '6.00')
  })
})
