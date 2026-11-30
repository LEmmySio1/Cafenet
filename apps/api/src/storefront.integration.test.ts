import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestShop, readTestRow, withIntegrationApp } from './integrationTestApp.js'

test('shop settings stay owner-only and storefront routes are disabled', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const manager = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShop } = await createTestShop(pool, owner.userId, 'Asia/Manila')
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'MANAGER')", [shopId, manager.userId])
    const ownerSession = await login(owner.email, owner.password)
    const managerSession = await login(manager.email, manager.password)
    const settingsPath = `/shops/${shopId}/settings`
    const settings = {
      name: randomUUID(), description: randomUUID(), contact_email: `${randomUUID()}@example.invalid`,
      phone: null, address: randomUUID(), timezone: 'Pacific/Honolulu', currency: 'USD',
      expiry_warning_days: 2, order_delay_minutes: 25,
    }
    const initial = await readTestRow(await request('GET', settingsPath, undefined, ownerSession), 200)
    assert.equal(initial.expiry_warning_days, 5)
    assert.equal(initial.order_delay_minutes, 10)
    assert.equal((await request('GET', settingsPath, undefined, managerSession)).status, 403)
    assert.equal((await request('PUT', settingsPath, settings, managerSession)).status, 403)
    assert.equal((await request('PUT', `/shops/${otherShop}/settings`, settings, ownerSession)).status, 404)
    assert.equal((await request('PUT', settingsPath, { ...settings, timezone: randomUUID() }, ownerSession)).status, 400)
    assert.equal((await request('PUT', settingsPath, { ...settings, order_delay_minutes: 0 }, ownerSession)).status, 400)
    const saved = await readTestRow(await request('PUT', settingsPath, settings, ownerSession), 200)
    assert.deepEqual(saved, settings)
    await pool.query(
      'INSERT INTO orders (shop_id, order_number, created_by_user_id, subtotal, total_amount) VALUES ($1,$2,$3,0,0)',
      [shopId, randomUUID(), owner.userId],
    )
    assert.equal((await request('PUT', settingsPath, { ...settings, currency: 'PHP' }, ownerSession)).status, 409)

    const privatePath = `/shops/${shopId}/storefront`
    assert.equal((await request('GET', `/storefronts/${shopSlug}`)).status, 404)
    assert.equal((await request('GET', privatePath, undefined, ownerSession)).status, 404)
    assert.equal((await request('PUT', privatePath, {}, ownerSession)).status, 404)
    assert.equal((await request('POST', `${privatePath}/publish`, {}, ownerSession)).status, 404)
    const audit = await pool.query('SELECT action, shop_id, user_id FROM audit_logs ORDER BY audit_id')
    assert.deepEqual(audit.rows, [{ action: 'UPDATE_SHOP_SETTINGS', shop_id: shopId, user_id: owner.userId }])
  })
})
