import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestIngredient, createTestShop, readTestRow, withIntegrationApp } from './integrationTestApp.js'

test('menu images are optional, same-origin and protected by menu permissions', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, employee.userId])
    const token = await login(owner.email, owner.password)
    const employeeToken = await login(employee.email, employee.password)
    const endpoint = `/shops/${shopId}/drinks`
    const body = { name: randomUUID(), category: 'Coffee', imagePath: '/drink-images/latte.jpg' }
    for (const imagePath of ['https://example.invalid/image.jpg', '/drink-images/../secret.jpg', '/drink-images/drink.svg', '//example.invalid/x.jpg']) {
      assert.equal((await request('POST', endpoint, { ...body, imagePath }, token)).status, 400)
    }
    assert.equal((await request('POST', endpoint, body, employeeToken)).status, 403)
    const drink = await readTestRow(await request('POST', endpoint, body, token), 201)
    assert.equal(drink.imagePath, body.imagePath)
    const ingredient = await createTestIngredient(pool, shopId)
    const size = await readTestRow(await request('POST', `${endpoint}/${drink.drinkId}/variants`, { name: '12 oz', sellingPrice: '120.00' }, token), 201)
    await request('PUT', `${endpoint}/${drink.drinkId}/variants/${size.variantId}/recipe`, { items: [{ ingredientId: ingredient.ingredientId, quantityRequired: '1.000' }] }, token)
    await request('PATCH', `${endpoint}/${drink.drinkId}/variants/${size.variantId}`, { isActive: true }, token)
    const menu = await readTestRow(await request('GET', `/shops/${shopId}/menu`, undefined, employeeToken), 200)
    assert.ok(Array.isArray(menu.drinks))
    assert.equal(menu.drinks[0]?.imagePath, body.imagePath)
    const updated = await readTestRow(await request('PATCH', `${endpoint}/${drink.drinkId}`, { description: 'Updated' }, token), 200)
    assert.equal(updated.imagePath, body.imagePath)
    const cleared = await readTestRow(await request('PATCH', `${endpoint}/${drink.drinkId}`, { imagePath: null }, token), 200)
    assert.equal(cleared.imagePath, null)
  })
})
