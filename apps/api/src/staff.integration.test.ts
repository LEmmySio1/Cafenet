import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { hashPassword } from './auth/passwords.js'
import { withIntegrationApp } from './integrationTestApp.js'

test('staff permissions, invitation lifecycle, and concurrent writes are scoped to one shop', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const password = randomUUID()
    const passwordHash = await hashPassword(password)
    const freshEmail = () => `${randomUUID()}@example.invalid`
    const createAccount = async () => {
      const result = await pool.query<{ user_id: string; email: string }>(
        `INSERT INTO users (role_id, first_name, last_name, email, password_hash)
         SELECT role_id, $1, $2, $3, $4 FROM roles WHERE code = 'EMPLOYEE' RETURNING user_id, email`,
        ['First', 'Last', freshEmail(), passwordHash],
      )
      assert.ok(result.rows[0])
      return result.rows[0]
    }
    const owner = await createAccount()
    const manager = await createAccount()
    const colleague = await createAccount()
    const employee = await createAccount()
    const outsider = await createAccount()
    const otherOwner = await createAccount()
    const createShop = async (userId: string, slug?: string) => {
      const name = slug ?? randomUUID()
      const result = await pool.query<{ shop_id: string }>(
        "INSERT INTO shops (name, slug, created_by_user_id, status) VALUES ($1, $1, $2, 'ACTIVE') RETURNING shop_id",
        [name, userId],
      )
      assert.ok(result.rows[0])
      return { id: result.rows[0].shop_id, name }
    }
    const shop = await createShop(owner.user_id, shopSlug)
    const otherShop = await createShop(otherOwner.user_id)
    const addMembership = async (shopId: string, userId: string, role: string) => {
      const result = await pool.query<{ membership_id: string }>(
        'INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, $3) RETURNING membership_id',
        [shopId, userId, role],
      )
      assert.ok(result.rows[0])
      return result.rows[0].membership_id
    }
    const ownerId = await addMembership(shop.id, owner.user_id, 'OWNER')
    const managerId = await addMembership(shop.id, manager.user_id, 'MANAGER')
    const colleagueId = await addMembership(shop.id, colleague.user_id, 'MANAGER')
    const employeeId = await addMembership(shop.id, employee.user_id, 'EMPLOYEE')
    const otherOwnerId = await addMembership(otherShop.id, otherOwner.user_id, 'OWNER')
    const ownerSession = await login(owner.email, password)
    const managerSession = await login(manager.email, password)
    const employeeSession = await login(employee.email, password)
    for (const email of [outsider.email, otherOwner.email]) {
      assert.equal((await request('POST', '/auth/login', { email, password })).status, 401)
    }

    const members = `/shops/${shop.id}/members`
    const invitations = `/shops/${shop.id}/invitations`
    const expect = async (method: string, path: string, status: number, data?: object, session?: string) => {
      const response = await request(method, path, data, session)
      assert.equal(response.status, status, `${method} should return ${status}`)
      return response
    }
    const parseInvite = async (response: Response) => {
      const data: unknown = await response.json()
      assert.ok(data && typeof data === 'object' && 'invitationId' in data && typeof data.invitationId === 'string')
      assert.ok('invitePath' in data && typeof data.invitePath === 'string')
      const match = /^\/#\/accept-invitation\/([a-f0-9]{64})$/.exec(data.invitePath)
      assert.ok(match, 'Invitation response contains a path with a 32-byte hex token')
      const token = match[1]
      return { id: data.invitationId, token, resource: `/invitations/${token}` }
    }
    const invite = async (email: string, role: string, session: string) =>
      parseInvite(await expect('POST', invitations, 201, { email, role }, session))
    const disable = { status: 'DISABLED' }

    await expect('GET', members, 401)
    await expect('GET', members, 403, undefined, employeeSession)
    const memberList: unknown = await (await expect('GET', members, 200, undefined, managerSession)).json()
    assert.ok(Array.isArray(memberList))
    assert.deepEqual(new Set(memberList.map(member => member.membershipId)), new Set([ownerId, managerId, colleagueId, employeeId]))

    await expect('GET', `/shops/${otherShop.id}/members`, 404, undefined, managerSession)
    await expect('PATCH', `${members}/${otherOwnerId}`, 404, disable, ownerSession)
    await expect('PATCH', `${members}/${colleagueId}`, 403, disable, managerSession)
    await expect('PATCH', `${members}/${managerId}`, 403, disable, managerSession)
    await expect('PATCH', `${members}/${ownerId}`, 403, disable, ownerSession)
    await expect('PATCH', `${members}/${ownerId}`, 403, { role: 'EMPLOYEE' }, managerSession)
    await expect('POST', invitations, 403, { email: freshEmail(), role: 'MANAGER' }, managerSession)
    await expect('POST', invitations, 409, { email: employee.email.toUpperCase(), role: 'EMPLOYEE' }, managerSession)

    const started = await pool.query<{ started_at: string }>('SELECT clock_timestamp()::text AS started_at')
    const duplicateInvites = await Promise.all([
      request('POST', invitations, { email: outsider.email, role: 'EMPLOYEE' }, managerSession),
      request('POST', invitations, { email: outsider.email.toUpperCase(), role: 'EMPLOYEE' }, managerSession),
    ])
    assert.deepEqual(duplicateInvites.map(response => response.status).sort(), [201, 409])
    const existingInvite = await parseInvite(duplicateInvites.find(response => response.status === 201)!)
    const stored = await pool.query<{ token_hash: string; expires_in_seven_days: boolean }>(
      `SELECT token_hash,
         expires_at BETWEEN $2::timestamptz + INTERVAL '168 hours' AND clock_timestamp() + INTERVAL '168 hours' AS expires_in_seven_days
       FROM shop_invitations WHERE invitation_id = $1`,
      [existingInvite.id, started.rows[0]?.started_at],
    )
    assert.equal(stored.rows[0]?.token_hash, createHash('sha256').update(existingInvite.token).digest('hex'))
    assert.equal(stored.rows[0]?.expires_in_seven_days, true)
    const pending = await expect('GET', invitations, 200, undefined, managerSession)
    const pendingData: unknown = await pending.json()
    assert.ok(Array.isArray(pendingData))
    const pendingInvite = pendingData.find(item => item.invitationId === existingInvite.id)
    assert.ok(pendingInvite)
    assert.deepEqual(Object.keys(pendingInvite).sort(), ['email', 'expiresAt', 'invitationId', 'role'])

    const view = await expect('GET', existingInvite.resource, 200)
    assert.deepEqual(await view.json(), { shopName: shop.name, role: 'EMPLOYEE', hasAccount: true })
    await expect('POST', `${existingInvite.resource}/accept`, 401, {})
    await expect('POST', `${existingInvite.resource}/accept`, 403, {}, ownerSession)
    await expect('POST', `${existingInvite.resource}/accept`, 400, { currentPassword: randomUUID() })
    await expect('POST', `${existingInvite.resource}/accept`, 204, { currentPassword: password })
    const outsiderSession = await login(outsider.email, password)
    await expect('GET', existingInvite.resource, 404)
    await expect('POST', `${existingInvite.resource}/accept`, 404, {}, outsiderSession)
    const accepted = await pool.query(
      'SELECT status, accepted_by_user_id FROM shop_invitations WHERE invitation_id = $1',
      [existingInvite.id],
    )
    assert.deepEqual(accepted.rows, [{ status: 'ACCEPTED', accepted_by_user_id: outsider.user_id }])
    const granted = await pool.query(
      'SELECT role, status FROM shop_memberships WHERE shop_id = $1 AND user_id = $2',
      [shop.id, outsider.user_id],
    )
    assert.deepEqual(granted.rows, [{ role: 'EMPLOYEE', status: 'ACTIVE' }])

    const newEmail = freshEmail()
    const newInvite = await invite(newEmail, 'MANAGER', ownerSession)
    const newView = await expect('GET', newInvite.resource, 200)
    assert.deepEqual(await newView.json(), { shopName: shop.name, role: 'MANAGER', hasAccount: false })
    const signup = { firstName: 'New', lastName: 'Member', password: randomUUID() }
    await expect('POST', `${newInvite.resource}/accept`, 400, { ...signup, password: 'short' })
    const uses = await Promise.all([
      request('POST', `${newInvite.resource}/accept`, signup),
      request('POST', `${newInvite.resource}/accept`, signup),
    ])
    assert.deepEqual(uses.map(response => response.status).sort(), [204, 404])
    const newSession = await login(newEmail, signup.password)
    await expect('GET', members, 200, undefined, newSession)

    const revoked = await invite(freshEmail(), 'EMPLOYEE', managerSession)
    await expect('DELETE', `/shops/${otherShop.id}/invitations/${revoked.id}`, 404, undefined, ownerSession)
    await expect('DELETE', `${invitations}/${revoked.id}`, 204, undefined, managerSession)
    await expect('GET', revoked.resource, 404)
    await expect('POST', `${revoked.resource}/accept`, 404, signup)

    const expired = await invite(freshEmail(), 'EMPLOYEE', managerSession)
    await pool.query(
      "UPDATE shop_invitations SET created_at = NOW() - INTERVAL '8 days', expires_at = NOW() - INTERVAL '1 day' WHERE invitation_id = $1",
      [expired.id],
    )
    await expect('GET', expired.resource, 404)
    await expect('POST', `${expired.resource}/accept`, 404, signup)

    const unavailable = await invite(freshEmail(), 'EMPLOYEE', managerSession)
    await expect('PATCH', `${members}/${managerId}`, 200, disable, ownerSession)
    await expect('GET', members, 401, undefined, managerSession)
    await expect('GET', '/me', 401, undefined, managerSession)
    await expect('POST', '/auth/login', 401, { email: manager.email, password })
    await expect('POST', `${unavailable.resource}/accept`, 404, signup)
    await expect('PATCH', `${members}/${managerId}`, 200, { status: 'ACTIVE' }, ownerSession)
    await expect('GET', members, 200, undefined, await login(manager.email, password))
    await expect('PATCH', `${members}/${employeeId}`, 200, { role: 'MANAGER' }, ownerSession)
    await expect('GET', members, 200, undefined, employeeSession)

    const audit = await pool.query<{ action: string; user_id: string; shop_id: string; record_id: string; old_values: unknown; new_values: unknown }>(
      'SELECT action, user_id, shop_id, record_id, old_values, new_values FROM audit_logs ORDER BY audit_id',
    )
    assert.deepEqual(audit.rows.map(row => row.action).sort(), [
      'ACCEPT_INVITATION', 'ACCEPT_INVITATION',
      'CREATE_INVITATION', 'CREATE_INVITATION', 'CREATE_INVITATION', 'CREATE_INVITATION', 'CREATE_INVITATION',
      'REVOKE_INVITATION', 'UPDATE_MEMBERSHIP', 'UPDATE_MEMBERSHIP', 'UPDATE_MEMBERSHIP',
    ])
    for (const row of audit.rows) {
      assert.equal(row.shop_id, shop.id)
      assert.ok(row.user_id)
      const details = JSON.stringify([row.old_values, row.new_values])
      assert.ok(!/token|password/i.test(details), 'Audit details contain no token or password fields')
    }
    assert.ok(audit.rows.some(row => row.action === 'ACCEPT_INVITATION' && row.user_id === outsider.user_id))
    assert.ok(audit.rows.some(row => row.action === 'REVOKE_INVITATION' && row.user_id === manager.user_id && row.record_id === revoked.id))
    assert.ok(audit.rows.filter(row => row.action === 'UPDATE_MEMBERSHIP').every(row => row.user_id === owner.user_id))
  })
})
