import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestAccount, createTestShop, withIntegrationApp } from './integrationTestApp.js'

test('single-shop release excludes procurement and advanced finance routes', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const token = await login(owner.email, owner.password)
    for (const path of ['purchase-orders', 'finance-records']) {
      assert.equal((await request('GET', '/shops/' + shopId + '/' + path, undefined, token)).status, 404)
    }
  })
})
