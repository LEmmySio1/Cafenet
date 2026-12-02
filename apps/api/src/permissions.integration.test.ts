import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestAccount, createTestShop, withIntegrationApp } from './integrationTestApp.js'
import type { ShopPermission, ShopRole } from './auth/shopPermissions.js'

// Resource ids do not exist, so an allowed caller gets 400/404/409 after the permission check, never 401/403.
type Case = { method: string; path: string; permission: ShopPermission; body?: object }
const cases: Case[] = [
  { method: 'POST', path: 'orders', permission: 'pos.use', body: {} },
  { method: 'GET', path: 'orders', permission: 'orders.view' },
  { method: 'GET', path: 'orders/1/receipt', permission: 'orders.view' },
  { method: 'PATCH', path: 'orders/1/status', permission: 'orders.prepare', body: {} },
  { method: 'GET', path: 'orders/1/cancellation', permission: 'orders.cancel' },
  { method: 'POST', path: 'orders/1/cancel', permission: 'orders.cancel', body: {} },
  { method: 'POST', path: 'orders/1/refund', permission: 'refunds.approve', body: {} },
  { method: 'GET', path: 'ingredients', permission: 'inventory.view' },
  { method: 'GET', path: 'ingredients/1/batches', permission: 'inventory.view' },
  { method: 'POST', path: 'ingredients', permission: 'inventory.manage', body: {} },
  { method: 'GET', path: 'restocks', permission: 'inventory.receive' },
  { method: 'POST', path: 'restocks', permission: 'inventory.receive', body: {} },
  { method: 'POST', path: 'waste', permission: 'inventory.recordWaste', body: {} },
  { method: 'POST', path: 'adjustments', permission: 'inventory.adjust', body: {} },
  { method: 'GET', path: 'restock-requests', permission: 'restockRequests.create' },
  { method: 'POST', path: 'restock-requests', permission: 'restockRequests.create', body: {} },
  { method: 'PATCH', path: 'restock-requests/1', permission: 'restockRequests.review', body: {} },
  { method: 'POST', path: 'drinks', permission: 'menu.manage', body: {} },
  { method: 'PUT', path: 'drinks/1/variants/1/recipe', permission: 'menu.manage', body: {} },
  { method: 'GET', path: 'reports/sales', permission: 'finance.view' },
  { method: 'GET', path: 'reports/best-sellers', permission: 'finance.view' },
  { method: 'GET', path: 'reports/audit', permission: 'audit.view' },
  { method: 'GET', path: 'notifications', permission: 'notifications.view' },
  { method: 'PATCH', path: 'notifications/1/read', permission: 'notifications.view', body: {} },
  { method: 'POST', path: 'notifications/check', permission: 'inventory.adjust', body: {} },
]

test('GOAL routes enforce shop permissions per role, membership, shop and session', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    // Loaded after the harness sets DATABASE_URL and SHOP_SLUG, because config/env.ts reads them at import.
    const { canPerform, shopRoles } = await import('./auth/shopPermissions.js')
    const owner = await createTestAccount(pool)
    const outsider = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShopId } = await createTestShop(pool, outsider.userId, 'Asia/Manila')
    const sessions = new Map<ShopRole, string>([['OWNER', await login(owner.email, owner.password)]])
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      const account = await createTestAccount(pool)
      await pool.query('INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, $3)', [shopId, account.userId, role])
      sessions.set(role, await login(account.email, account.password))
    }
    const disabled = await createTestAccount(pool)
    // Sessions exist only for users with an active membership in the configured shop, so sign in first and then remove access.
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE'), ($1, $3, 'EMPLOYEE')", [shopId, disabled.userId, outsider.userId])
    const disabledSession = await login(disabled.email, disabled.password)
    const outsiderSession = await login(outsider.email, outsider.password)
    await pool.query("UPDATE shop_memberships SET status = 'DISABLED' WHERE shop_id = $1 AND user_id = ANY($2::bigint[])", [shopId, [disabled.userId, outsider.userId]])

    for (const route of cases) {
      const url = `/shops/${shopId}/${route.path}`
      const label = `${route.method} ${route.path}`
      assert.equal((await request(route.method, url, route.body)).status, 401, `${label} without a token`)
      assert.equal((await request(route.method, url, route.body, 'invalid-token')).status, 401, `${label} with an unknown token`)
      for (const role of shopRoles) {
        const status = (await request(route.method, url, route.body, sessions.get(role))).status
        if (canPerform(role, route.permission)) {
          assert.ok(![401, 403].includes(status), `${label} should allow ${role}, got ${status}`)
        } else {
          assert.equal(status, 403, `${label} should deny ${role}`)
        }
      }
      assert.equal((await request(route.method, url, route.body, disabledSession)).status, 401, `${label} disabled member`)
      assert.equal((await request(route.method, url, route.body, outsiderSession)).status, 401, `${label} removed member`)
      const ownerSession = sessions.get('OWNER')
      assert.equal((await request(route.method, `/shops/${otherShopId}/${route.path}`, route.body, ownerSession)).status, 404, `${label} other shop`)
    }

    // Revoked sessions stop working immediately.
    const employeeSession = sessions.get('EMPLOYEE')
    assert.equal((await request('GET', `/shops/${shopId}/orders`, undefined, employeeSession)).status, 200)
    assert.equal((await request('POST', '/auth/logout', {}, employeeSession)).status < 300, true)
    assert.equal((await request('GET', `/shops/${shopId}/orders`, undefined, employeeSession)).status, 401)
  })
})
