export type Unit = { unitId: string; name: string; symbol: string }
export type StockStatus = 'AVAILABLE' | 'LOW' | 'EXPIRING' | 'OUT_OF_STOCK' | 'EXPIRED'
export type IngredientInput = { name: string; unitId: string; minimumStock: string; targetStock: string }
export type Ingredient = IngredientInput & {
  ingredientId: string
  unitSymbol: string
  isActive: boolean
  expiredQuantity: string
  availableQuantity: string
  nearestExpiryDate: string | null
  status: StockStatus
  unitCost?: string | null
}
export type SupplierInput = { name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null }
export type Supplier = SupplierInput & { supplierId: string; isActive: boolean }
