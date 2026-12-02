import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { Membership } from '../../../models/auth'
import type { MenuVariant, ShopMenu } from '../../../models/menu'
import { paymentMethods, type PaymentMethod, type PlacedOrder } from '../../../models/orders'
import { ApiError } from '../../../services/api'
import { getMenu } from '../../../services/menu'
import { placeOrder, recoverCheckout } from '../../../services/orders'
import OrderReceipt from '../../components/OrderReceipt'
import usePendingOperation from '../../components/usePendingOperation'

type CartLine = { variant: MenuVariant; drinkName: string; quantity: number; notes: string }

function toCents(value: string): bigint | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null
  const [whole, decimal = ''] = value.split('.')
  return BigInt(whole!) * 100n + BigInt(decimal.padEnd(2, '0'))
}

function decimal(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`
}

export default function POSPage({ membership, currentUserId }: { membership?: Membership; currentUserId?: string }) {
  const shopId = membership?.permissions.includes('pos.use') ? membership.shopId : undefined
  const [menu, setMenu] = useState<ShopMenu | null>(null)
  const [menuError, setMenuError] = useState('')
  const [menuAttempt, setMenuAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [cart, setCart] = useState<CartLine[]>([])
  const [discount, setDiscount] = useState('')
  const [discountReason, setDiscountReason] = useState('')
  const canDiscount = membership?.permissions.includes('orders.discount')
  const [method, setMethod] = useState<PaymentMethod>('CASH')
  const [tendered, setTendered] = useState('')
  const [reference, setReference] = useState('')
  const [order, setOrder] = useState<PlacedOrder | null>(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const checkout = usePendingOperation('checkout', shopId, currentUserId)
  const request = useRef<AbortController | null>(null)
  const menuSearch = useRef<HTMLInputElement>(null)
  const menuHeading = useRef<HTMLHeadingElement>(null)
  const focusNewOrder = useRef(false)
  const receiptHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!shopId) return
    const load = new AbortController()
    void getMenu(shopId, load.signal).then(result => {
      if (!load.signal.aborted) setMenu(result)
    }).catch(caught => {
      if (!load.signal.aborted) setMenuError(caught instanceof ApiError ? caught.message : 'The menu could not be loaded.')
    })
    return () => load.abort()
  }, [shopId, menuAttempt])
  useLayoutEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (order) receiptHeading.current?.focus()
    else if (focusNewOrder.current) {
      focusNewOrder.current = false
      const target = menuSearch.current ?? menuHeading.current
      target?.focus()
    }
  }, [order])

  if (!shopId) return <p>You do not have access to this shop’s point of sale.</p>

  const refresh = () => { setMenuError(''); setMenuAttempt(attempt => attempt + 1) }
  const categories = [...new Set(menu?.drinks.map(drink => drink.category) ?? [])]
  const drinks = menu?.drinks.filter(drink => (!category || drink.category === category) &&
    [drink.name, drink.category, drink.description ?? ''].some(text => text.toLowerCase().includes(query.trim().toLowerCase()))) ?? []
  const subtotal = cart.reduce((sum, line) => sum + (toCents(line.variant.sellingPrice) ?? 0n) * BigInt(line.quantity), 0n)
  const discountCents = canDiscount && discount ? toCents(discount) : 0n
  const total = discountCents !== null && discountCents <= subtotal ? subtotal - discountCents : null
  const tenderedCents = method === 'CASH' ? toCents(tendered) : total
  const currency = menu?.currency
  const amount = (cents: bigint) => `${currency ?? ''} ${decimal(cents)}`.trim()

  const add = (drinkName: string, variant: MenuVariant) => setCart(lines => {
    const existing = lines.find(line => line.variant.variantId === variant.variantId)
    return existing ? lines.map(line => line === existing ? { ...line, quantity: Math.min(999, line.quantity + 1) } : line)
      : [...lines, { variant, drinkName, quantity: 1, notes: '' }]
  })

  const confirmCheckout = async (send: (checkoutKey: string, signal: AbortSignal) => Promise<PlacedOrder>) => {
    if (request.current) return
    const attempt = new AbortController()
    request.current = attempt
    setSubmitting(true)
    setError('')
    try {
      const placed = await checkout.submit(checkoutKey => send(checkoutKey, attempt.signal))
      if (attempt.signal.aborted) return
      setOrder(placed)
      setCart([])
      setDiscount('')
      setDiscountReason('')
      setTendered('')
      setReference('')
      refresh()
    } catch (caught) {
      if (attempt.signal.aborted) return
      setError(caught instanceof ApiError && caught.status !== 0 ? caught.message : 'The order could not be confirmed. Check Orders before submitting again.')
      if (caught instanceof ApiError && caught.status === 409) refresh()
    } finally {
      request.current = null
      if (!attempt.signal.aborted) setSubmitting(false)
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!cart.length || request.current) return
    if (total === null || discountCents === null) { setError('Enter a discount between zero and the subtotal.'); return }
    if (discountCents > 0n && !discountReason.trim()) { setError('Enter a reason for the discount.'); return }
    if (tenderedCents === null || tenderedCents < total) { setError('Enter an amount tendered that covers the total.'); return }
    if (method !== 'CASH' && !reference.trim()) { setError('Enter the payment reference number.'); return }

    const body = {
      lines: cart.map(line => ({ variantId: line.variant.variantId, quantity: line.quantity, notes: line.notes.trim() || undefined })),
      discountAmount: decimal(discountCents),
      discountReason: discountCents > 0n ? discountReason.trim() : undefined,
      payment: { method, amountTendered: decimal(tenderedCents), referenceNumber: method === 'CASH' ? undefined : reference.trim() },
    }
    void confirmCheckout((checkoutKey, signal) => placeOrder(shopId, { ...body, checkoutKey }, signal))
  }

  return <section aria-labelledby="pos-title">
    <h1 id="pos-title">Point of Sale</h1>
    {checkout.pending && !submitting && <div className="notice">
      <p>An earlier checkout is unconfirmed. Recover the receipt or check Orders before taking another payment. Retry with the same details if you still need to submit the order.</p>
      <div className="record-actions">
        <button type="button" className="button" onClick={() => void confirmCheckout((checkoutKey, signal) => recoverCheckout(shopId, checkoutKey, signal))}>Recover receipt</button>
        <a className="button button-secondary" href="#/app/orders">Check Orders</a>
        <button type="button" className="button button-secondary" onClick={checkout.clearAfterReview}>Clear after review</button>
      </div>
    </div>}
    {error && <p className="form-message" role="alert">{error}</p>}
    {order ? <section aria-labelledby="order-receipt-title" className="order-complete">
      <h2 ref={receiptHeading} tabIndex={-1} id="order-receipt-title">Order {order.orderNumber} placed</h2>
      {order.warnings.length > 0 && <ul className="form-message">{order.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      <OrderReceipt key={order.orderId} shopId={shopId} orderId={order.orderId} />
      <button type="button" className="button" onClick={() => { focusNewOrder.current = true; setOrder(null) }}>New order</button>
    </section> : <div className="pos-layout">
      <section aria-labelledby="pos-menu-title">
        <div className="record-actions"><h2 id="pos-menu-title" ref={menuHeading} tabIndex={-1}>Menu</h2><button type="button" className="link-button" disabled={submitting} onClick={refresh}>Refresh menu</button></div>
        {menuError && <p className="form-message" role="alert">{menuError}</p>}
        {!menu && !menuError && <p role="status">Loading menu…</p>}
        {menu && <>
          <div className="field"><label htmlFor="pos-search">Search the menu</label><input ref={menuSearch} id="pos-search" type="search" value={query} onChange={event => setQuery(event.target.value)} /></div>
          {categories.length > 1 && <div className="record-actions pos-categories" role="group" aria-label="Menu categories">
            <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)}>All</button>
            {categories.map(item => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}
          </div>}
          {drinks.length === 0 && <p>{menu.drinks.length ? 'No drinks match your filters.' : 'No drinks are available for sale yet.'}</p>}
          <div className="pos-menu">{drinks.map(drink => <article key={drink.drinkId} className="pos-drink">
            {drink.imagePath && <img className="pos-drink-image" src={drink.imagePath} alt="" loading="lazy" width={300} height={260} onError={event => { event.currentTarget.hidden = true }} />}
            <h3>{drink.name}</h3>
            {drink.description && <p>{drink.description}</p>}
            {drink.variants.map(variant => <div key={variant.variantId} className="pos-size">
              <button type="button" className="button button-secondary" disabled={!variant.available || submitting} onClick={() => add(drink.name, variant)}>
                <span>{variant.name}</span><span>{currency} {variant.sellingPrice}</span>
              </button>
              {!variant.available && <small>{variant.unavailableReason ?? 'Unavailable'}</small>}
            </div>)}
          </article>)}</div>
        </>}
      </section>
      <form className="pos-cart" onSubmit={submit} aria-labelledby="pos-cart-title">
        <h2 id="pos-cart-title">Current order</h2>
        <fieldset disabled={submitting}>
          {cart.length === 0 ? <p>Add a drink from the menu to start.</p> : <ul className="pos-cart-lines">{cart.map(line => <li key={line.variant.variantId}>
            <strong>{line.drinkName} · {line.variant.name}</strong>
            <div className="record-actions">
              <button className="link-button" type="button" aria-label={`Decrease quantity for ${line.drinkName} ${line.variant.name}`} onClick={() => setCart(lines =>
                lines.map(item => item === line ? { ...item, quantity: item.quantity - 1 } : item).filter(item => item.quantity > 0))}>−</button>
              <span aria-live="polite">{line.quantity}</span>
              <button className="link-button" type="button" aria-label={`Increase quantity for ${line.drinkName} ${line.variant.name}`} onClick={() => add(line.drinkName, line.variant)}>+</button>
              <button className="link-button" type="button" onClick={() => setCart(lines => lines.filter(item => item !== line))}>Remove</button>
            </div>
            <div className="field"><label htmlFor={`pos-note-${line.variant.variantId}`}>Notes for {line.drinkName} ({line.variant.name})</label>
              <input id={`pos-note-${line.variant.variantId}`} type="text" maxLength={500} value={line.notes} onChange={event => setCart(lines => lines.map(item => item === line ? { ...item, notes: event.target.value } : item))} />
            </div>
          </li>)}</ul>}
          {canDiscount && <div className="field"><label htmlFor="pos-discount">Discount amount ({currency ?? 'shop currency'})</label><input id="pos-discount" type="number" min="0" step="0.01" value={discount} onChange={event => setDiscount(event.target.value)} /></div>}
          {discountCents !== null && discountCents > 0n && <div className="field"><label htmlFor="pos-discount-reason">Discount reason</label><input id="pos-discount-reason" value={discountReason} onChange={event => setDiscountReason(event.target.value)} maxLength={500} required /></div>}
          <dl className="receipt-totals"><div><dt>Subtotal</dt><dd>{amount(subtotal)}</dd></div><div><dt>Total</dt><dd>{total === null ? '—' : amount(total)}</dd></div></dl>
          <div className="field"><label htmlFor="pos-method">Payment method</label><select id="pos-method" value={method} onChange={event => {
            const value = event.target.value
            if (Object.hasOwn(paymentMethods, value)) setMethod(value as PaymentMethod)
          }}>{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          {method === 'CASH' ? <div className="field"><label htmlFor="pos-tendered">Amount tendered ({currency ?? 'shop currency'})</label><input id="pos-tendered" type="number" min="0" step="0.01" value={tendered} onChange={event => setTendered(event.target.value)} required />
            {total !== null && tenderedCents !== null && tenderedCents >= total && <p className="field-hint">Change: {amount(tenderedCents - total)}</p>}
          </div> : <div className="field"><label htmlFor="pos-reference">Payment reference number</label><input id="pos-reference" value={reference} onChange={event => setReference(event.target.value)} maxLength={100} required /></div>}
        </fieldset>
        <button className="button auth-submit" type="submit" disabled={cart.length === 0 || submitting}>{submitting ? <><span className="spinner" aria-hidden="true" />Placing order…</> : 'Place order'}</button>
      </form>
    </div>}
  </section>
}
