export const movementTypes = { RESTOCK: 'Restock', ORDER_USAGE: 'Order use', SPILLAGE: 'Spillage', SPOILAGE: 'Spoilage', EXPIRY: 'Expiry', ADJUSTMENT: 'Adjustment' } as const
export type MovementType = keyof typeof movementTypes
export type WasteType = 'SPILLAGE' | 'SPOILAGE'
export type WasteInput = { operationId: string; ingredientId: string; quantity: string; type: WasteType; reason: string }
export type AdjustmentInput = { operationId: string; batchId: string; quantityChange: string; reason: string }
export type MovementFilters = { ingredientId?: string; type?: MovementType; from?: string; to?: string; page?: number; pageSize?: number }
export type StockMovement = {
  movementId: string; ingredientName: string; batchCode: string; unitSymbol: string; type: MovementType
  quantityChange: string; reason: string | null; recordedByName: string | null; createdAt: string
}
export type MovementList = { rows: StockMovement[]; page: number; pageSize: number; total: number; timezone: string }
