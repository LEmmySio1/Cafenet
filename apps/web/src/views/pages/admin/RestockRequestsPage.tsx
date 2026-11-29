import { useState } from 'react'
import type { Membership } from '../../../models/auth'
import type { RestockRequest, RestockRequestDecision } from '../../../models/restocks'
import { listRestockRequests, reviewRestockRequest } from '../../../services/restocks'
import RecordDialog from '../../components/RecordDialog'
import RestockRequestList from '../../components/RestockRequestList'
import useShopList from '../../components/useShopList'

export default function RestockRequestsPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.permissions.includes('restockRequests.review') ? membership.shopId : undefined
  const { records, setRecords, error, retry } = useShopList(shopId, listRestockRequests)
  const [review, setReview] = useState<{ request: RestockRequest; decision: RestockRequestDecision } | null>(null)
  const [notice, setNotice] = useState('')
  if (!shopId) return <p>You do not have access to review restock requests.</p>
  return <section aria-labelledby="restock-requests-title">
    <h1 id="restock-requests-title">Restock Requests</h1>
    {membership?.permissions.includes("restockRequests.create") && <p><a className="button button-secondary" href="#/app/my-restock-requests">Submit a request or view your requests</a></p>}
    {notice && <p className="form-message" role="status">{notice}</p>}
    {error && <><p className="form-message" role="alert">{error}</p><button type="button" className="button button-secondary" onClick={retry}>Try again</button></>}
    {!records && !error && <p role="status">Loading requests…</p>}
    {records && <RestockRequestList requests={records} actions={request => request.status === 'PENDING' && <div className="record-actions">
      <button type="button" className="button" onClick={() => { setNotice(''); setReview({ request, decision: 'APPROVED' }) }}>Approve</button>
      <button type="button" className="button button-secondary" onClick={() => { setNotice(''); setReview({ request, decision: 'REJECTED' }) }}>Reject</button>
    </div>} />}
    {review && <RecordDialog title={`${review.decision === 'APPROVED' ? 'Approve' : 'Reject'} request #${review.request.requestId}?`}
      submitLabel={review.decision === 'APPROVED' ? 'Approve request' : 'Reject request'} onClose={() => setReview(null)}
      onSubmit={async (fields, signal) => {
        const updated = await reviewRestockRequest(shopId, review.request.requestId, review.decision, String(fields.get('reviewNotes') ?? '').trim(), signal)
        if (signal.aborted) return
        setRecords(current => current?.map(request => request.requestId === updated.requestId ? updated : request) ?? null)
        setNotice(review.decision === 'APPROVED' ? 'Request approved. Stock changes when a delivery is recorded.' : 'Request rejected.')
      }}>
      <div className="field"><label htmlFor="restock-review-notes">Review notes (optional)</label><textarea name="reviewNotes" id="restock-review-notes" rows={3} maxLength={2000} /></div>
    </RecordDialog>}
  </section>
}
