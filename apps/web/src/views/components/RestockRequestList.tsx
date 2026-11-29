import type { RestockRequest } from '../../models/restocks'
import type { ReactNode } from 'react'

const requestLabels: Record<RestockRequest['status'], string> = { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' }

export default function RestockRequestList({ requests, actions }: { requests: RestockRequest[]; actions?: (request: RestockRequest) => ReactNode }) {
  if (requests.length === 0) return <p>No restock requests yet.</p>
  return <ul className="record-list">{requests.map(request => <li key={request.requestId}>
    <section aria-label={`Restock request ${request.requestId}`}>
      <h2>Request #{request.requestId} <span className="record-label">{requestLabels[request.status]}</span></h2>
      <p>{request.requestedByName} · <time dateTime={request.createdAt}>{new Date(request.createdAt).toLocaleString()}</time></p>
      <ul>{request.items.map(item => <li key={item.ingredientId}>{item.ingredientName}: {item.quantityRequested} {item.unitSymbol}</li>)}</ul>
      {request.notes && <p>{request.notes}</p>}
      {request.reviewedAt && <p>Reviewed by {request.reviewedByName} on <time dateTime={request.reviewedAt}>{new Date(request.reviewedAt).toLocaleString()}</time>{request.reviewNotes && `: ${request.reviewNotes}`}</p>}
      {actions?.(request)}
    </section>
  </li>)}</ul>
}
