import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { canPerform, requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { movementTypes, readIngredientLog } from '../models/movements.js'
import { adjustStock, recordWaste } from '../services/movements.js'
import { readFields } from './accountInput.js'
import { readDate, readDecimal, readOperationId, readPage, readText } from './validation.js'

type Params = Readonly<Record<string, string>>

function positiveQuantity(value: unknown): string {
  const quantity = readDecimal(value, 'Quantity', 11, 3)
  if (!/[1-9]/.test(quantity)) throw new HttpError(400, 'Quantity must be greater than zero.')
  return quantity
}

export async function postWaste(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'inventory.recordWaste')
  const { ingredientId, quantity, type, reason, operationId } = readFields(await readJson(request), ['ingredientId', 'quantity', 'type', 'reason', 'operationId'])
  if (typeof ingredientId !== 'string' || !isDatabaseId(ingredientId)) throw new HttpError(400, 'Choose an ingredient.')
  if (type !== 'SPILLAGE' && type !== 'SPOILAGE') throw new HttpError(400, 'Choose spillage or spoilage.')
  await recordWaste({ shopId, userId: principal.userId }, ingredientId, positiveQuantity(quantity), type, readText(reason, 'Reason', 2000), readOperationId(operationId, 'waste identifier'))
  response.writeHead(204).end()
}

export async function postAdjustment(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'inventory.adjust')
  const { batchId, quantityChange, reason, operationId } = readFields(await readJson(request), ['batchId', 'quantityChange', 'reason', 'operationId'])
  if (typeof batchId !== 'string' || !isDatabaseId(batchId)) throw new HttpError(400, 'Choose a batch.')
  const text = typeof quantityChange === 'number' ? String(quantityChange) : typeof quantityChange === 'string' ? quantityChange.trim() : ''
  const negative = text.startsWith('-')
  const quantity = positiveQuantity(negative ? text.slice(1) : text)
  await adjustStock({ shopId, userId: principal.userId }, batchId, negative ? '-' + quantity : quantity, readText(reason, 'Reason', 2000), readOperationId(operationId, 'adjustment identifier'))
  response.writeHead(204).end()
}

export async function getIngredientLog(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(principal.userId, shopId, 'inventory.view')
  const query = new URL(request.url ?? '/', 'http://localhost').searchParams
  const ingredientId = query.get('ingredientId')
  if (ingredientId !== null && !isDatabaseId(ingredientId)) throw new HttpError(400, 'Choose an ingredient.')
  const typeFilter = query.get('type')
  const type = movementTypes.find(value => value === typeFilter) ?? null
  if (typeFilter !== null && type === null) throw new HttpError(400, 'Choose a movement type.')
  const from = query.has('from') ? readDate(query.get('from'), 'Start date') : null
  const to = query.has('to') ? readDate(query.get('to'), 'End date') : null
  if (from && to && from > to) throw new HttpError(400, 'End date must be on or after the start date.')
  const page = readPage(query.get('page'), 1, 1_000_000)
  const pageSize = readPage(query.get('pageSize'), 25, 100)
  sendJson(response, 200, await readIngredientLog(shopId, canPerform(role, 'inventory.manage'),
    { ingredientId, type, from, to, page, pageSize }))
}
