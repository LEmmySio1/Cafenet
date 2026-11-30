import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { canPerform, requireRouteShop, requireShopPermission, type ShopPermission } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { listIngredients, listSuppliers, listUnits, type IngredientInput, type SupplierInput } from '../models/inventory.js'
import { createIngredient, createSupplier, editIngredient, editSupplier } from '../services/inventory.js'
import { readEmail, readFields } from './accountInput.js'
import { readDecimal, readText } from './validation.js'

type Params = Readonly<Record<string, string>>

async function shopScope(principal: Principal | null, params: Params, permission: ShopPermission) {
  if (!principal) throw new HttpError(401, 'Authentication required')
  return { userId: principal.userId, shopId: await requireRouteShop(principal.userId, params, permission) }
}

function readIngredient(body: unknown): Partial<IngredientInput> {
  const fields = readFields(body, ['name', 'unitId', 'minimumStock', 'targetStock'])
  if (Object.keys(fields).length === 0) throw new HttpError(400, 'Enter an ingredient field.')
  const result: Partial<IngredientInput> = {}
  if ('name' in fields) result.name = readText(fields.name, 'Ingredient name', 150)
  if ('unitId' in fields) {
    if (typeof fields.unitId !== 'string' || !isDatabaseId(fields.unitId)) throw new HttpError(400, 'Choose an existing unit.')
    result.unitId = fields.unitId
  }
  if ('minimumStock' in fields) result.minimumStock = readDecimal(fields.minimumStock, 'Minimum stock', 11, 3)
  if ('targetStock' in fields) result.targetStock = readDecimal(fields.targetStock, 'Target stock', 11, 3)
  return result
}

function readSupplier(body: unknown): Partial<SupplierInput> {
  const fields = readFields(body, ['name', 'contactPerson', 'phone', 'email', 'address'])
  if (Object.keys(fields).length === 0) throw new HttpError(400, 'Enter a supplier field.')
  const result: Partial<SupplierInput> = {}
  if ('name' in fields) result.name = readText(fields.name, 'Supplier name', 150)
  if ('contactPerson' in fields) result.contactPerson = readText(fields.contactPerson, 'Contact person', 150, true)
  if ('phone' in fields) result.phone = readText(fields.phone, 'Phone', 30, true)
  if ('email' in fields) {
    const email = readText(fields.email, 'Email', 255, true)
    result.email = email ? readEmail(email) : null
  }
  if ('address' in fields) result.address = readText(fields.address, 'Address', 2000, true)
  return result
}

export async function getUnits(_request: IncomingMessage, response: ServerResponse): Promise<void> {
  sendJson(response, 200, await listUnits())
}

export async function getIngredients(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(principal.userId, shopId, 'inventory.view')
  sendJson(response, 200, await listIngredients(shopId, canPerform(role, 'inventory.manage')))
}

export async function postIngredient(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const scope = await shopScope(principal, params, 'inventory.manage')
  const { name, unitId, minimumStock, targetStock } = readIngredient(await readJson(request))
  if (name === undefined || unitId === undefined || minimumStock === undefined || targetStock === undefined) {
    throw new HttpError(400, 'Name, unit, minimum stock and target stock are required.')
  }
  sendJson(response, 201, await createIngredient(scope, { name, unitId, minimumStock, targetStock }))
}

export async function patchIngredient(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const scope = await shopScope(principal, params, 'inventory.manage')
  const ingredientId = params.ingredientId ?? ''
  if (!isDatabaseId(ingredientId)) throw new HttpError(404, 'Ingredient not found.')
  sendJson(response, 200, await editIngredient(scope, ingredientId, readIngredient(await readJson(request))))
}

export async function deleteIngredient(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const scope = await shopScope(principal, params, 'inventory.manage')
  const ingredientId = params.ingredientId ?? ''
  if (!isDatabaseId(ingredientId)) throw new HttpError(404, 'Ingredient not found.')
  await editIngredient(scope, ingredientId, null)
  response.writeHead(204).end()
}

export async function getSuppliers(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const { shopId } = await shopScope(principal, params, 'suppliers.manage')
  sendJson(response, 200, await listSuppliers(shopId))
}

export async function postSupplier(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const scope = await shopScope(principal, params, 'suppliers.manage')
  const { name, contactPerson = null, phone = null, email = null, address = null } = readSupplier(await readJson(request))
  if (name === undefined) throw new HttpError(400, 'Supplier name is required.')
  sendJson(response, 201, await createSupplier(scope, { name, contactPerson, phone, email, address }))
}

export async function patchSupplier(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const scope = await shopScope(principal, params, 'suppliers.manage')
  const supplierId = params.supplierId ?? ''
  if (!isDatabaseId(supplierId)) throw new HttpError(404, 'Supplier not found.')
  sendJson(response, 200, await editSupplier(scope, supplierId, readSupplier(await readJson(request))))
}

export async function deleteSupplier(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const scope = await shopScope(principal, params, 'suppliers.manage')
  const supplierId = params.supplierId ?? ''
  if (!isDatabaseId(supplierId)) throw new HttpError(404, 'Supplier not found.')
  await editSupplier(scope, supplierId, null)
  response.writeHead(204).end()
}
