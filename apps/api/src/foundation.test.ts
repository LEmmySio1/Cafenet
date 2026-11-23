import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createApp } from './app.js'
import { canManageUser, canAccessOwnRecord, type Principal } from './auth/roles.js'
import { hashPassword, verifyPassword } from './auth/passwords.js'
import { sendJson, readJson } from './http/json.js'
import type { Route } from './routes.js'
import { clearFailures, recordFailure, retryAfterSeconds } from './auth/loginLimiter.js'
import { readCredentials } from './app/controllers/auth.js'
import { canPerform, shopPermissions, shopRoles } from './auth/shopPermissions.js'

test('managers cannot promote employees or modify ROOT; ownership is enforced', () => {
  const manager: Principal = { userId: '1', role: 'ADMIN' }
  const employee: Principal = { userId: '2', role: 'EMPLOYEE' }
  assert.equal(canManageUser(manager, employee), true)
  assert.equal(canManageUser(manager, employee, 'ADMIN'), false)
  assert.equal(canManageUser(manager, { userId: '3', role: 'SUPER_ADMIN' }), false)
  assert.equal(canManageUser(employee, manager), false)
  assert.equal(canAccessOwnRecord(employee, '1'), false)
  assert.equal(canAccessOwnRecord(employee, '2'), true)
})
test('password hashes are salted and reject incorrect passwords and malformed hashes', async () => {
  const hash = await hashPassword('a-long-test-password')
  assert.notEqual(hash, await hashPassword('a-long-test-password'))
  assert.equal(await verifyPassword('a-long-test-password', hash), true)
  assert.equal(await verifyPassword('incorrect', hash), false)
  assert.equal(await verifyPassword('anything', 'invalid'), false)
})
test('HTTP boundaries reject missing identity, forbidden roles, bad JSON, and oversized bodies', async () => {
  const routes: Route[] = [
    { method: 'GET', path: '/private', access: ['ADMIN'], handle: (_req, res) => sendJson(res, 200, { ok: true }) },
    { method: 'GET', path: '/signed-in', access: 'authenticated', handle: (_req, res) => sendJson(res, 200, { ok: true }) },
    { method: 'POST', path: '/json', access: 'public', handle: async (req, res) => sendJson(res, 200, await readJson(req)) },
    { method: 'GET', path: '/error', access: 'public', handle: () => { throw new Error('secret database detail') } },
  ]
  const server = createServer(createApp(routes, async header => header === 'Bearer admin'
    ? { userId: '1', role: 'ADMIN' } : header === 'Bearer employee' ? { userId: '2', role: 'EMPLOYEE' } : null))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}`
  try {
    assert.equal((await fetch(url + '/private')).status, 401)
    assert.equal((await fetch(url + '/private', { headers: { authorization: 'Bearer employee' } })).status, 403)
    assert.equal((await fetch(url + '/private', { headers: { authorization: 'Bearer admin' } })).status, 200)
    assert.equal((await fetch(url + '/signed-in')).status, 401)
    assert.equal((await fetch(url + '/signed-in', { headers: { authorization: 'Bearer employee' } })).status, 200)
    assert.equal((await fetch(url + '/missing')).status, 404)
    assert.equal((await fetch(url + '/json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status, 400)
    assert.equal((await fetch(url + '/json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(65537) })).status, 413)
    const error = await fetch(url + '/error')
    assert.equal(error.status, 500)
    assert.equal((await error.text()).includes('secret database detail'), false)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
test('sign-in input is narrowed and repeated failures are limited per email', () => {
  assert.deepEqual(readCredentials({ email: '  Owner@Example.COM ', password: 'secret' }), { email: 'owner@example.com', password: 'secret' })
  for (const body of [null, [], { email: 'a@b.c' }, { email: 'a@b.c', password: '' }, { email: 'a@b.c', password: 'x', role: 'OWNER' }])
    assert.throws(() => readCredentials(body))
  const start = 1_000_000
  for (let attempt = 0; attempt < 4; attempt += 1) recordFailure('limit@test', start)
  assert.equal(retryAfterSeconds('limit@test', start), 0)
  recordFailure('limit@test', start)
  assert.equal(retryAfterSeconds('limit@test', start), 900)
  assert.equal(retryAfterSeconds('limit@test', start + 900_000), 0)
  clearFailures('limit@test')
  assert.equal(retryAfterSeconds('limit@test', start), 0)
})
test('shop roles grant features from the specification and never more', () => {
  for (const permission of ['finance.view', 'refunds.approve', 'inventory.receive', 'inventory.adjust', 'staff.manageEmployees', 'audit.view', 'shop.settings'] as const)
    assert.equal(canPerform('EMPLOYEE', permission), false)
  for (const permission of ['pos.use', 'inventory.recordWaste', 'restockRequests.create', 'attendance.own'] as const)
    assert.equal(canPerform('EMPLOYEE', permission), true)
  for (const permission of ['shop.settings', 'storefront.publish', 'staff.manageManagers', 'ownership.transfer'] as const) {
    assert.equal(canPerform('MANAGER', permission), false)
    assert.equal(canPerform('OWNER', permission), true)
  }
  assert.ok(shopPermissions.EMPLOYEE.every(permission => canPerform('MANAGER', permission)))
  assert.ok(shopPermissions.MANAGER.every(permission => canPerform('OWNER', permission)))
  for (const role of shopRoles) assert.equal(new Set(shopPermissions[role]).size, shopPermissions[role].length)
})
