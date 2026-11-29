import type { AdjustmentInput, MovementFilters, MovementList, WasteInput } from '../models/movements'
import { apiRequest } from './api'

const shopPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}`

export function listMovements(shopId: string, filters: MovementFilters, signal: AbortSignal) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value !== undefined) params.set(key, String(value))
  return apiRequest<MovementList>(`${shopPath(shopId)}/ingredient-log?${params}`, { signal })
}

export const recordWaste = (shopId: string, body: WasteInput, signal: AbortSignal) =>
  apiRequest<void>(`${shopPath(shopId)}/waste`, { method: 'POST', body, signal })

export const recordAdjustment = (shopId: string, body: AdjustmentInput, signal: AbortSignal) =>
  apiRequest<void>(`${shopPath(shopId)}/adjustments`, { method: 'POST', body, signal })
