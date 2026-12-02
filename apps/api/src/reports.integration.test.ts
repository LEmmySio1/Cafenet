import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestShop, readTestRow, withIntegrationApp } from './integrationTestApp.js'

test('shop reports count served paid orders, subtract refunds, and never include another shop', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const outsider = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Pacific/Kiritimati', shopSlug)
    const { shopId: otherShopId } = await createTestShop(pool, outsider.userId, 'Pacific/Kiritimati')
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, employee.userId])
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const days = await pool.query<{ selected: string; previous: string }>(
      `SELECT ((CURRENT_TIMESTAMP AT TIME ZONE timezone)::date - 1)::text AS selected,
              ((CURRENT_TIMESTAMP AT TIME ZONE timezone)::date - 2)::text AS previous
       FROM shops WHERE shop_id = $1`,
      [shopId],
    )
    const dates = days.rows[0]
    assert.ok(dates)
    const recordDate = "(($5::date + TIME '00:30') AT TIME ZONE s.timezone)"
    const createSale = async (
      forShop: string, cashier: string, status: 'SERVED' | 'PLACED' | 'CANCELLED',
      day: string, paid: boolean, amount: { subtotal: string; discount: string }, orderNumber: string = randomUUID(),
    ) => {
      const result = await pool.query<{ orderId: string; paymentId: string }>(
        `WITH placed AS (
           INSERT INTO orders (shop_id, order_number, created_by_user_id, status, served_by_user_id, served_at,
             cancelled_at, cancellation_reason, subtotal, discount_amount, total_amount, created_at)
           SELECT s.shop_id, $2::text, $3::bigint, $4::text, CASE WHEN $4 = 'SERVED' THEN $3::bigint END,
             CASE WHEN $4 = 'SERVED' THEN ${recordDate} END, CASE WHEN $4 = 'CANCELLED' THEN ${recordDate} END,
             CASE WHEN $4 = 'CANCELLED' THEN $2::text END, $7::numeric, $8::numeric, $7::numeric - $8::numeric, ${recordDate}
           FROM shops s WHERE s.shop_id = $1 RETURNING shop_id, order_id, total_amount, created_at
         )
         INSERT INTO payments (shop_id, order_id, received_by_user_id, payment_method, amount, status, paid_at)
         SELECT shop_id, order_id, $3, 'CASH', total_amount,
           CASE WHEN $6::boolean THEN 'COMPLETED' ELSE 'FAILED' END,
           CASE WHEN $6::boolean THEN created_at END FROM placed
         RETURNING order_id::text AS "orderId", payment_id::text AS "paymentId"`,
        [forShop, orderNumber, cashier, status, day, paid, amount.subtotal, amount.discount],
      )
      assert.ok(result.rows[0])
      return result.rows[0]
    }
    const paid = await createSale(shopId, employee.userId, 'SERVED', dates.selected, true, { subtotal: '20.00', discount: '2.00' })
    const failed = await createSale(shopId, owner.userId, 'SERVED', dates.selected, false, { subtotal: '30.00', discount: '0.00' })
    const placed = await createSale(shopId, owner.userId, 'PLACED', dates.selected, true, { subtotal: '80.00', discount: '0.00' })
    const cancelled = await createSale(shopId, owner.userId, 'CANCELLED', dates.selected, true, { subtotal: '90.00', discount: '0.00' })
    const previous = await createSale(shopId, owner.userId, 'SERVED', dates.previous, true, { subtotal: '40.00', discount: '0.00' })
    const foreignCancelled = await createSale(otherShopId, outsider.userId, 'CANCELLED', dates.selected, true, { subtotal: '99.00', discount: '0.00' })
    await createSale(otherShopId, outsider.userId, 'SERVED', dates.selected, true, { subtotal: '100.00', discount: '0.00' })
    await pool.query(
      'INSERT INTO refunds (shop_id, payment_id, processed_by_user_id, amount, reason) VALUES ($1, $2, $3, $4, $5)',
      [shopId, paid.paymentId, owner.userId, '3.00', randomUUID()],
    )
    await pool.query(
      `INSERT INTO refunds (shop_id, payment_id, processed_by_user_id, amount, reason, refunded_at)
       SELECT p.shop_id, p.payment_id, p.received_by_user_id, r.amount, $5, (r.day + TIME '00:30') AT TIME ZONE s.timezone
       FROM unnest($1::bigint[], $2::numeric[], $3::date[]) AS r(payment_id, amount, day)
       JOIN payments p USING(payment_id) JOIN shops s USING(shop_id)
       WHERE p.shop_id IN ($4, $6)`,
      [[cancelled.paymentId, cancelled.paymentId, foreignCancelled.paymentId], ['10.00', '7.00', '12.00'],
        [dates.selected, dates.previous, dates.selected], shopId, randomUUID(), otherShopId],
    )
    assert.deepEqual(await readTestRow(await request('GET', '/ready'), 200), { status: 'ready' })
    const drinkName = randomUUID()
    const sizeName = randomUUID()
    await pool.query(
      `WITH drink AS (
         INSERT INTO drinks (shop_id, name, category, is_active) VALUES ($1, $2, $2, FALSE) RETURNING drink_id
       ), variant AS (
         INSERT INTO drink_variants (shop_id, drink_id, name, selling_price, is_active)
         SELECT $1, drink_id, $3, 10, FALSE FROM drink RETURNING variant_id
       )
       INSERT INTO order_items (shop_id, order_id, variant_id, drink_name_snapshot, variant_name_snapshot, quantity, unit_price, line_total)
       SELECT $1, orders.order_id, variant_id, $2, $3, quantity,
         CASE WHEN orders.order_id = $6 THEN 4 ELSE 10 END,
         quantity * CASE WHEN orders.order_id = $6 THEN 4 ELSE 10 END
       FROM variant CROSS JOIN unnest($4::bigint[], $5::int[]) AS orders(order_id, quantity)`,
      [shopId, drinkName, sizeName, [paid.orderId, failed.orderId, placed.orderId, cancelled.orderId, previous.orderId],
        [2, 3, 8, 9, 4], paid.orderId],
    )
    const premium = randomUUID()
    await pool.query(
      `WITH drink AS (
         INSERT INTO drinks (shop_id, name, category, is_active) VALUES ($1, $2, $2, FALSE) RETURNING drink_id
       ), variant AS (
         INSERT INTO drink_variants (shop_id, drink_id, name, selling_price, is_active)
         SELECT $1, drink_id, $3, 12, FALSE FROM drink RETURNING variant_id
       )
       INSERT INTO order_items (shop_id, order_id, variant_id, drink_name_snapshot, variant_name_snapshot, quantity, unit_price, line_total)
       SELECT $1, $4, variant_id, $2, $3, 1, 12, 12 FROM variant`, [shopId, premium, sizeName, paid.orderId],
    )
    const auditAction = 'RECEIVE_RESTOCK'
    await pool.query(
      `INSERT INTO audit_logs (shop_id, user_id, action, table_name, record_id, new_values, created_at)
       SELECT s.shop_id, s.created_by_user_id, $3, 'orders', $4, '{"status":"SERVED"}',
         ($5::date + TIME '00:30') AT TIME ZONE s.timezone
       FROM shops s WHERE s.shop_id IN ($1, $2)`,
      [shopId, otherShopId, auditAction, paid.orderId, dates.selected],
    )
    const alert = randomUUID()
    await pool.query(
      `WITH notices AS (
         INSERT INTO notifications (shop_id, type, title, message)
         VALUES ($1, 'LOW_STOCK', $3::text, $3::text), ($1, 'EXPIRING', $5::text, $5::text), ($2, 'LOW_STOCK', $3::text, $3::text)
         RETURNING notification_id, shop_id, title
       )
       INSERT INTO notification_recipients (shop_id, notification_id, user_id)
       SELECT shop_id, notification_id, $4 FROM notices WHERE shop_id = $1 AND title = $3::text`,
      [shopId, otherShopId, alert, employee.userId, randomUUID()],
    )
    const reports = `/shops/${shopId}/reports`
    const range = `from=${dates.selected}&to=${dates.selected}`
    assert.equal((await request('GET', `${reports}/sales?${range}`, undefined, employeeSession)).status, 403)
    assert.equal((await request('GET', `/shops/${otherShopId}/reports/sales?${range}`, undefined, ownerSession)).status, 404)
    assert.equal((await request('GET', `${reports}/audit?${range}`, undefined, employeeSession)).status, 403)
    assert.equal((await request('GET', `${reports}/sales?from=2024-02-30&to=2024-03-01`, undefined, ownerSession)).status, 400)

    const sales = await readTestRow(await request('GET', `${reports}/sales?${range}`, undefined, ownerSession), 200)
    assert.deepEqual(sales.Summary, [{
      'Served orders': 1, 'Gross sales': '20.00', 'Order discounts': '2.00', Refunds: '3.00',
      'Net sales': '15.00', 'Average order': '15.00', 'Cancelled orders': 1, 'Cancelled-order refunds': '10.00',
    }])
    assert.deepEqual(sales['Payment methods'], [{ Method: 'CASH', 'Net sales': '15.00' }])
    assert.deepEqual(sales.Cashiers, [{ Cashier: 'First Last', Orders: 1, 'Net sales': '15.00' }])
    const top = await readTestRow(await request('GET', `${reports}/best-sellers?${range}`, undefined, ownerSession), 200)
    const bestByQuantity = [
      { Drink: drinkName, Size: sizeName, Quantity: '2', 'Gross item sales': '8.00' },
      { Drink: premium, Size: sizeName, Quantity: '1', 'Gross item sales': '12.00' },
    ]
    assert.deepEqual(top['Best sellers'], bestByQuantity)
    const sorted = await readTestRow(await request('GET', `${reports}/best-sellers?${range}&sort=sales`, undefined, ownerSession), 200)
    assert.deepEqual(sorted['Best sellers'], [...bestByQuantity].reverse())
    const dashboard = await readTestRow(await request('GET', `${reports}/dashboard?${range}`, undefined, employeeSession), 200)
    assert.deepEqual(dashboard.Overview, [{ 'Open orders': '1', 'My orders': '1', 'Open alerts': '1' }])
    assert.equal(dashboard.Trend, undefined)
    const ownerDashboard = await readTestRow(await request('GET', reports + '/dashboard', undefined, ownerSession), 200)
    assert.ok(Array.isArray(ownerDashboard.Trend))
    assert.equal(ownerDashboard.Trend.length, 7)
    assert.deepEqual(ownerDashboard.Trend.find(row => row.day === dates.selected),
      { day: dates.selected, currency: 'PHP', served: '1', net: '15.00' })
    const audit = await readTestRow(await request('GET', `${reports}/audit?${range}&search=${auditAction}`, undefined, ownerSession), 200)
    assert.ok(Array.isArray(audit.Entries) && audit.Entries.length === 1)
    assert.equal(audit.Entries[0].Action, auditAction)
    assert.equal(audit.Entries[0].Record, paid.orderId)
    assert.deepEqual(audit.Entries[0].After, { status: 'SERVED' })
    const next = await readTestRow(await request('GET', `${reports}/audit?${range}&page=2`, undefined, ownerSession), 200)
    assert.deepEqual(next.Entries, [])
  })
})
