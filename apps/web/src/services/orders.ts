import type { OrderDeduction, OrderFilters, OrderInput, OrderList, OrderReturn, PlacedOrder, Receipt } from '../models/orders'
import { apiRequest } from './api'

const orderPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/orders`
const orderDetailPath = (shopId: string, orderId: string) => `${orderPath(shopId)}/${encodeURIComponent(orderId)}`

export function listOrders(shopId: string, filters: OrderFilters, signal: AbortSignal) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value !== undefined) params.set(key, String(value))
  return apiRequest<OrderList>(`${orderPath(shopId)}?${params}`, { signal })
}

export function updateOrderStatus(shopId: string, orderId: string, status: 'PREPARING' | 'SERVED', signal: AbortSignal) {
  return apiRequest<void>(`${orderDetailPath(shopId, orderId)}/status`, { method: 'PATCH', body: { status }, signal })
}

export function getOrderDeductions(shopId: string, orderId: string, signal: AbortSignal) {
  return apiRequest<{ deductions: OrderDeduction[] }>(`${orderDetailPath(shopId, orderId)}/cancellation`, { signal })
}

export function cancelOrder(shopId: string, orderId: string, reason: string, returns: OrderReturn[] | undefined, signal: AbortSignal) {
  return apiRequest<void>(`${orderDetailPath(shopId, orderId)}/cancel`, { method: 'POST', body: { reason, returns }, signal })
}

export function placeOrder(shopId: string, body: OrderInput, signal: AbortSignal) {
  return apiRequest<PlacedOrder>(orderPath(shopId), { method: 'POST', body, signal })
}
export function recoverCheckout(shopId: string, checkoutKey: string, signal: AbortSignal) {
  return apiRequest<PlacedOrder>(`${orderPath(shopId)}/checkouts/${encodeURIComponent(checkoutKey)}`, { signal })
}

export function getReceipt(shopId: string, orderId: string, signal: AbortSignal) {
  return apiRequest<Receipt>(`${orderDetailPath(shopId, orderId)}/receipt`, { signal })
}

export function confirmRefund(shopId: string, orderId: string, reference: string, signal: AbortSignal) {
  return apiRequest<void>(`${orderDetailPath(shopId, orderId)}/refund`, { method: 'POST', body: { reference }, signal })
}
