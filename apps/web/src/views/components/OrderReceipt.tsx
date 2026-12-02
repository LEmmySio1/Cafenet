import { useEffect, useState } from 'react'
import { orderStatuses, paymentMethods, type Receipt } from '../../models/orders'
import { ApiError } from '../../services/api'
import { getReceipt } from '../../services/orders'

export default function OrderReceipt({ shopId, orderId }: { shopId: string; orderId: string }) {
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const request = new AbortController()
    void getReceipt(shopId, orderId, request.signal).then(result => {
      if (!request.signal.aborted) setReceipt(result)
    }).catch(caught => {
      if (!request.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'The receipt could not be loaded.')
    })
    return () => request.abort()
  }, [shopId, orderId, attempt])

  if (error) return <div><p className="form-message" role="alert">{error}</p><button className="button button-secondary" type="button" onClick={() => {
    setError('')
    setAttempt(current => current + 1)
  }}>Retry receipt</button></div>
  if (!receipt) return <p role="status">Loading receipt…</p>

  return <>
    <article className="receipt-print" aria-label="Order receipt">
      <h2>{receipt.shopName}</h2>
      {receipt.shopAddress && <p>{receipt.shopAddress}</p>}
      <p>Order {receipt.orderNumber}<br />{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: receipt.timezone }).format(new Date(receipt.createdAt))}<br />Cashier: {receipt.cashierName}</p>
      <p>Status: {orderStatuses[receipt.status]}</p>
      {receipt.cancellationReason && <p>Cancellation reason: {receipt.cancellationReason}</p>}
      <table>
        <thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Price ({receipt.currency})</th><th scope="col">Total ({receipt.currency})</th></tr></thead>
        <tbody>{receipt.lines.map((line, index) => <tr key={index}><td>{line.drinkName} ({line.variantName}){line.notes && <small>{line.notes}</small>}</td><td>{line.quantity}</td><td>{line.unitPrice}</td><td>{line.lineTotal}</td></tr>)}</tbody>
      </table>
      <dl className="receipt-totals">
        <div><dt>Subtotal</dt><dd>{receipt.currency} {receipt.subtotal}</dd></div>
        <div><dt>Discount</dt><dd>{receipt.currency} {receipt.discountAmount}</dd></div>
        {Number(receipt.taxAmount) > 0 && <div><dt>Tax</dt><dd>{receipt.currency} {receipt.taxAmount}</dd></div>}
        <div><dt>Total</dt><dd>{receipt.currency} {receipt.totalAmount}</dd></div>
        {Number(receipt.refundedAmount) > 0 && <div><dt>Refund</dt><dd>{receipt.currency} {receipt.refundedAmount}</dd></div>}
        <div><dt>Payment</dt><dd>{receipt.paymentMethod ? paymentMethods[receipt.paymentMethod] : 'Not recorded'}</dd></div>
        {receipt.referenceNumber && <div><dt>Reference</dt><dd>{receipt.referenceNumber}</dd></div>}
        {receipt.amountTendered !== null && <div><dt>Amount tendered</dt><dd>{receipt.currency} {receipt.amountTendered}</dd></div>}
        {receipt.paymentMethod === 'CASH' && receipt.changeAmount !== null && <div><dt>Change</dt><dd>{receipt.currency} {receipt.changeAmount}</dd></div>}
      </dl>
    </article>
    <button type="button" className="button button-secondary" onClick={() => window.print()}>Print receipt</button>
  </>
}
