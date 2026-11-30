import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestShop, withIntegrationApp } from './integrationTestApp.js'

test('ownership transfer accepts only an active manager of the same shop and audits exactly one change', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const manager = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const inactive = await createTestAccount(pool)
    const foreignOwner = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: foreignShopId } = await createTestShop(pool, foreignOwner.userId, 'Asia/Manila')
    const added = await pool.query<{ user_id: string; membership_id: string }>(
      `INSERT INTO shop_memberships (shop_id, user_id, role, status)
       VALUES ($1, $2, 'MANAGER', 'ACTIVE'), ($1, $3, 'EMPLOYEE', 'ACTIVE'), ($1, $4, 'MANAGER', 'DISABLED')
       RETURNING user_id, membership_id`, [shopId, manager.userId, employee.userId, inactive.userId],
    )
    const managerId = added.rows.find(row => row.user_id === manager.userId)?.membership_id
    const employeeId = added.rows.find(row => row.user_id === employee.userId)?.membership_id
    const inactiveId = added.rows.find(row => row.user_id === inactive.userId)?.membership_id
    assert.ok(managerId && employeeId && inactiveId)
    const lookup = await pool.query<{ user_id: string; membership_id: string }>(
      "SELECT user_id, membership_id FROM shop_memberships WHERE role = 'OWNER' ORDER BY user_id",
    )
    const ownerId = lookup.rows.find(row => row.user_id === owner.userId)?.membership_id
    const foreignId = lookup.rows.find(row => row.user_id === foreignOwner.userId)?.membership_id
    assert.ok(ownerId && foreignId)
    const snapshot = () => pool.query(
      'SELECT membership_id, shop_id, role, status FROM shop_memberships ORDER BY membership_id',
    )
    const before = await snapshot()
    const ownerSession = await login(owner.email, owner.password)
    const managerSession = await login(manager.email, manager.password)
    const route = `/shops/${shopId}/ownership-transfer`
    const confirmation = { membershipId: managerId, currentPassword: owner.password }

    assert.equal((await request('POST', route, confirmation)).status, 401)
    assert.equal((await request('POST', route, { ...confirmation, currentPassword: manager.password }, managerSession)).status, 403)
    assert.equal((await request('POST', route, { ...confirmation, currentPassword: randomUUID() }, ownerSession)).status, 400)
    for (const membershipId of [ownerId, employeeId, inactiveId, foreignId])
      assert.equal((await request('POST', route, { ...confirmation, membershipId }, ownerSession)).status, 400)
    assert.deepEqual((await snapshot()).rows, before.rows)
    assert.equal((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'TRANSFER_OWNERSHIP'")).rowCount, 0)

    const submitted = await Promise.all([
      request('POST', route, confirmation, ownerSession),
      request('POST', route, confirmation, ownerSession),
    ])
    assert.deepEqual(submitted.map(response => response.status).sort(), [204, 403])
    const after = await snapshot()
    assert.deepEqual(after.rows, before.rows.map(row =>
      row.membership_id === managerId ? { ...row, role: 'OWNER' }
        : row.membership_id === ownerId ? { ...row, role: 'MANAGER' } : row,
    ))
    const audit = await pool.query(
      "SELECT shop_id, user_id, table_name, record_id, old_values, new_values FROM audit_logs WHERE action = 'TRANSFER_OWNERSHIP'",
    )
    assert.deepEqual(audit.rows, [{
      shop_id: shopId,
      user_id: owner.userId,
      table_name: 'shops',
      record_id: shopId,
      old_values: { ownerMembershipId: ownerId },
      new_values: { ownerMembershipId: managerId },
    }])
  })
})
