import { useState } from 'react'
import type { Membership } from '../../../models/auth'
import { listIngredients } from '../../../services/inventory'
import { createRestockRequest, listMyRestockRequests } from '../../../services/restocks'
import RecordDialog from '../../components/RecordDialog'
import RestockItemsEditor from '../../components/RestockItemsEditor'
import RestockRequestList from '../../components/RestockRequestList'
import useShopList from '../../components/useShopList'

export default function MyRestockRequestsPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.permissions.includes('restockRequests.create') ? membership.shopId : undefined
  const requests = useShopList(shopId, listMyRestockRequests)
  const ingredients = useShopList(shopId, listIngredients)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState('')
  if (!shopId) return <p>You do not have access to restock requests.</p>
  const active = (ingredients.records ?? []).filter(item => item.isActive)

  return <section aria-labelledby="my-restock-title">
    <h1 id="my-restock-title">My Restock Requests</h1>
    {notice && <p className="form-message" role="status">{notice}</p>}
    {requests.error && <><p className="form-message" role="alert">{requests.error}</p><button type="button" className="button button-secondary" onClick={requests.retry}>Try again</button></>}
    {!requests.records && !requests.error && <p role="status">Loading requests…</p>}
    {requests.records && <>
      <button type="button" className="button" onClick={() => { setNotice(''); setOpen(true) }}>Request restock</button>
      <RestockRequestList requests={requests.records} />
    </>}
    {open && <RecordDialog title="Request restock" submitLabel="Submit request" disabled={active.length === 0} onClose={() => setOpen(false)}
      onSubmit={async (fields, signal) => {
        const quantities = fields.getAll('quantity')
        const request = await createRestockRequest(shopId, {
          notes: String(fields.get('notes') ?? '').trim() || undefined,
          items: fields.getAll('ingredientId').map((ingredientId, index) => ({ ingredientId: String(ingredientId), quantityRequested: String(quantities[index]) })),
        }, signal)
        if (!signal.aborted) { requests.setRecords(current => [request, ...(current ?? [])]); setNotice('Restock request sent.') }
      }}>
      {ingredients.error ? <p role="alert">{ingredients.error} <button type="button" className="link-button" onClick={ingredients.retry}>Try again</button></p>
        : !ingredients.records ? <p role="status">Loading ingredients…</p>
          : active.length ? <RestockItemsEditor ingredients={active} /> : <p>No active ingredients are available to request.</p>}
      <div className="field"><label htmlFor="restock-request-notes">Notes (optional)</label><textarea id="restock-request-notes" name="notes" rows={3} maxLength={2000} /></div>
    </RecordDialog>}
  </section>
}
