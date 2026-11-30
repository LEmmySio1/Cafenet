import { useCallback, useState } from 'react'
import type { Membership } from '../../../models/auth'
import { listIngredients, listSuppliers } from '../../../services/inventory'
import { listRestocks, receiveRestock } from '../../../services/restocks'
import RestockItemsEditor from '../../components/RestockItemsEditor'
import RecordDialog from '../../components/RecordDialog'
import PendingStockNotice from '../../components/PendingStockNotice'
import usePendingOperation from '../../components/usePendingOperation'
import useShopList from '../../components/useShopList'

export default function RestockHistoryPage({ membership, currentUserId }: { membership?: Membership; currentUserId?: string }) {
  const shopId = membership?.permissions.includes('inventory.receive') ? membership.shopId : undefined
  const [page, setPage] = useState(1)
  const loadHistory = useCallback((id: string, signal: AbortSignal) => listRestocks(id, signal, page), [page])
  const history = useShopList(shopId, loadHistory)
  const changePage = (next: number) => { setPage(next); history.retry() }
  const ingredients = useShopList(shopId, listIngredients)
  const suppliers = useShopList(shopId, listSuppliers)
  const operation = usePendingOperation('restock', shopId, currentUserId)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState('')
  if (!shopId) return <p>You do not have access to receiving in this shop.</p>
  const active = (ingredients.records ?? []).filter(item => item.isActive)

  return <section aria-labelledby="restock-history-title">
    <h1 id="restock-history-title">Receive Stock</h1>
    {membership?.permissions.includes("suppliers.manage") && <p><a className="button button-secondary" href="#/app/suppliers">Manage suppliers</a></p>}
    {operation.pending && !open && <PendingStockNotice entry="delivery" onClear={operation.clearAfterReview}>
      <button type="button" className="button button-secondary" onClick={history.retry}>Refresh delivery history</button>
    </PendingStockNotice>}
    {notice && <p className="form-message" role="status">{notice}</p>}
    {history.error && <><p className="form-message" role="alert">{history.error}</p><button type="button" className="button button-secondary" onClick={history.retry}>Try again</button></>}
    {!history.records && !history.error && <p role="status">Loading deliveries…</p>}
    <button type="button" className="button" onClick={() => { setNotice(''); setOpen(true) }}>Receive delivery</button>
    {history.records && <>
      {history.records.length === 0 ? <p>No deliveries on this page.</p> : <ul className="record-list">
        {history.records.map(restock => <li key={restock.restockId}>
          <details>
            <summary><strong>{restock.supplierName ?? 'Delivery without supplier'}</strong> · <time dateTime={restock.receivedAt}>{new Date(restock.receivedAt).toLocaleString()}</time></summary>
            <p>Received by {restock.receivedByName}{restock.referenceNumber && ` · Reference ${restock.referenceNumber}`}</p>
            {restock.notes && <p>{restock.notes}</p>}
            <ul>{restock.items.map(item => <li key={item.batchId}>{item.ingredientName}: {item.quantityReceived} {item.unitSymbol} · Batch {item.batchCode} · Expires <time dateTime={item.expiryDate}>{item.expiryDate}</time></li>)}</ul>
          </details>
        </li>)}
      </ul>}
    </>}
    <nav aria-label="Delivery history pages" className="record-actions">
      <button type="button" className="button button-secondary" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button type="button" className="button button-secondary" disabled={history.records?.length !== 25} onClick={() => changePage(page + 1)}>Next</button>
    </nav>
    {open && <RecordDialog title="Receive delivery" submitLabel="Record restock" disabled={active.length === 0}
      onClose={() => setOpen(false)} onSubmit={async (fields, signal) => {
        const text = (name: string) => String(fields.get(name) ?? '').trim()
        const quantities = fields.getAll('quantity')
        const costs = fields.getAll('unitCost')
        const expiries = fields.getAll('expiryDate')
        const codes = fields.getAll('batchCode')
        await operation.submit(operationId => receiveRestock(shopId, {
          operationId,
          supplierId: text('supplierId') || undefined,
          receivedAt: new Date(text('receivedAt')).toISOString(),
          referenceNumber: text('referenceNumber') || undefined,
          notes: text('notes') || undefined,
          items: fields.getAll('ingredientId').map((ingredientId, index) => ({
            ingredientId: String(ingredientId), quantityReceived: String(quantities[index]), unitCost: String(costs[index]),
            expiryDate: String(expiries[index]), batchCode: String(codes[index] ?? '').trim() || undefined,
          })),
        }, signal))
        if (!signal.aborted) { changePage(1); setNotice('Delivery recorded.') }
      }}>
      <div className="field"><label htmlFor="restock-supplier">Supplier (optional)</label><select id="restock-supplier" name="supplierId">
        <option value="">No supplier</option>{suppliers.records?.filter(supplier => supplier.isActive).map(supplier => <option key={supplier.supplierId} value={supplier.supplierId}>{supplier.name}</option>)}
      </select></div>
      {suppliers.error ? <p role="alert">{suppliers.error} <button type="button" className="link-button" onClick={suppliers.retry}>Try again</button></p> : !suppliers.records && <p role="status">Loading suppliers…</p>}
      <div className="field"><label htmlFor="restock-received">Received date and time (device time)</label><input id="restock-received" name="receivedAt" type="datetime-local" required /></div>
      <div className="field"><label htmlFor="restock-reference">Reference number (optional)</label><input id="restock-reference" name="referenceNumber" maxLength={100} /></div>
      <div className="field"><label htmlFor="restock-notes">Notes (optional)</label><textarea id="restock-notes" name="notes" rows={3} maxLength={2000} /></div>
      {ingredients.error ? <p role="alert">{ingredients.error} <button type="button" className="link-button" onClick={ingredients.retry}>Try again</button></p>
        : !ingredients.records ? <p role="status">Loading ingredients…</p>
          : active.length ? <RestockItemsEditor ingredients={active} receiving /> : <p>Add at least one active ingredient before receiving a delivery.</p>}
    </RecordDialog>}
  </section>
}
