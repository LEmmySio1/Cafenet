import type { Drink, DrinkInput, DrinkVariant, RecipeItem, ShopMenu, VariantInput } from '../models/menu'
import { apiRequest } from './api'

const drinksPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/drinks`
const drinkPath = (shopId: string, drinkId: string) => `${drinksPath(shopId)}/${encodeURIComponent(drinkId)}`
const variantsPath = (shopId: string, drinkId: string) => `${drinkPath(shopId, drinkId)}/variants`
const variantPath = (shopId: string, drinkId: string, variantId: string) => `${variantsPath(shopId, drinkId)}/${encodeURIComponent(variantId)}`

export const listDrinks = (shopId: string, signal: AbortSignal) => apiRequest<Drink[]>(drinksPath(shopId), { signal })
export const getMenu = (shopId: string, signal: AbortSignal) => apiRequest<ShopMenu>(`/shops/${encodeURIComponent(shopId)}/menu`, { signal })

export function saveDrink(shopId: string, drinkId: string | undefined, body: DrinkInput, signal: AbortSignal) {
  return apiRequest<Drink>(drinkId ? drinkPath(shopId, drinkId) : drinksPath(shopId), { method: drinkId ? 'PATCH' : 'POST', body, signal })
}

export function archiveDrink(shopId: string, drinkId: string, signal: AbortSignal) {
  return apiRequest<void>(drinkPath(shopId, drinkId), { method: 'DELETE', signal })
}

export function addVariant(shopId: string, drinkId: string, body: VariantInput, signal: AbortSignal) {
  return apiRequest<DrinkVariant>(variantsPath(shopId, drinkId), { method: 'POST', body, signal })
}

export function editVariant(shopId: string, drinkId: string, variantId: string, body: Partial<VariantInput>, signal: AbortSignal) {
  return apiRequest<DrinkVariant>(variantPath(shopId, drinkId, variantId), { method: 'PATCH', body, signal })
}

export function archiveVariant(shopId: string, drinkId: string, variantId: string, signal: AbortSignal) {
  return apiRequest<void>(variantPath(shopId, drinkId, variantId), { method: 'DELETE', signal })
}

export function saveRecipe(shopId: string, drinkId: string, variantId: string, items: RecipeItem[], signal: AbortSignal) {
  return apiRequest<DrinkVariant>(`${variantPath(shopId, drinkId, variantId)}/recipe`, { method: 'PUT', body: { items }, signal })
}
