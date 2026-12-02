import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { canPerform, requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { decimalUnits } from '../../database/decimals.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { findCheckout, getOrderDeductions, getReceipt, listOrders, paymentMethods, readCancellationStatus, type OrderFilters, type OrderInput, type PaymentMethod } from '../models/orders.js'
import { confirmRefund, cancelOrder, changeOrderStatus, placeOrder } from '../services/orders.js'
import { readFields } from './accountInput.js'
import { readDate, readDecimal, readOperationId, readPage, readText } from './validation.js'

type Params = Readonly<Record<string, string>>

function readOrder(value: unknown): OrderInput {
  // Existing client display prices cannot override catalog prices.
  const body = readFields(value, ['checkoutKey', 'lines', 'discountAmount', 'discountReason', 'payment', 'subtotal', 'taxAmount', 'total', 'totalAmount'])
  if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > 100) {
    throw new HttpError(400, 'Add between 1 and 100 order lines.')
  }
  const lines = body.lines.map(value => {
    const { variantId, quantity, notes } = readFields(value, ['variantId', 'quantity', 'notes', 'price', 'unitPrice', 'sellingPrice', 'lineTotal'])
    if (typeof variantId !== 'string' || !isDatabaseId(variantId)) throw new HttpError(400, 'Choose a drink size.')
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 2_147_483_647) {
      throw new HttpError(400, 'Order quantity must be a positive whole number.')
    }
    return { variantId, quantity, notes: notes === undefined ? null : readText(notes, 'Notes', 1000, true) }
  })
  const discountAmount = body.discountAmount === undefined ? '0' : readDecimal(body.discountAmount, 'Discount', 10, 2)
  const payment = readFields(body.payment, ['method', 'amountTendered', 'referenceNumber'])
  const method = paymentMethods.find(candidate => candidate === payment.method)
  if (!method) throw new HttpError(400, 'Choose a payment method.')
  const referenceNumber = readReference(method, payment.referenceNumber)
  const amountTendered = readDecimal(payment.amountTendered, 'Amount tendered', 10, 2)
  const checkoutKey = readOperationId(body.checkoutKey, 'checkout identifier')
  const discountReason = readText(body.discountReason ?? null, 'Discount reason', 500, true)
  return { checkoutKey, lines, discountAmount, payment: { method, amountTendered, referenceNumber }, ...(discountReason ? { discountReason } : {}) }
}

function readReference(method: PaymentMethod, value: unknown): string | null {
  if (method !== 'CASH') return readText(value, 'Payment reference', 100)
  return value === undefined ? null : readText(value, 'Payment reference', 100, true)
}

export async function postOrder(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'pos.use')
  sendJson(response, 201, await placeOrder({ shopId, userId: principal.userId }, readOrder(await readJson(request))))
}

export async function getCheckout(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'pos.use')
  const checkoutKey = readOperationId(params.checkoutKey, 'checkout identifier')
  const checkout = await findCheckout(shopId, principal.userId, checkoutKey)
  if (!checkout) throw new HttpError(404, 'No saved checkout found yet. Check Orders before taking another payment.')
  sendJson(response, 200, { orderId: checkout.orderId, orderNumber: checkout.orderNumber, warnings: [] })
}

export async function getOrderReceipt(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(principal.userId, shopId, 'orders.view')
  const orderId = params.orderId ?? ''
  if (!isDatabaseId(orderId)) throw new HttpError(404, 'Order not found.')
  const receipt = await getReceipt(shopId, orderId, principal.userId, canPerform(role, 'orders.cancel'))
  if (!receipt) throw new HttpError(404, 'Order not found.')
  sendJson(response, 200, receipt)
}

function orderPathId(params: Params): string {
  const id = params.orderId ?? ''
  if (!isDatabaseId(id)) throw new HttpError(404, 'Order not found.')
  return id
}

function readOrdersFilter(request: IncomingMessage): OrderFilters {
  const query = new URL(request.url ?? '/', 'http://localhost').searchParams
  const status = query.get('status')
  if (status !== null && status !== 'PLACED' && status !== 'PREPARING' && status !== 'SERVED' && status !== 'CANCELLED') {
    throw new HttpError(400, 'Choose a valid order status.')
  }
  const date = query.get('date')
  if (date !== null && date !== 'today' && date !== 'yesterday' && date !== 'week' && date !== 'custom') {
    throw new HttpError(400, 'Choose a valid date filter.')
  }
  const from = date === 'custom' ? readDate(query.get('from'), 'Start date') : null
  const to = date === 'custom' ? readDate(query.get('to'), 'End date') : null
  if (from && to && from > to) throw new HttpError(400, 'End date must be on or after the start date.')
  const page = readPage(query.get('page'), 1, 1_000_000)
  const pageSize = readPage(query.get('pageSize'), 25, 100)
  const search = readText(query.get('search'), 'Search', 150, true) ?? ''
  return { status, date, from, to, search, page, pageSize }
}

export async function getOrders(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(principal.userId, shopId, 'orders.view')
  sendJson(response, 200, await listOrders(shopId, principal.userId, canPerform(role, 'orders.cancel'), readOrdersFilter(request)))
}

export async function patchOrderStatus(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'orders.prepare')
  const { status } = readFields(await readJson(request), ['status'])
  if (status !== 'PREPARING' && status !== 'SERVED') throw new HttpError(400, 'Choose preparing or served.')
  await changeOrderStatus({ shopId, userId: principal.userId }, orderPathId(params), status)
  response.writeHead(204).end()
}

export async function getCancellation(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'orders.cancel')
  const id = orderPathId(params)
  const state = await readCancellationStatus(shopId, id)
  if (!state) throw new HttpError(404, 'Order not found.')
  if (state.status !== 'PLACED' && state.status !== 'PREPARING') throw new HttpError(409, 'This order can no longer be cancelled.')
  const deductions = await getOrderDeductions(shopId, id)
  sendJson(response, 200, { deductions: deductions.map(({ quantityReceived, quantityRemaining, ingredientId: _ingredientId, ...item }) => ({
    ...item, canReturn: item.expiryDate >= state.today && decimalUnits(quantityRemaining, 3) < decimalUnits(quantityReceived, 3),
  })) })
}

export async function postRefund(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params) {
  if (!principal) throw new HttpError(401,'Authentication required')
  const shopId = await requireRouteShop(principal.userId,params,'refunds.approve')
  const body = readFields(await readJson(request),['reference'])
  await confirmRefund({shopId,userId:principal.userId},orderPathId(params),readText(body.reference,'Refund reference',100,true))
  response.writeHead(204).end()
}

export async function postOrderCancellation(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'orders.cancel')
  const id = orderPathId(params)
  const body = readFields(await readJson(request), ['reason', 'returns'])
  const reason = readText(body.reason, 'Cancellation reason', 2000)
  const returns = new Map<string, string>()
  if (body.returns !== undefined) {
    if (!Array.isArray(body.returns) || body.returns.length > 1000) throw new HttpError(400, 'Enter valid stock returns.')
    for (const value of body.returns) {
      const { movementId, quantity } = readFields(value, ['movementId', 'quantity'])
      if (typeof movementId !== 'string' || !isDatabaseId(movementId) || returns.has(movementId)) {
        throw new HttpError(400, 'Choose each original stock deduction only once.')
      }
      returns.set(movementId, readDecimal(quantity, 'Return quantity', 11, 3))
    }
  }
  await cancelOrder({ shopId, userId: principal.userId }, id, reason, returns)
  response.writeHead(204).end()
}
