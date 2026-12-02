import type { CreateRestockRequest, ReceiveRestock, Restock, RestockBatch, RestockRequest, RestockRequestDecision } from '../models/restocks'
import { apiRequest } from './api'

const restocksPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/restocks`
const requestsPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/restock-requests`

export const listRestocks = (shopId: string, signal: AbortSignal, page: number) => apiRequest<Restock[]>(`${restocksPath(shopId)}?page=${page}`, { signal })
export const listMyRestockRequests = (shopId: string, signal: AbortSignal) => apiRequest<RestockRequest[]>(requestsPath(shopId) + "?mine=true", { signal })
export const listRestockRequests = (shopId: string, signal: AbortSignal) => apiRequest<RestockRequest[]>(requestsPath(shopId), { signal })

export function receiveRestock(shopId: string, body: ReceiveRestock, signal: AbortSignal) {
  return apiRequest<Restock>(restocksPath(shopId), { method: 'POST', body, signal })
}

export function listBatches(shopId: string, ingredientId: string, signal: AbortSignal) {
  return apiRequest<RestockBatch[]>(`/shops/${encodeURIComponent(shopId)}/ingredients/${encodeURIComponent(ingredientId)}/batches`, { signal })
}

export function createRestockRequest(shopId: string, body: CreateRestockRequest, signal: AbortSignal) {
  return apiRequest<RestockRequest>(requestsPath(shopId), { method: 'POST', body, signal })
}

export function reviewRestockRequest(shopId: string, requestId: string, status: RestockRequestDecision, reviewNotes: string, signal: AbortSignal) {
  return apiRequest<RestockRequest>(`${requestsPath(shopId)}/${encodeURIComponent(requestId)}`, { method: 'PATCH', body: { status, reviewNotes: reviewNotes || undefined }, signal })
}
