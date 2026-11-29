import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import {
  createTestAccount, createTestIngredient, createTestShop, readTestRow, readTestRows, receiveTestStock, withIntegrationApp,
} from './integrationTestApp.js'

test('menu enforces same-shop recipes and derives availability from usable stock', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: otherShop } = await createTestShop(pool, owner.userId, 'Asia/Manila')
    await pool.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'EMPLOYEE')", [shopId, employee.userId])
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const ingredient = await createTestIngredient(pool, shopId)
    const otherIngredient = await createTestIngredient(pool, otherShop)
    const shop = `/shops/${shopId}`
    const drinks = `${shop}/drinks`
    const menuPath = `${shop}/menu`
    const drinkBody = { name: randomUUID(), category: randomUUID(), description: randomUUID(), isActive: true }
    assert.equal((await request('GET', drinks, undefined, employeeSession)).status, 403)
    assert.equal((await request('POST', drinks, drinkBody, employeeSession)).status, 403)
    const drink = await readTestRow(await request('POST', drinks, drinkBody, ownerSession), 201)
    assert.equal(drink.name, drinkBody.name)
    assert.equal((await request('POST', drinks, drinkBody, ownerSession)).status, 409)
    const variants = `${drinks}/${drink.drinkId}/variants`
    const size = { name: randomUUID(), sellingPrice: '2.75' }
    assert.equal((await request('POST', variants, { ...size, sellingPrice: '-0.01' }, ownerSession)).status, 400)
    const variant = await readTestRow(await request('POST', variants, size, ownerSession), 201)
    assert.equal(variant.isActive, false)
    const endpoint = `${variants}/${variant.variantId}`
    const activation = { isActive: true }
    assert.equal((await request('PATCH', endpoint, activation, ownerSession)).status, 409)
    assert.equal((await request('PUT', `${endpoint}/recipe`, {
      items: [{ ingredientId: otherIngredient.ingredientId, quantityRequired: '1.250' }],
    }, ownerSession)).status, 404)
    const recipe = await readTestRow(await request('PUT', `${endpoint}/recipe`, {
      items: [{ ingredientId: ingredient.ingredientId, quantityRequired: '1.250' }],
    }, ownerSession), 200)
    assert.ok(Array.isArray(recipe.recipeItems))
    assert.equal(recipe.recipeItems[0]?.ingredientId, ingredient.ingredientId)
    assert.equal(recipe.recipeItems[0]?.quantityRequired, '1.250')

    await readTestRow(await request('PATCH', endpoint, activation, ownerSession), 200)
    assert.equal((await request('PUT', `${endpoint}/recipe`, { items: [] }, ownerSession)).status, 409)
    await receiveTestStock(pool, shopId, owner.userId, ingredient.ingredientId, [{ quantity: '4.000', daysUntilExpiry: -1 }])
    const before = await readTestRow(await request('GET', menuPath, undefined, employeeSession), 200)
    assert.ok(Array.isArray(before.drinks))
    const blocked = before.drinks[0]?.variants[0]
    assert.equal(blocked?.available, false)
    assert.ok(blocked?.unavailableReason.includes(ingredient.name))

    await receiveTestStock(pool, shopId, owner.userId, ingredient.ingredientId, [{ quantity: '1.250', daysUntilExpiry: 3 }])
    const available = await readTestRow(await request('GET', menuPath, undefined, employeeSession), 200)
    assert.ok(Array.isArray(available.drinks))
    assert.deepEqual(available.drinks[0]?.variants, [{
      variantId: variant.variantId, name: size.name, sellingPrice: '2.75', available: true, unavailableReason: null,
    }])
    assert.equal((await request('DELETE', endpoint, undefined, ownerSession)).status, 204)
    const archived = await readTestRows(await request('GET', drinks, undefined, ownerSession))
    assert.ok(Array.isArray(archived[0]?.variants))
    assert.equal(archived[0].variants[0]?.isActive, false)
    assert.equal((await request('DELETE', `${drinks}/${drink.drinkId}`, undefined, ownerSession)).status, 204)
    const after = await readTestRow(await request('GET', menuPath, undefined, employeeSession), 200)
    assert.deepEqual(after.drinks, [])
  })
})
