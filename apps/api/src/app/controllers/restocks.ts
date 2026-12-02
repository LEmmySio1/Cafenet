import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { canPerform, requireRouteShop, requireShopPermission, type ShopPermission } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { listIngredients } from '../models/inventory.js'
import { readIngredientBatches, readRestockRequests, readRestocks, type RequestInput, type RestockInput } from '../models/restocks.js'
import { createRestockRequest, receiveRestock, reviewRestockRequest } from '../services/restocks.js'
import { readFields } from './accountInput.js'
import { readDate, readDecimal, readOperationId, readPage, readText } from './validation.js'

type Params = Readonly<Record<string, string>>

function requireUser(principal: Principal | null): string {
  if (!principal) throw new HttpError(401, 'Authentication required')
  return principal.userId
}

async function access(principal: Principal | null, params: Params, capability: ShopPermission) {
  const userId = requireUser(principal)
  return { userId, shopId: await requireRouteShop(userId, params, capability) }
}

function optionalText(value: unknown, label: string, limit: number): string | null {
  return value === undefined ? null : readText(value, label, limit, true)
}

function readIngredientId(value: unknown): string {
  if (typeof value !== 'string' || !isDatabaseId(value)) throw new HttpError(400, 'Choose an ingredient.')
  return value
}

function positiveQuantity(value: unknown): string {
  const quantity = readDecimal(value, 'Quantity', 11, 3)
  if (!/[1-9]/.test(quantity)) throw new HttpError(400, 'Quantity must be greater than zero.')
  return quantity
}

function readItems(value: unknown): unknown[] {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new HttpError(400, 'Add between 1 and 100 items.')
  return value
}

function readReceivedAt(value: unknown): Date {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new HttpError(400, 'Enter a received date and time.')
  }
  readDate(value.slice(0, 10), 'Received date')
  const result = new Date(value)
  if (!Number.isFinite(result.getTime())) throw new HttpError(400, 'Enter a received date and time.')
  return result
}

function readRestock(body: unknown): RestockInput & { operationId: string } {
  const fields = readFields(body, ['supplierId', 'receivedAt', 'referenceNumber', 'notes', 'items', 'operationId'])
  const supplierId = fields.supplierId ?? null
  if (supplierId !== null && (typeof supplierId !== 'string' || !isDatabaseId(supplierId))) throw new HttpError(400, 'Choose a supplier.')
  const items = readItems(fields.items).map(value => {
    const item = readFields(value, ['ingredientId', 'quantityReceived', 'unitCost', 'expiryDate', 'batchCode'])
    return {
      ingredientId: readIngredientId(item.ingredientId),
      quantityReceived: positiveQuantity(item.quantityReceived),
      unitCost: readDecimal(item.unitCost, 'Unit cost', 10, 4),
      expiryDate: readDate(item.expiryDate, 'Expiry date'),
      batchCode: optionalText(item.batchCode, 'Batch code', 100),
    }
  })
  return {
    operationId: readOperationId(fields.operationId, 'delivery identifier'),
    supplierId, items, receivedAt: readReceivedAt(fields.receivedAt),
    referenceNumber: optionalText(fields.referenceNumber, 'Reference number', 100),
    notes: optionalText(fields.notes, 'Notes', 2000),
  }
}

function readRequest(body: unknown): RequestInput {
  const fields = readFields(body, ['notes', 'items'])
  const seen = new Set<string>()
  const items = readItems(fields.items).map(value => {
    const item = readFields(value, ['ingredientId', 'quantityRequested'])
    const ingredientId = readIngredientId(item.ingredientId)
    if (seen.has(ingredientId)) throw new HttpError(400, 'Request each ingredient once.')
    seen.add(ingredientId)
    return { ingredientId, quantityRequested: positiveQuantity(item.quantityRequested) }
  })
  return { notes: optionalText(fields.notes, 'Notes', 2000), items }
}

export async function getRestocks(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const { shopId } = await access(principal, params, 'inventory.receive')
  const page = readPage(new URL(request.url ?? '/', 'http://localhost').searchParams.get('page'), 1, 1_000_000)
  sendJson(response, 200, await readRestocks(shopId, null, undefined, page))
}

export async function postRestock(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await access(principal, params, 'inventory.receive')
  sendJson(response, 201, await receiveRestock(actor, readRestock(await readJson(request))))
}

export async function getIngredientBatches(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(requireUser(principal), shopId, 'inventory.view')
  const ingredientId = params.ingredientId ?? ''
  const canManage = canPerform(role, 'inventory.manage')
  if (!isDatabaseId(ingredientId) || !(await listIngredients(shopId, canManage, ingredientId)).length) {
    throw new HttpError(404, 'Ingredient not found.')
  }
  sendJson(response, 200, await readIngredientBatches(shopId, ingredientId, canManage))
}

export async function getRestockRequests(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const userId = requireUser(principal)
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(userId, shopId, 'restockRequests.create')
  sendJson(response, 200, await readRestockRequests(shopId, canPerform(role, 'restockRequests.review') && new URL(request.url ?? '/', 'http://localhost').searchParams.get('mine') !== 'true' ? null : userId))
}

export async function postRestockRequest(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await access(principal, params, 'restockRequests.create')
  sendJson(response, 201, await createRestockRequest(actor, readRequest(await readJson(request))))
}

export async function patchRestockRequest(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const actor = await access(principal, params, 'restockRequests.review')
  const requestId = params.requestId ?? ''
  if (!isDatabaseId(requestId)) throw new HttpError(404, 'Restock request not found.')
  const { status, reviewNotes } = readFields(await readJson(request), ['status', 'reviewNotes'])
  if (status !== 'APPROVED' && status !== 'REJECTED') throw new HttpError(400, 'Choose approve or reject.')
  sendJson(response, 200, await reviewRestockRequest(actor, requestId, status, optionalText(reviewNotes, 'Review notes', 2000)))
}
