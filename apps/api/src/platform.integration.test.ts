import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestShop, readTestRow, withIntegrationApp } from './integrationTestApp.js'

test('single-shop authentication ignores former platform records and disables public shop onboarding', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const formerAdmin = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: historical } = await createTestShop(pool, formerAdmin.userId, 'Asia/Manila')
    await pool.query('INSERT INTO platform_administrators (user_id) VALUES ($1)', [formerAdmin.userId])
    await pool.query("INSERT INTO shop_memberships (shop_id,user_id,role) VALUES ($1,$2,'MANAGER')", [historical, owner.userId])
    const staleToken = randomBytes(32).toString('hex')
    await pool.query("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,NOW() + INTERVAL '1 hour')",
      [createHash('sha256').update(staleToken).digest('hex'), formerAdmin.userId])
    assert.equal((await request('GET', '/me', undefined, staleToken)).status, 401)
    assert.equal((await request('POST', '/auth/login', { email: formerAdmin.email, password: formerAdmin.password })).status, 401)
    const session = await login(owner.email, owner.password)
    const me = await readTestRow(await request('GET', '/me', undefined, session), 200)
    assert.equal('isPlatformAdmin' in me, false)
    assert.ok(Array.isArray(me.memberships) && me.memberships.length === 1)
    assert.equal(me.memberships[0].shopId, shopId)
    for (const path of ['/platform/shops', `/platform/shops/${shopId}`, `/shops/${historical}/members`, '/auth/registration']) {
      assert.equal((await request('GET', path, undefined, session)).status, 404)
    }
    assert.equal((await request('POST', '/auth/register', {})).status, 404)
    assert.equal((await request('POST', '/shops/applications', {}, session)).status, 404)
  })
})
