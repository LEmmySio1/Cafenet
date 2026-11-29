import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { requireRouteShop, type ShopPermission } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { getPosMenu, listDrinks, type DrinkFields, type RecipeItem, type VariantFields } from '../models/menu.js'
import { createDrink, createVariant, editDrink, editRecipe, editVariant } from '../services/menu.js'
import { readFields } from './accountInput.js'
import { readDecimal, readText } from './validation.js'

type Params = Readonly<Record<string, string>>
async function shopActor(principal: Principal | null, params: Params, permission: ShopPermission = 'menu.manage') {
  if (!principal) throw new HttpError(401, 'Authentication required')
  return { userId: principal.userId, shopId: await requireRouteShop(principal.userId, params, permission) }
}

function pathId(params: Params, field: 'drinkId' | 'variantId'): string {
  const value = params[field] ?? ''
  if (!isDatabaseId(value)) throw new HttpError(404, field === 'drinkId' ? 'Drink not found.' : 'Size not found.')
  return value
}

function isActive(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new HttpError(400, 'Active must be true or false.')
  return value
}

function readDrink(body: unknown): Partial<DrinkFields> {
  const fields = readFields(body, ['name', 'description', 'category', 'isActive', 'imagePath'])
  if (!Object.keys(fields).length) throw new HttpError(400, 'Enter a drink field.')
  const result: Partial<DrinkFields> = {}
  if ('name' in fields) result.name = readText(fields.name, 'Drink name', 150)
  if ('description' in fields) result.description = readText(fields.description, 'Description', 2000, true)
  if ('category' in fields) result.category = readText(fields.category, 'Category', 100)
  if ('imagePath' in fields) {
    const path = readText(fields.imagePath, 'Image path', 150, true)
    if (path !== null && !/^\/drink-images\/[a-z0-9][a-z0-9_-]{0,119}\.(jpg|jpeg|png|webp|avif)$/.test(path)) {
      throw new HttpError(400, 'Use a local /drink-images/ filename (jpg, jpeg, png, webp or avif).')
    }
    result.imagePath = path
  }
  if ('isActive' in fields) result.isActive = isActive(fields.isActive)
  return result
}

function readVariant(body: unknown): Partial<VariantFields> {
  const fields = readFields(body, ['name', 'sellingPrice', 'isActive'])
  if (!Object.keys(fields).length) throw new HttpError(400, 'Enter a size field.')
  const result: Partial<VariantFields> = {}
  if ('name' in fields) result.name = readText(fields.name, 'Size name', 100)
  if ('sellingPrice' in fields) result.sellingPrice = readDecimal(fields.sellingPrice, 'Selling price', 10, 2)
  if ('isActive' in fields) result.isActive = isActive(fields.isActive)
  return result
}

function readRecipe(body: unknown): RecipeItem[] {
  const { items } = readFields(body, ['items'])
  if (!Array.isArray(items) || items.length > 100) throw new HttpError(400, 'A recipe must contain at most 100 ingredients.')
  const ids = new Set<string>()
  return items.map(item => {
    const { ingredientId, quantityRequired } = readFields(item, ['ingredientId', 'quantityRequired'])
    if (typeof ingredientId !== 'string' || !isDatabaseId(ingredientId)) throw new HttpError(400, 'Choose a recipe ingredient.')
    if (ids.has(ingredientId)) throw new HttpError(400, 'A recipe can include each ingredient only once.')
    ids.add(ingredientId)
    const quantity = readDecimal(quantityRequired, 'Recipe quantity', 11, 3)
    if (!/[1-9]/.test(quantity)) throw new HttpError(400, 'Recipe quantity must be greater than zero.')
    return { ingredientId, quantityRequired: quantity }
  })
}

export async function getDrinks(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const { shopId } = await shopActor(principal, params)
  sendJson(response, 200, await listDrinks(shopId))
}
export async function getMenu(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const { shopId } = await shopActor(principal, params, 'pos.use')
  const menu = await getPosMenu(shopId)
  if (!menu) throw new HttpError(404, 'Not found')
  sendJson(response, 200, menu)
}

export async function postDrink(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  const { name, description = null, category, imagePath = null, isActive: active = true } = readDrink(await readJson(request))
  if (!name || !category) throw new HttpError(400, 'Drink name and category are required.')
  sendJson(response, 201, await createDrink(actor, { name, description, category, imagePath, isActive: active }))
}

export async function patchDrink(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  sendJson(response, 200, await editDrink(actor, pathId(params, 'drinkId'), readDrink(await readJson(request))))
}

export async function deleteDrink(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  await editDrink(actor, pathId(params, 'drinkId'), null)
  response.writeHead(204).end()
}

export async function postVariant(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  const { name, sellingPrice, isActive: active = false } = readVariant(await readJson(request))
  if (!name || sellingPrice === undefined) throw new HttpError(400, 'Size name and selling price are required.')
  sendJson(response, 201, await createVariant(actor, pathId(params, 'drinkId'), { name, sellingPrice, isActive: active }))
}

export async function patchVariant(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  sendJson(response, 200, await editVariant(actor, pathId(params, 'drinkId'), pathId(params, 'variantId'), readVariant(await readJson(request))))
}

export async function deleteVariant(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  await editVariant(actor, pathId(params, 'drinkId'), pathId(params, 'variantId'), null)
  response.writeHead(204).end()
}

export async function putRecipe(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await shopActor(principal, params)
  sendJson(response, 200, await editRecipe(actor, pathId(params, 'drinkId'), pathId(params, 'variantId'), readRecipe(await readJson(request))))
}
