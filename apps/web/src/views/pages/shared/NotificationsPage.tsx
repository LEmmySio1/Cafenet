import { useLayoutEffect, useRef, useState } from 'react'
import type { ShopNotifications } from '../../../controllers/useShopNotifications'
import type { Membership } from '../../../models/auth'
import { ApiError } from '../../../services/api'
import { checkNotifications, markNotificationRead } from '../../../services/notifications'

export default function NotificationsPage({ membership, notifications }: { membership?: Membership; notifications?: ShopNotifications }) {
  const shopId = membership?.permissions.includes('notifications.view') ? membership.shopId : undefined
  const canCheck = membership?.permissions.includes('inventory.adjust')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set())
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const action = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => action.current?.abort(), [])

  if (!shopId || !notifications) return <p>You do not have access to notifications.</p>
  const { data, error: loadError, reload } = notifications
  const displayed = data?.notifications.filter(item => !unreadOnly || (!item.readAt && !marked.has(item.notificationId))) ?? []

  const run = async (notificationId?: string) => {
    if (action.current) return
    const request = new AbortController()
    action.current = request
    setPending(notificationId ?? 'check')
    setStatus('')
    setError('')
    try {
      if (notificationId) await markNotificationRead(shopId, notificationId, request.signal)
      else await checkNotifications(shopId, request.signal)
      if (!request.signal.aborted) {
        if (notificationId) setMarked(current => new Set([...current, notificationId]))
        setStatus(notificationId ? 'Notification marked as read.' : 'Stock check completed.')
        reload()
      }
    } catch (caught) {
      if (!request.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'The request could not be completed.')
    } finally {
      action.current = null
      if (!request.signal.aborted) setPending(null)
    }
  }

  return <section aria-labelledby="notifications-title">
    <h1 id="notifications-title">Notifications</h1>
    {status && <p role="status" className="form-message">{status}</p>}
    {error && <p role="alert" className="form-message">{error}</p>}
    <div className="record-actions">
      <button type="button" className="link-button" onClick={reload}>Refresh</button>
      {canCheck && <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => void run()}>{pending === 'check' ? 'Checking…' : 'Check stock now'}</button>}
      <label className="record-checkbox"><input type="checkbox" checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} /> Unread only</label>
    </div>
    {loadError && <p role="alert" className="form-message">{loadError}</p>}
    {!data && !loadError && <p role="status">Loading notifications…</p>}
    {data && (displayed.length === 0 ? <p>{unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}</p> : <ul className="record-list">
      {displayed.map(item => {
        const read = item.readAt !== null || marked.has(item.notificationId)
        return <li key={item.notificationId}>
          <h2>{item.title}{!read && <span className="record-label">Unread</span>}{item.resolvedAt && <span className="record-label">Resolved</span>}</h2>
          <p>{item.message}</p>
          <p><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></p>
          {!read && <button type="button" className="link-button" disabled={pending !== null} onClick={() => void run(item.notificationId)}>{pending === item.notificationId ? 'Saving…' : 'Mark as read'}</button>}
        </li>
      })}
    </ul>)}
  </section>
}
