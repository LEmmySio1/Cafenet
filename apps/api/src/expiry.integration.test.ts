import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createTestAccount, createTestIngredient, createTestShop, readTestRow, receiveTestStock, withIntegrationApp,
} from './integrationTestApp.js'

test('expiry checks write off each batch once, use shop thresholds, and deliver scoped alerts', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShop } = await createTestShop(pool, owner.userId, 'Pacific/Honolulu')
    const { shopId: suspendedShop } = await createTestShop(pool, owner.userId, 'Asia/Manila')
    await pool.query("UPDATE shops SET status = 'SUSPENDED' WHERE shop_id = $1", [suspendedShop])
    await pool.query('UPDATE shops SET expiry_warning_days = 2 WHERE shop_id = $1', [shopId])
    await pool.query("INSERT INTO shop_memberships (shop_id,user_id,role) VALUES ($1,$2,'EMPLOYEE')", [shopId, employee.userId])
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const stale = await createTestIngredient(pool, shopId)
    const near = await createTestIngredient(pool, shopId)
    const low = await createTestIngredient(pool, shopId, '2.000')
    const empty = await createTestIngredient(pool, shopId)
    const foreign = await createTestIngredient(pool, otherShop)
    const hidden = await createTestIngredient(pool, suspendedShop)
    const [expired] = await receiveTestStock(pool, shopId, owner.userId, stale.ingredientId, [
      { quantity: '2.125', daysUntilExpiry: -1 },
    ])
    const [approaching] = await receiveTestStock(pool, shopId, owner.userId, near.ingredientId, [
      { quantity: '5.000', daysUntilExpiry: 2 },
    ])
    await receiveTestStock(pool, shopId, owner.userId, low.ingredientId, [{ quantity: '1.125', daysUntilExpiry: 4 }])
    const [otherExpired] = await receiveTestStock(pool, otherShop, owner.userId, foreign.ingredientId, [
      { quantity: '2.000', daysUntilExpiry: -1 },
    ])
    const [unprocessed] = await receiveTestStock(pool, suspendedShop, owner.userId, hidden.ingredientId, [
      { quantity: '2.000', daysUntilExpiry: -1 },
    ])
    const notices = `/shops/${shopId}/notifications`
    const run = () => request('POST', `${notices}/check`, {}, ownerSession)
    const inbox = (token: string) => request('GET', notices, undefined, token).then(response => readTestRow(response, 200))
    const writeOffs = () => pool.query<{ shop_id: string; batch_id: string; quantity_change: string; recorded_by_user_id: string | null }>(
      "SELECT shop_id,batch_id,quantity_change,recorded_by_user_id FROM stock_movements WHERE movement_type = 'EXPIRY' ORDER BY batch_id",
    )

    assert.equal((await request('POST', `${notices}/check`, {}, employeeSession)).status, 403)
    assert.equal((await run()).status, 204)
    const initial = await inbox(employeeSession)
    assert.equal(initial.criticalCount, 3)
    assert.equal(initial.warningCount, 2)
    assert.ok(Array.isArray(initial.notifications) && initial.notifications.length === 5)
    const lowNotice = initial.notifications.find(item => item.type === 'LOW_STOCK')
    assert.ok(typeof lowNotice?.notificationId === 'string')
    assert.equal(lowNotice.readAt, null)
    const database = await pool.query(
      'SELECT type, ingredient_id, batch_id FROM notifications WHERE shop_id = $1 ORDER BY type, ingredient_id',
      [shopId],
    )
    assert.deepEqual(database.rows, [
      { type: 'EXPIRED', ingredient_id: stale.ingredientId, batch_id: expired.batchId },
      { type: 'EXPIRING', ingredient_id: near.ingredientId, batch_id: approaching.batchId },
      { type: 'LOW_STOCK', ingredient_id: low.ingredientId, batch_id: null },
      { type: 'OUT_OF_STOCK', ingredient_id: stale.ingredientId, batch_id: null },
      { type: 'OUT_OF_STOCK', ingredient_id: empty.ingredientId, batch_id: null },
    ])

    const marked = `${notices}/${lowNotice.notificationId}/read`
    assert.equal((await request('PATCH', marked, undefined, employeeSession)).status, 204)
    const read = await inbox(employeeSession)
    assert.ok(Array.isArray(read.notifications))
    const whoRead = read.notifications.find(item => item.notificationId === lowNotice.notificationId)
    assert.ok(typeof whoRead?.readAt === 'string')
    assert.equal((await request('PATCH', marked, undefined, employeeSession)).status, 204)
    assert.deepEqual(await inbox(employeeSession), read)
    const ownerInbox = await inbox(ownerSession)
    assert.ok(Array.isArray(ownerInbox.notifications))
    assert.equal(ownerInbox.notifications.find(item => item.notificationId === lowNotice.notificationId)?.readAt, null)

    assert.deepEqual((await Promise.all([run(), run()])).map(response => response.status), [204, 204])
    assert.deepEqual((await writeOffs()).rows, [{
      shop_id: shopId, batch_id: expired.batchId, quantity_change: '-2.125', recorded_by_user_id: null,
    }])
    assert.equal((await pool.query('SELECT 1 FROM notifications WHERE shop_id = $1', [shopId])).rowCount, 5)
    await receiveTestStock(pool, shopId, owner.userId, low.ingredientId, [{ quantity: '10.000', daysUntilExpiry: 4 }])
    assert.equal((await run()).status, 204)
    const refreshed = await inbox(employeeSession)
    assert.equal(refreshed.criticalCount, 3)
    assert.equal(refreshed.warningCount, 1)
    assert.ok(Array.isArray(refreshed.notifications))
    assert.ok(refreshed.notifications.find(item => item.notificationId === lowNotice.notificationId)?.resolvedAt)

    const expiryNotice = refreshed.notifications.find(item => item.type === 'EXPIRED')
    assert.equal(expiryNotice?.resolvedAt, null)
    const disposal = `${notices}/${expiryNotice?.notificationId}/disposal`
    assert.equal((await request('PATCH', disposal, undefined, employeeSession)).status, 403)
    assert.equal((await request('PATCH', disposal, undefined, ownerSession)).status, 204)
    assert.equal((await request('PATCH', disposal, undefined, ownerSession)).status, 404)
    const confirmed = await inbox(employeeSession)
    assert.equal(confirmed.criticalCount, 2)
    assert.ok(Array.isArray(confirmed.notifications))
    assert.ok(confirmed.notifications.find(item => item.type === 'EXPIRED')?.disposalConfirmedAt)
    assert.equal((await pool.query("SELECT 1 FROM audit_logs WHERE shop_id=$1 AND user_id=$2 AND action='CONFIRM_EXPIRY_DISPOSAL'", [shopId, owner.userId])).rowCount, 1)
    await pool.query(`
      WITH inserted AS (
        INSERT INTO notifications (shop_id, type, title, message)
        SELECT $1, 'RESTOCK_RECEIVED', gen_random_uuid()::text, gen_random_uuid()::text FROM generate_series(1,25)
        RETURNING notification_id
      )
      INSERT INTO notification_recipients (shop_id, notification_id, user_id)
      SELECT $1, notification_id, $2 FROM inserted`, [shopId, employee.userId])
    const page = (query: string) => request('GET', notices + query, undefined, employeeSession).then(response => readTestRow(response, 200))
    const firstPage = await page('?page=1')
    const olderPage = await page('?page=2&unread=true')
    assert.ok(Array.isArray(firstPage.notifications) && Array.isArray(olderPage.notifications))
    assert.equal(firstPage.notifications.length, 25)
    assert.equal(olderPage.notifications.length, 4)
    assert.equal(olderPage.criticalCount, 2)
    const newerIds = new Set(firstPage.notifications.map(item => item.notificationId))
    assert.ok(olderPage.notifications.every(item => !item.readAt && !newerIds.has(item.notificationId)))

    const { startStockAlertJob } = await import('./app/services/expiry.js')
    const stop = startStockAlertJob()
    await stop()
    assert.deepEqual((await writeOffs()).rows, [{
      shop_id: shopId, batch_id: expired.batchId, quantity_change: '-2.125', recorded_by_user_id: null,
    }])
    const unmanaged = await pool.query(
      'SELECT batch_id,quantity_remaining FROM ingredient_batches WHERE batch_id = ANY($1::bigint[]) ORDER BY batch_id',
      [[otherExpired.batchId, unprocessed.batchId]],
    )
    assert.deepEqual(unmanaged.rows, [otherExpired.batchId, unprocessed.batchId].map(batch_id => ({ batch_id, quantity_remaining: '2.000' })))
    assert.equal((await request('GET', `/shops/${otherShop}/notifications`, undefined, ownerSession)).status, 404)
    assert.equal((await request('GET', `/shops/${otherShop}/notifications`, undefined, employeeSession)).status, 404)
  })
})
