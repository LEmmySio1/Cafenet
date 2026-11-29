import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { hashPassword } from './auth/passwords.js'
import { createTestShop, withIntegrationApp } from './integrationTestApp.js'

test('profile and password updates enforce account rules and audit safe changes', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const email = `${randomUUID()}@example.invalid`
    const duplicate = `${randomUUID()}@example.invalid`
    const updatedEmail = `${randomUUID()}@example.invalid`
    const password = randomUUID()
    const newPassword = randomUUID()
    const passwordHash = await hashPassword(password)
    const fixture = await pool.query<{ user_id: string; email: string }>(
      `INSERT INTO users (role_id, first_name, last_name, email, password_hash)
       SELECT role_id, $1, $2, email, $3 FROM roles CROSS JOIN unnest($4::text[]) AS contacts(email)
       WHERE code = 'EMPLOYEE' RETURNING user_id::text, email`, ['First', 'Last', passwordHash, [email, duplicate]],
    )
    const userId = fixture.rows.find(row => row.email === email)?.user_id
    const secondUserId = fixture.rows.find(row => row.email === duplicate)?.user_id
    assert.ok(userId && secondUserId)
    const { shopId } = await createTestShop(pool, userId, 'Asia/Manila', shopSlug)
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, secondUserId])

    const current = await login(email, password)
    const other = await login(email, password)
    const unrelated = await login(duplicate, password)
    const initialProfile = { firstName: 'First', lastName: 'Last', middleName: null, email }
    assert.equal((await request('GET', '/me/profile')).status, 401)
    const profile = await request('GET', '/me/profile', undefined, current)
    assert.equal(profile.status, 200)
    assert.deepEqual(await profile.json(), initialProfile)

    assert.equal((await request('PATCH', '/me/profile', { email: updatedEmail }, current)).status, 400)
    assert.equal((await request('PATCH', '/me/profile', { email: updatedEmail, currentPassword: randomUUID() }, current)).status, 400)
    assert.equal((await request('PATCH', '/me/profile', { email: duplicate.toUpperCase(), currentPassword: password }, current)).status, 409)
    assert.equal((await request('POST', '/me/password', { currentPassword: randomUUID(), newPassword }, current)).status, 400)
    assert.equal((await request('POST', '/me/password', { currentPassword: password, newPassword: 'short' }, current)).status, 400)
    assert.equal((await pool.query('SELECT 1 FROM audit_logs WHERE user_id = $1', [userId])).rowCount, 0)

    const nextProfile = { ...initialProfile, firstName: 'Updated', email: updatedEmail }
    const updated = await request('PATCH', '/me/profile', { ...nextProfile, currentPassword: password }, current)
    assert.equal(updated.status, 200)
    assert.deepEqual(await updated.json(), nextProfile)
    assert.equal((await request('GET', '/me/profile', undefined, other)).status, 200)

    assert.equal((await request('POST', '/me/password', { currentPassword: password, newPassword }, current)).status, 204)
    assert.equal((await request('GET', '/me/profile', undefined, other)).status, 401)
    assert.equal((await request('GET', '/me/profile', undefined, current)).status, 200)
    assert.equal((await request('GET', '/me/profile', undefined, unrelated)).status, 200)
    assert.equal((await request('POST', '/auth/login', { email: updatedEmail, password })).status, 401)
    await login(updatedEmail, newPassword)

    const incorrect = randomUUID()
    for (let attempt = 0; attempt < 4; attempt += 1)
      assert.equal((await request('POST', '/auth/login', { email: duplicate, password: incorrect })).status, 401)
    assert.equal((await request('POST', '/me/password', { currentPassword: incorrect, newPassword }, unrelated)).status, 400)
    const throttled = await request('POST', '/auth/login', { email: duplicate, password })
    assert.equal(throttled.status, 429)
    assert.ok(Number(throttled.headers.get('retry-after')) > 0)

    const audit = await pool.query(
      'SELECT shop_id, action, table_name, record_id, old_values, new_values FROM audit_logs WHERE user_id = $1 ORDER BY audit_id',
      [userId],
    )
    assert.deepEqual(audit.rows, [
      { shop_id: null, action: 'UPDATE_PROFILE', table_name: 'users', record_id: userId, old_values: initialProfile, new_values: nextProfile },
      { shop_id: null, action: 'CHANGE_PASSWORD', table_name: 'users', record_id: userId, old_values: null, new_values: null },
    ])
  })
})
