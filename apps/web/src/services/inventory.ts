import type { Ingredient, IngredientInput, Supplier, SupplierInput, Unit } from '../models/inventory'
import { apiRequest } from './api'

const ingredientPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/ingredients`
const supplierPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/suppliers`

export const listUnits = (signal: AbortSignal) => apiRequest<Unit[]>('/units', { signal })
export const listIngredients = (shopId: string, signal: AbortSignal) => apiRequest<Ingredient[]>(ingredientPath(shopId), { signal })
export const listSuppliers = (shopId: string, signal: AbortSignal) => apiRequest<Supplier[]>(supplierPath(shopId), { signal })

export function saveIngredient(shopId: string, ingredientId: string | undefined, body: IngredientInput, signal: AbortSignal) {
  const path = ingredientId ? `${ingredientPath(shopId)}/${encodeURIComponent(ingredientId)}` : ingredientPath(shopId)
  return apiRequest<Ingredient>(path, { method: ingredientId ? 'PATCH' : 'POST', body, signal })
}

export function archiveIngredient(shopId: string, ingredientId: string, signal: AbortSignal) {
  return apiRequest<void>(`${ingredientPath(shopId)}/${encodeURIComponent(ingredientId)}`, { method: 'DELETE', signal })
}

export function saveSupplier(shopId: string, supplierId: string | undefined, body: SupplierInput, signal: AbortSignal) {
  const path = supplierId ? `${supplierPath(shopId)}/${encodeURIComponent(supplierId)}` : supplierPath(shopId)
  return apiRequest<Supplier>(path, { method: supplierId ? 'PATCH' : 'POST', body, signal })
}

export function archiveSupplier(shopId: string, supplierId: string, signal: AbortSignal) {
  return apiRequest<void>(`${supplierPath(shopId)}/${encodeURIComponent(supplierId)}`, { method: 'DELETE', signal })
}
