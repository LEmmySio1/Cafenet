import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestIngredient, createTestShop, readTestRow, readTestRows, withIntegrationApp } from './integrationTestApp.js'

test('restock receipt and request reviews preserve batch, stock, and notification invariants', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const reviewer = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const outsider = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, reviewer.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShop } = await createTestShop(pool, outsider.userId, 'Asia/Manila')
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, employee.userId])
    const reviewerSession = await login(reviewer.email, reviewer.password)
    const employeeSession = await login(employee.email, employee.password)
    const shop = `/shops/${shopId}`
    const restocks = `${shop}/restocks`
    const requests = `${shop}/restock-requests`
    const units = await readTestRows(await request('GET', '/units', undefined, reviewerSession))
    const input = { name: randomUUID(), unitId: units[0]?.unitId, minimumStock: '2.000', targetStock: '20.000' }
    const item = await readTestRow(await request('POST', `${shop}/ingredients`, input, reviewerSession), 201)
    const foreign = await createTestIngredient(pool, otherShop)
    const supplier = await readTestRow(await request('POST', `${shop}/suppliers`, { name: randomUUID() }, reviewerSession), 201)
    const result = await pool.query<{ today: string; later: string; yesterday: string }>(
      `SELECT day::text AS today, (day + 5)::text AS later, (day - 1)::text AS yesterday
       FROM (SELECT (CURRENT_TIMESTAMP AT TIME ZONE timezone)::date AS day FROM shops WHERE shop_id = $1) AS clock`,
      [shopId],
    )
    const dates = result.rows[0]
    assert.ok(dates)
    const stock = (expiryDate: string, quantityReceived: string) => ({
      ingredientId: item.ingredientId, expiryDate, quantityReceived, unitCost: '1.2345',
    })
    const received = { operationId: randomUUID(), receivedAt: new Date().toISOString(), supplierId: supplier.supplierId, referenceNumber: randomUUID() }
    const original = { ...received, items: [stock(dates.today, '2.125')] }
    assert.equal((await request('POST', restocks, original, employeeSession)).status, 403)
    assert.equal((await request('POST', restocks, { ...received, items: [stock(dates.yesterday, '2.125')] }, reviewerSession)).status, 400)
    assert.equal((await request('POST', restocks, {
      ...received, items: [original.items[0], { ...stock(dates.later, '1.000'), ingredientId: foreign.ingredientId }],
    }, reviewerSession)).status, 404)
    const counts = () => pool.query(
      `SELECT (SELECT count(*)::int FROM restocks WHERE shop_id = $1) AS restocks,
        (SELECT count(*)::int FROM restock_items WHERE shop_id = $1) AS items,
        (SELECT count(*)::int FROM ingredient_batches WHERE shop_id = $1) AS batches,
        (SELECT count(*)::int FROM stock_movements WHERE shop_id = $1) AS movements,
        (SELECT sum(quantity_remaining)::text FROM ingredient_batches WHERE shop_id = $1) AS balance`,
      [shopId],
    )
    assert.deepEqual((await counts()).rows, [{ restocks: 0, items: 0, batches: 0, movements: 0, balance: null }])

    const [first, replay] = await Promise.all([original, original].map(body =>
      request('POST', restocks, body, reviewerSession).then(response => readTestRow(response, 201))))
    assert.equal(replay.restockId, first.restockId)
    assert.equal((await request('POST', restocks, { ...original, notes: 'Changed' }, reviewerSession)).status, 409)
    const second = await readTestRow(await request('POST', restocks, {
      ...received, operationId: randomUUID(), referenceNumber: randomUUID(), items: [{ ...stock(dates.later, '3.375'), batchCode: randomUUID() }],
    }, reviewerSession), 201)
    assert.notEqual(first.restockId, second.restockId)
    assert.equal(first.supplierName, supplier.name)
    assert.equal(typeof first.receivedByName, 'string')
    assert.ok(Array.isArray(first.items) && first.items.length === 1)
    assert.equal(first.items[0].expiryDate, dates.today)
    assert.ok(Array.isArray(second.items) && second.items.length === 1)
    assert.equal(second.items[0].expiryDate, dates.later)
    assert.notEqual(first.items[0].batchId, second.items[0].batchId)
    const history = await readTestRows(await request('GET', restocks, undefined, reviewerSession))
    assert.deepEqual(new Set(history.map(entry => entry.restockId)), new Set([first.restockId, second.restockId]))
    assert.equal((await request('GET', restocks, undefined, employeeSession)).status, 403)
    const batchesPath = `${shop}/ingredients/${item.ingredientId}/batches`
    const batches = await readTestRows(await request('GET', batchesPath, undefined, reviewerSession))
    const employeeBatches = await readTestRows(await request('GET', batchesPath, undefined, employeeSession))
    assert.deepEqual(new Set(batches.map(batch => batch.expiryDate)), new Set([dates.today, dates.later]))
    assert.ok(batches.every(batch => batch.unitCost === '1.2345'))
    assert.equal(employeeBatches.length, 2)
    assert.ok(employeeBatches.every(batch => !('unitCost' in batch)))
    assert.equal((await request('GET', `${shop}/ingredients/${foreign.ingredientId}/batches`, undefined, reviewerSession)).status, 404)
    const movements = await pool.query(
      'SELECT movement_type, quantity_change FROM stock_movements WHERE shop_id = $1 ORDER BY movement_id',
      [shopId],
    )
    assert.deepEqual(movements.rows, [
      { movement_type: 'RESTOCK', quantity_change: '2.125' },
      { movement_type: 'RESTOCK', quantity_change: '3.375' },
    ])

    const requestInput = { notes: randomUUID(), items: [{ ingredientId: item.ingredientId, quantityRequested: '4.125' }] }
    const submitted = await readTestRow(await request('POST', requests, requestInput, employeeSession), 201)
    const otherRequest = await readTestRow(await request('POST', requests, requestInput, reviewerSession), 201)
    assert.equal(submitted.status, 'PENDING')
    assert.equal(submitted.requestedByUserId, employee.userId)
    const ownRequests = await readTestRows(await request('GET', requests, undefined, employeeSession))
    assert.deepEqual(ownRequests.map(entry => entry.requestId), [submitted.requestId])
    const reviewerRequests = await readTestRows(await request('GET', requests + '?mine=true', undefined, reviewerSession))
    assert.deepEqual(reviewerRequests.map(row => row.requestId), [otherRequest.requestId])
    const allRequests = await readTestRows(await request('GET', requests, undefined, reviewerSession))
    assert.deepEqual(new Set(allRequests.map(entry => entry.requestId)), new Set([submitted.requestId, otherRequest.requestId]))

    const decision = { status: 'APPROVED', reviewNotes: randomUUID() }
    const reviewPath = `${requests}/${submitted.requestId}`
    assert.equal((await request('PATCH', reviewPath, decision, employeeSession)).status, 403)
    assert.equal((await request('PATCH', `/shops/${otherShop}/restock-requests/${submitted.requestId}`, decision, reviewerSession)).status, 404)
    const reviews = await Promise.all([
      request('PATCH', reviewPath, decision, reviewerSession),
      request('PATCH', reviewPath, decision, reviewerSession),
    ])
    assert.deepEqual(reviews.map(response => response.status).sort(), [200, 409])
    const approved = await readTestRow(reviews.find(response => response.status === 200)!, 200)
    assert.equal(approved.status, 'APPROVED')
    assert.equal(approved.reviewNotes, decision.reviewNotes)
    assert.ok(typeof approved.reviewedAt === 'string')
    assert.deepEqual((await counts()).rows, [{ restocks: 2, items: 2, batches: 2, movements: 2, balance: '5.500' }])

    const notices = await pool.query<{ type: string; recipients: string[] }>(
      `SELECT n.type, array_agg(r.user_id::text ORDER BY r.user_id) AS recipients
       FROM notifications n JOIN notification_recipients r USING (shop_id, notification_id)
       WHERE n.shop_id = $1 GROUP BY n.notification_id ORDER BY n.notification_id`,
      [shopId],
    )
    assert.deepEqual(notices.rows, [
      { type: 'RESTOCK_RECEIVED', recipients: [reviewer.userId, employee.userId] },
      { type: 'RESTOCK_RECEIVED', recipients: [reviewer.userId, employee.userId] },
      { type: 'RESTOCK_REQUEST', recipients: [reviewer.userId] },
      { type: 'RESTOCK_REQUEST', recipients: [reviewer.userId] },
    ])
    const audits = await pool.query(
      'SELECT action, user_id, shop_id FROM audit_logs WHERE table_name IN ($1, $2) ORDER BY audit_id',
      ['restocks', 'restock_requests'],
    )
    assert.deepEqual(audits.rows, [
      { action: 'RECEIVE_RESTOCK', user_id: reviewer.userId, shop_id: shopId },
      { action: 'RECEIVE_RESTOCK', user_id: reviewer.userId, shop_id: shopId },
      { action: 'CREATE_RESTOCK_REQUEST', user_id: employee.userId, shop_id: shopId },
      { action: 'CREATE_RESTOCK_REQUEST', user_id: reviewer.userId, shop_id: shopId },
      { action: 'REVIEW_RESTOCK_REQUEST', user_id: reviewer.userId, shop_id: shopId },
    ])
    assert.equal((await request('GET', restocks + '?page=0', undefined, reviewerSession)).status, 400)
    // Same timestamp exercises the secondary ID sort and keeps both real receipts on the older page.
    await pool.query(`
      INSERT INTO restocks (shop_id, received_by_user_id, received_at)
      SELECT $1, $2, $3 FROM generate_series(1,25)`, [shopId, reviewer.userId, received.receivedAt])
    const newest = await readTestRows(await request('GET', restocks, undefined, reviewerSession))
    const older = await readTestRows(await request('GET', restocks + '?page=2', undefined, reviewerSession))
    assert.equal(newest.length, 25)
    assert.deepEqual(older.map(entry => entry.restockId), [second.restockId, first.restockId])
  })
})
