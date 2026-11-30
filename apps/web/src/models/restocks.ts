export type ReceiveItem = { ingredientId: string; quantityReceived: string; unitCost: string; expiryDate: string; batchCode?: string }
export type ReceiveRestock = { operationId: string; supplierId?: string; receivedAt: string; referenceNumber?: string; notes?: string; items: ReceiveItem[] }
export type RestockItem = { ingredientId: string; ingredientName: string; unitSymbol: string; batchId: string; batchCode: string; quantityReceived: string; unitCost?: string; expiryDate: string }
export type RestockBatch = RestockItem & { quantityRemaining: string }
export type Restock = {
  restockId: string; supplierId: string | null; supplierName: string | null; receivedAt: string; receivedByName: string
  referenceNumber: string | null; notes: string | null; items: RestockItem[]
}
export type RestockRequestItem = { ingredientId: string; ingredientName: string; unitSymbol: string; quantityRequested: string }
export type RestockRequest = {
  requestId: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  notes: string | null; requestedByUserId: string; requestedByName: string; createdAt: string
  reviewedAt: string | null; reviewedByName: string | null; reviewNotes: string | null; items: RestockRequestItem[]
}
export type RestockRequestDecision = 'APPROVED' | 'REJECTED'
export type CreateRestockRequest = { notes?: string; items: Omit<RestockRequestItem, 'ingredientName' | 'unitSymbol'>[] }
