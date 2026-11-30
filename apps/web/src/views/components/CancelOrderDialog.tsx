import { useEffect, useState } from 'react'
import { cancelOrder, getOrderDeductions } from '../../services/orders'
import type { OrderDeduction, OrderSummary } from '../../models/orders'
import { ApiError } from '../../services/api'
import RecordDialog from './RecordDialog'

export default function CancelOrderDialog({ shopId, order, onClose, onCancelled }: {
  shopId: string; order: OrderSummary; onClose: () => void; onCancelled: () => void
}) {
  const [deductions, setDeductions] = useState<OrderDeduction[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const { orderId, status } = order
  const preparing = status === 'PREPARING'
  useEffect(() => {
    if (!preparing) return
    const request = new AbortController()
    void getOrderDeductions(shopId, orderId, request.signal).then(result => {
      if (!request.signal.aborted) setDeductions(result.deductions)
    }).catch(caught => {
      if (!request.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'Original deductions could not be loaded.')
    })
    return () => request.abort()
  }, [shopId, orderId, preparing, attempt])

  return <RecordDialog title={`Cancel order ${order.orderNumber}?`} submitLabel="Cancel order" onClose={onClose} disabled={preparing && deductions === null}
    onSubmit={async (fields, signal) => {
      const reason = String(fields.get('reason') ?? '').trim()
      if (!reason) throw new Error('Enter a reason for the cancellation.')
      const returns = preparing ? (deductions ?? []).filter(item => item.canReturn).flatMap(item => {
        const quantity = String(fields.get(`return-${item.movementId}`) ?? '').trim()
        return quantity && /[1-9]/.test(quantity) ? [{ movementId: item.movementId, quantity }] : []
      }) : undefined
      await cancelOrder(shopId, orderId, reason, returns, signal)
      if (!signal.aborted) onCancelled()
    }}>
    <p>{preparing
      ? 'Enter only ingredient quantities you confirmed are unused and safe to return. Leave other quantities at zero.'
      : 'Unused, unexpired ingredients will be returned to the batches they came from.'}</p>
    <div className="field"><label htmlFor="order-cancel-reason">Cancellation reason</label>
      <textarea id="order-cancel-reason" name="reason" rows={3} maxLength={1000} required /></div>
    {preparing && (error ? <p role="alert">{error} <button type="button" className="link-button" onClick={() => { setError(''); setAttempt(previous => previous + 1) }}>Try again</button></p>
      : deductions === null ? <p role="status">Loading original deductions…</p>
      : deductions.map(item => <div className="field" key={item.movementId}>
        <label htmlFor={`return-${item.movementId}`}>{item.ingredientName} · Batch {item.batchCode}</label>
        <p className="field-hint">{item.quantityUsed} {item.unitSymbol} deducted · Expires {item.expiryDate}</p>
        {item.canReturn
          ? <input id={`return-${item.movementId}`} name={`return-${item.movementId}`} aria-label={`Quantity to return for ${item.ingredientName}, batch ${item.batchCode}, in ${item.unitSymbol}`}
              type="number" step="0.001" min="0" max={item.quantityUsed} defaultValue="0" />
          : <p id={`return-${item.movementId}`} className="field-hint">This batch cannot receive returned stock.</p>}
      </div>))}
  </RecordDialog>
}
