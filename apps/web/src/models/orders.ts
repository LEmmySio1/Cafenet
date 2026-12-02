export const paymentMethods = {
  CASH: 'Cash', GCASH: 'GCash', MAYA: 'Maya', CARD: 'Card', BANK_TRANSFER: 'Bank transfer',
} as const
export type PaymentMethod = keyof typeof paymentMethods

export type OrderLineInput = { variantId: string; quantity: number; notes?: string }
export type OrderInput = {
  checkoutKey: string
  lines: OrderLineInput[]
  discountAmount?: string
  discountReason?: string
  payment: { method: PaymentMethod; amountTendered: string; referenceNumber?: string }
}
export type PlacedOrder = { orderId: string; orderNumber: string; warnings: string[] }
export const orderStatuses = { PLACED: 'Placed', PREPARING: 'Preparing', SERVED: 'Served', CANCELLED: 'Cancelled' } as const
export type OrderStatus = keyof typeof orderStatuses
export type OrderFilters = { status?: OrderStatus; date?: 'today' | 'yesterday' | 'week' | 'custom'; from?: string; to?: string; search?: string; page?: number; pageSize?: number }
export type OrderSummary = {
  refundDue: boolean
  orderId: string; orderNumber: string; status: OrderStatus; createdAt: string; cashierName: string; totalAmount: string
  lines: { orderItemId: string; drinkName: string; variantName: string; quantity: number; notes: string | null }[]
}
export type OrderList = { orders: OrderSummary[]; page: number; pageSize: number; total: number; timezone: string; currency: string; orderDelayMinutes: number }
export type OrderDeduction = { movementId: string; orderItemId: string; batchId: string; ingredientName: string; batchCode: string; unitSymbol: string; quantityUsed: string; expiryDate: string; canReturn: boolean }
export type OrderReturn = Pick<OrderDeduction, 'movementId'> & { quantity: string }

export type Receipt = {
  orderId: string
  orderNumber: string
  shopName: string
  shopAddress: string | null
  currency: string
  timezone: string
  createdAt: string
  cashierName: string
  lines: { drinkName: string; variantName: string; quantity: number; unitPrice: string; lineTotal: string; notes: string | null }[]
  status: OrderStatus
  cancelledAt: string | null
  cancellationReason: string | null
  refundedAmount: string
  subtotal: string
  discountAmount: string
  taxAmount: string
  totalAmount: string
  paymentMethod: PaymentMethod | null
  amountTendered: string | null
  changeAmount: string | null
  referenceNumber: string | null
}
