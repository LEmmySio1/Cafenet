import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { hashPassword, verifyPassword } from './auth/passwords.js'
import { sendJson, readJson } from './http/json.js'
import type { Route } from './routes.js'
import { beginLoginAttempt } from './auth/loginLimiter.js'
import { matchesChecksum, migrationChecksum } from './database/checksums.js'

process.env.SHOP_SLUG = `unit-${randomUUID()}`
const { createApp } = await import('./app.js')
const { readCredentials } = await import('./app/controllers/auth.js')
const { canPerform, requireShopPermission, shopPermissions, shopRoles } = await import('./auth/shopPermissions.js')

test('readiness stays unavailable during database connection failures without changing liveness', async context => {
  const { pool } = await import('./database/database.js')
  context.mock.method(pool, 'connect', async () => { throw new Error('private connection detail') })
  const server = createServer(createApp())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const base = `http://127.0.0.1:${address.port}`
    const ready = await fetch(base + '/ready')
    assert.equal(ready.status, 503)
    assert.deepEqual(await ready.json(), { status: 'unavailable' })
    assert.equal((await fetch(base + '/health')).status, 200)
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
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
    { method: 'GET', path: '/shops/:shopId/ingredients', access: 'authenticated', handle: (_req, res, _user, params) => sendJson(res, 200, params) },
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
    const headers = { authorization: 'Bearer employee' }
    assert.deepEqual(await (await fetch(url + '/shops/42/ingredients', { headers })).json(), { shopId: '42' })
    assert.equal((await fetch(url + '/shops/42/ingredients')).status, 401)
    assert.equal((await fetch(url + '/shops//ingredients', { headers })).status, 404)
    assert.equal((await fetch(url + '/shops/42/ingredients/more', { headers })).status, 404)
    assert.equal((await fetch(url + '/missing')).status, 404)
    assert.equal((await fetch(url + '/json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status, 400)
    assert.equal((await fetch(url + '/json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(65537) })).status, 413)
    const streamed = await new Promise<number | undefined>((resolve, reject) => {
      const client = request(url + '/json', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' },
      }, response => {
        response.resume()
        response.on('end', () => resolve(response.statusCode))
        response.on('error', reject)
      })
      client.on('error', reject)
      client.write('x'.repeat(32768))
      client.end('x'.repeat(32769))
    })
    assert.equal(streamed, 413)
    const error = await fetch(url + '/error')
    assert.equal(error.status, 500)
    assert.equal((await error.text()).includes('secret database detail'), false)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
test('sign-in input is narrowed', () => {
  assert.deepEqual(readCredentials({ email: '  Owner@Example.COM ', password: 'secret' }), { email: 'owner@example.com', password: 'secret' })
  for (const body of [
    null, [], { email: 'a@b.c' }, { email: 'a@b.c', password: '' }, { email: 'a@b.c', password: 'x', role: 'OWNER' },
    { email: 'a\0b@example.invalid', password: 'x' },
  ])
    assert.throws(() => readCredentials(body))
})

test('login limiter reserves space for pending failures and resets after expiry or success', () => {
  const now = 1_000_000
  for (let index = 0; index < 4; index += 1) {
    const attempt = beginLoginAttempt('limit@test', now)
    assert.ok('finish' in attempt)
    attempt.finish(false)
  }
  const last = beginLoginAttempt('limit@test', now)
  assert.ok('finish' in last)
  assert.deepEqual(beginLoginAttempt('limit@test', now), { retryAfter: 1 })
  last.finish(false)
  assert.deepEqual(beginLoginAttempt('limit@test', now), { retryAfter: 900 })

  const afterExpiry = beginLoginAttempt('limit@test', now + 900_000)
  assert.ok('finish' in afterExpiry)
  afterExpiry.finish(false)
  const successful = beginLoginAttempt('limit@test', now + 900_000)
  assert.ok('finish' in successful)
  successful.finish(true)
  for (let index = 0; index < 5; index += 1) {
    const attempt = beginLoginAttempt('limit@test', now + 900_000)
    assert.ok('finish' in attempt)
    attempt.finish(false)
  }
  assert.deepEqual(beginLoginAttempt('limit@test', now + 900_000), { retryAfter: 900 })
})

test('login limiter bounds process concurrency and tracked email keys', () => {
  const now = 3_000_000
  const pending = Array.from({ length: 4 }, (_, index) => beginLoginAttempt(`pending-${index}@test`, now))
  assert.deepEqual(beginLoginAttempt('another@test', now), { retryAfter: 1 })
  for (const attempt of pending) {
    assert.ok('finish' in attempt)
    attempt.finish()
  }

  for (let index = 0; index < 10000; index += 1) {
    const attempt = beginLoginAttempt(`failure-${index}@test`, now)
    assert.ok('finish' in attempt)
    attempt.finish(false)
  }
  assert.deepEqual(beginLoginAttempt('another@test', now), { retryAfter: 1 })
  const afterExpiry = beginLoginAttempt('another@test', now + 900_000)
  assert.ok('finish' in afterExpiry)
  afterExpiry.finish()
})

test('shop permission checks reject IDs outside the positive PostgreSQL bigint range', async () => {
  for (const shopId of ['0', '-1', 'abc', '01', '9223372036854775808', '10000000000000000000']) {
    await assert.rejects(requireShopPermission('1', shopId, 'inventory.view'), { status: 404 })
  }
})
test('shop roles grant features from the specification and never more', () => {
  for (const permission of ['finance.view', 'orders.discount', 'refunds.approve', 'inventory.receive', 'inventory.adjust', 'staff.manageEmployees', 'audit.view', 'shop.settings'] as const)
    assert.equal(canPerform('EMPLOYEE', permission), false)
  for (const permission of ['pos.use', 'inventory.recordWaste', 'restockRequests.create', 'attendance.own'] as const)
    assert.equal(canPerform('EMPLOYEE', permission), true)
  for (const permission of ['shop.settings', 'staff.manageManagers', 'ownership.transfer'] as const) {
    assert.equal(canPerform('MANAGER', permission), false)
    assert.equal(canPerform('OWNER', permission), true)
  }
  assert.ok(shopPermissions.EMPLOYEE.every(permission => canPerform('MANAGER', permission)))
  assert.ok(shopPermissions.MANAGER.every(permission => canPerform('OWNER', permission)))
  for (const role of shopRoles) assert.equal(new Set(shopPermissions[role]).size, shopPermissions[role].length)
})
test('migration checksums ignore line endings but still reject edits', () => {
  const lf = 'CREATE TABLE a (id INT);\nCREATE TABLE b (id INT);\n'
  const crlf = lf.replace(/\n/g, '\r\n')
  // Hash exactly as earlier runners did, without normalizing.
  const recorded = (source: string) => createHash('sha256').update(source).digest('hex')
  assert.equal(migrationChecksum(lf), recorded(lf))
  assert.equal(migrationChecksum(crlf), recorded(lf))
  for (const source of [lf, crlf])
    for (const ledger of [recorded(lf), recorded(crlf)]) assert.equal(matchesChecksum(source, ledger), true)
  assert.equal(matchesChecksum(lf.replace('b (id', 'c (id'), recorded(lf)), false)
  assert.equal(matchesChecksum(lf + '\n', recorded(crlf)), false)
})
test('docs/roles-and-features.md matches the permission matrix in shopPermissions.ts', async () => {
  const { readFile } = await import('node:fs/promises')
  const doc = await readFile(new URL('../../../docs/roles-and-features.md', import.meta.url), 'utf8')
  const documented = new Map<string, readonly boolean[]>()
  for (const line of doc.split(/\r?\n/)) {
    const cells = line.split('|').map(cell => cell.trim())
    const code = /^`([A-Za-z]+\.[A-Za-z]+)`$/.exec(cells[2] ?? '')?.[1]
    if (code && cells.length >= 6) documented.set(code, [cells[3], cells[4], cells[5]].map(cell => cell === '✓'))
  }
  const active = new Set(shopRoles.flatMap(role => shopPermissions[role]))
  for (const permission of active) {
    const row = documented.get(permission)
    assert.ok(row, `${permission} is missing from docs/roles-and-features.md`)
    shopRoles.forEach((role, index) => assert.equal(row[index], canPerform(role, permission), `${permission} for ${role}`))
  }
  for (const code of documented.keys()) assert.ok(active.has(code as never), `${code} is documented but not granted to any role`)
})
