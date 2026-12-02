import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { Membership } from '../../../models/auth'
import { orderStatuses, type OrderFilters, type OrderList, type OrderStatus, type OrderSummary } from '../../../models/orders'
import { ApiError } from '../../../services/api'
import { confirmRefund, listOrders, updateOrderStatus } from '../../../services/orders'
import CancelOrderDialog from '../../components/CancelOrderDialog'
import ModalDialog from '../../components/ModalDialog'
import OrderReceipt from '../../components/OrderReceipt'

const messages = (error: unknown) => error instanceof ApiError ? error.message : 'Orders could not be loaded.'
const boardPageSize = 25

function OrderLines({ order }: { order: OrderSummary }) {
  return <ul className="order-lines">{order.lines.map(line => <li key={line.orderItemId}>
    {line.quantity} × {line.drinkName} ({line.variantName}){line.notes && <span> · {line.notes}</span>}
  </li>)}</ul>
}

export default function OrdersPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.permissions.includes('orders.view') ? membership.shopId : undefined
  const canPrepare = membership?.permissions.includes('orders.prepare') ?? false
  const canCancel = membership?.permissions.includes('orders.cancel') ?? false
  const [board, setBoard] = useState<OrderSummary[] | null>(null)
  const [boardOverflow, setBoardOverflow] = useState(false)
  const [delayMinutes, setDelayMinutes] = useState(10)
  const [boardError, setBoardError] = useState('')
  const [history, setHistory] = useState<OrderList | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [filters, setFilters] = useState<OrderFilters>({ page: 1, pageSize: 25 })
  const [date, setDate] = useState<NonNullable<OrderFilters['date']> | ''>('')
  const [refresh, setRefresh] = useState(0)
  const [receipt, setReceipt] = useState<OrderSummary | null>(null)
  const [cancel, setCancel] = useState<OrderSummary | null>(null)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [clock, setClock] = useState(Date.now)
  const action = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!shopId) return
    let current: AbortController | undefined
    const load = () => {
      current?.abort()
      const request = new AbortController()
      current = request
      setClock(Date.now())
      void Promise.all([listOrders(shopId, { status: 'PLACED', page: 1, pageSize: boardPageSize }, request.signal),
        listOrders(shopId, { status: 'PREPARING', page: 1, pageSize: boardPageSize }, request.signal)]).then(([placed, preparing]) => {
        if (request.signal.aborted) return
        setBoard([...placed.orders, ...preparing.orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt)))
        setDelayMinutes(placed.orderDelayMinutes)
        setBoardOverflow(placed.total > placed.orders.length || preparing.total > preparing.orders.length)
        setBoardError('')
      }).catch(error => {
        if (!request.signal.aborted) setBoardError(messages(error))
      })
    }
    load()
    const timer = window.setInterval(load, 30_000)
    return () => { window.clearInterval(timer); current?.abort() }
  }, [shopId, refresh])

  useEffect(() => {
    if (!shopId) return
    const request = new AbortController()
    void listOrders(shopId, filters, request.signal).then(result => {
      if (!request.signal.aborted) { setHistory(result); setHistoryError('') }
    }).catch(error => {
      if (!request.signal.aborted) setHistoryError(messages(error))
    })
    return () => request.abort()
  }, [shopId, filters, refresh])
  useLayoutEffect(() => () => action.current?.abort(), [])

  if (!shopId) return <p>You do not have access to view orders.</p>

  const reload = () => setRefresh(value => value + 1)
  const update = (orderId: string, status: OrderStatus) => {
    setBoard(current => current?.map(order => order.orderId === orderId ? { ...order, status } : order)
      .filter(order => order.status === 'PLACED' || order.status === 'PREPARING') ?? null)
    setHistory(current => current && { ...current, orders: current.orders.map(order => order.orderId === orderId ? { ...order, status } : order) })
    reload()
  }
  const advance = async (order: OrderSummary, status: 'PREPARING' | 'SERVED') => {
    if (action.current) return
    const request = new AbortController()
    action.current = request
    setPending(order.orderId)
    setNotice('')
    setActionError('')
    try {
      await updateOrderStatus(shopId, order.orderId, status, request.signal)
      if (!request.signal.aborted) {
        update(order.orderId, status)
        setNotice(`Order ${order.orderNumber} marked ${orderStatuses[status].toLowerCase()}.`)
      }
    } catch (caught) {
      if (!request.signal.aborted) {
        setActionError(caught instanceof ApiError ? caught.message : 'The order could not be updated.')
        reload()
      }
    } finally {
      action.current = null
      if (!request.signal.aborted) setPending(null)
    }
  }
  const refund = async (order: OrderSummary, reference: string) => {
    if (action.current) return
    const request = new AbortController()
    action.current = request
    setPending(order.orderId)
    setNotice('')
    setActionError('')
    try {
      await confirmRefund(shopId, order.orderId, reference, request.signal)
      if (!request.signal.aborted) { setNotice(`Refund for order ${order.orderNumber} recorded.`); reload() }
    } catch (caught) {
      if (!request.signal.aborted) { setActionError(messages(caught)); reload() }
    } finally {
      action.current = null
      if (!request.signal.aborted) setPending(null)
    }
  }
  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const search = String(data.get('search') ?? '').trim()
    setHistory(null)
    setHistoryError('')
    setFilters(current => ({ ...current, page: 1, search: search || undefined, date: date || undefined,
      from: date === 'custom' ? String(data.get('from') ?? '') : undefined,
      to: date === 'custom' ? String(data.get('to') ?? '') : undefined }))
  }
  const navigate = (page: number) => { setHistory(null); setFilters(current => ({ ...current, page })) }
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: history?.timezone })

  return <section className="order-board-page" aria-labelledby="orders-title">
    <h1 id="orders-title">Orders</h1>
    {notice && <p role="status" className="form-message">{notice}</p>}
    {actionError && <p role="alert" className="form-message">{actionError}</p>}
    <section aria-labelledby="orders-in-progress">
      <div className="record-actions"><h2 id="orders-in-progress">In progress</h2><button type="button" className="link-button" onClick={reload}>Refresh</button></div>
      {boardError && <p role="alert" className="form-message">{boardError}</p>}
      {board === null && !boardError && <p role="status">Loading the order board…</p>}
      {board?.length === 0 && <p>No orders in progress.</p>}
      {boardOverflow && <p>More orders are available in the order log.</p>}
      <div className="order-board">{board?.map(order => {
        const minutes = Math.max(0, Math.floor((clock - new Date(order.createdAt).getTime()) / 60_000))
        return <article className={minutes > delayMinutes ? 'order-card order-delayed' : 'order-card'} key={order.orderId}>
          <header><h3>{order.orderNumber}</h3><span>{orderStatuses[order.status]}</span></header>
          <p>{order.cashierName} · {minutes} min since placed{minutes > delayMinutes && ' · Delayed'}</p>
          <OrderLines order={order} />
          <div className="record-actions">
            {canPrepare && <button type="button" className="button" disabled={pending !== null} onClick={() => void advance(order, order.status === 'PLACED' ? 'PREPARING' : 'SERVED')}>
              {pending === order.orderId ? 'Saving…' : order.status === 'PLACED' ? 'Start preparing' : 'Mark served'}</button>}
            {canCancel && <button type="button" className="link-button" disabled={pending !== null} onClick={() => { setActionError(''); setNotice(''); setCancel(order) }}>Cancel order</button>}
          </div>
        </article>
      })}</div>
    </section>

    <section aria-labelledby="order-log-title">
      <h2 id="order-log-title">Order log</h2>
      <div className="record-actions pos-categories" role="group" aria-label="Filter by order status">
        {([undefined, ...Object.keys(orderStatuses)] as (OrderStatus | undefined)[]).map(status => <button type="button" aria-pressed={filters.status === status} key={status ?? 'all'} onClick={() => {
          if (filters.status === status) return
          setHistory(null)
          setHistoryError('')
          setFilters(current => ({ ...current, status, page: 1 }))
        }}>{status ? orderStatuses[status] : 'All'}</button>)}
      </div>
      <form className="record-actions record-toolbar" onSubmit={applyFilters} aria-label="Search order history">
        <div className="field"><label htmlFor="order-search">Cashier or drink</label><input id="order-search" type="search" name="search" maxLength={100} /></div>
        <div className="field"><label htmlFor="order-date">Date</label><select id="order-date" value={date} onChange={event => setDate(event.target.value as typeof date)}>
          <option value="">All dates</option><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This week</option><option value="custom">Custom range</option>
        </select></div>
        {date === 'custom' && <>
          <div className="field"><label htmlFor="order-from">From</label><input id="order-from" type="date" name="from" required /></div>
          <div className="field"><label htmlFor="order-to">To</label><input id="order-to" type="date" name="to" required /></div>
        </>}
        <button type="submit" className="button button-secondary">Apply filters</button>
      </form>
      {historyError && <><p role="alert" className="form-message">{historyError}</p><button type="button" className="link-button" onClick={reload}>Try again</button></>}
      {history === null && !historyError && <p role="status">Loading order history…</p>}
      {history && (history.orders.length === 0 ? <p>No orders match your filters.</p> : <div className="record-table" role="region" aria-label="Order history table" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Order</th><th scope="col">Cashier</th><th scope="col">Items</th><th scope="col">Status</th><th scope="col">Total</th><th scope="col">Receipt</th></tr></thead>
          <tbody>{history.orders.map(order => <tr key={order.orderId}>
            <th scope="row">{order.orderNumber}<br /><time dateTime={order.createdAt}>{dateTime.format(new Date(order.createdAt))}</time></th>
            <td>{order.cashierName}</td><td><OrderLines order={order} /></td><td>{orderStatuses[order.status]}{order.refundDue && <p>Refund due</p>}
              {order.refundDue && membership?.permissions.includes('refunds.approve') && <form onSubmit={event => {
                event.preventDefault()
                void refund(order, String(new FormData(event.currentTarget).get('reference') ?? '').trim())
              }}><div className="field"><label htmlFor={`refund-ref-${order.orderId}`}>External refund reference (cash can be blank)</label><input id={`refund-ref-${order.orderId}`} name="reference" maxLength={100} disabled={pending !== null} /></div>
              <button type="submit" className="button button-secondary" disabled={pending !== null}>{pending === order.orderId ? 'Saving…' : 'Confirm money returned'}</button></form>}</td>
            <td>{history.currency} {order.totalAmount}</td><td><button type="button" className="link-button" aria-label={`Receipt for ${order.orderNumber}`} onClick={() => setReceipt(order)}>View receipt</button></td>
          </tr>)}</tbody>
        </table>
      </div>)}
      {history && history.total > history.pageSize && <nav className="record-actions order-pagination" aria-label="Order log pages">
        <button type="button" className="button button-secondary" disabled={history.page <= 1} onClick={() => navigate(history.page - 1)}>Previous</button>
        <span>Page {history.page} of {Math.ceil(history.total / history.pageSize)}</span>
        <button type="button" className="button button-secondary" disabled={history.page * history.pageSize >= history.total} onClick={() => navigate(history.page + 1)}>Next</button>
      </nav>}
    </section>
    {receipt && <ModalDialog title={`Receipt for ${receipt.orderNumber}`} onClose={() => setReceipt(null)}>
      <OrderReceipt shopId={shopId} orderId={receipt.orderId} />
      <button className="button button-secondary" type="button" onClick={() => setReceipt(null)}>Close</button>
    </ModalDialog>}
    {cancel && <CancelOrderDialog shopId={shopId} order={cancel} onClose={() => setCancel(null)} onCancelled={() => {
      update(cancel.orderId, 'CANCELLED')
      setNotice(`Order ${cancel.orderNumber} cancelled.`)
    }} />}
  </section>
}
