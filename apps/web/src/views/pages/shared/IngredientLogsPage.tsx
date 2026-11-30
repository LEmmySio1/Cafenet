import { useEffect, useState, type FormEvent } from 'react'
import type { Membership } from '../../../models/auth'
import { movementTypes, type MovementFilters, type MovementList, type MovementType } from '../../../models/movements'
import { ApiError } from '../../../services/api'
import { listIngredients } from '../../../services/inventory'
import { listMovements } from '../../../services/movements'
import useShopList from '../../components/useShopList'

export default function IngredientLogsPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.permissions.includes('inventory.view') ? membership.shopId : undefined
  const canSeeAll = membership?.permissions.includes('inventory.manage')
  const ingredients = useShopList(shopId, listIngredients)
  const [filters, setFilters] = useState<MovementFilters>({ page: 1, pageSize: 25 })
  const [rows, setRows] = useState<MovementList | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!shopId) return
    const request = new AbortController()
    void listMovements(shopId, filters, request.signal).then(result => {
      if (!request.signal.aborted) { setRows(result); setError('') }
    }).catch(caught => {
      if (!request.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'The ingredient log could not be loaded.')
    })
    return () => request.abort()
  }, [shopId, filters, attempt])

  if (!shopId) return <p>You do not have access to ingredient logs.</p>

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const type = String(fields.get('type') ?? '')
    setRows(null)
    setError('')
    setFilters({
      ingredientId: String(fields.get('ingredientId') ?? '') || undefined,
      type: Object.hasOwn(movementTypes, type) ? type as MovementType : undefined,
      from: String(fields.get('from') ?? '') || undefined,
      to: String(fields.get('to') ?? '') || undefined,
      page: 1,
      pageSize: 25,
    })
  }
  const navigate = (page: number) => { setRows(null); setFilters(current => ({ ...current, page })) }
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: rows?.timezone })

  return <section aria-labelledby="ingredient-log-title">
    <h1 id="ingredient-log-title">Ingredient Logs</h1>
    {!canSeeAll && <p>Showing stock movements from the last seven days.</p>}
    <form className="record-actions record-toolbar" onSubmit={apply} aria-label="Filter ingredient movements">
      <div className="field"><label htmlFor="log-ingredient">Ingredient</label><select name="ingredientId" id="log-ingredient">
        <option value="">All ingredients</option>{ingredients.records?.map(item => <option key={item.ingredientId} value={item.ingredientId}>{item.name}</option>)}
      </select></div>
      <div className="field"><label htmlFor="log-type">Movement</label><select name="type" id="log-type">
        <option value="">All movements</option>{Object.entries(movementTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></div>
      <div className="field"><label htmlFor="log-from">From</label><input id="log-from" name="from" type="date" /></div>
      <div className="field"><label htmlFor="log-to">To</label><input id="log-to" name="to" type="date" /></div>
      <button type="submit" className="button button-secondary">Apply filters</button>
    </form>
    {ingredients.error && <p role="alert">Ingredient options could not be loaded. <button type="button" className="link-button" onClick={ingredients.retry}>Try again</button></p>}
    {error && <><p role="alert" className="form-message">{error}</p><button type="button" className="link-button" onClick={() => { setError(''); setAttempt(value => value + 1) }}>Try again</button></>}
    {!rows && !error && <p role="status">Loading ingredient movements…</p>}
    {rows && (rows.rows.length === 0 ? <p>No movements match your filters.</p> : <div className="record-table" tabIndex={0} role="region" aria-label="Ingredient movement history">
      <table>
        <thead><tr><th scope="col">Date</th><th scope="col">Ingredient</th><th scope="col">Batch</th><th scope="col">Movement</th><th scope="col">Change</th><th scope="col">Reason</th><th scope="col">Recorded by</th></tr></thead>
        <tbody>{rows.rows.map(item => <tr key={item.movementId}>
          <td><time dateTime={item.createdAt}>{dateTime.format(new Date(item.createdAt))}</time></td>
          <th scope="row">{item.ingredientName}</th><td>{item.batchCode}</td><td>{movementTypes[item.type] ?? item.type}</td>
          <td>{item.quantityChange.startsWith('-') ? '' : '+'}{item.quantityChange} {item.unitSymbol}</td>
          <td>{item.reason ?? '—'}</td><td>{item.recordedByName ?? 'System'}</td>
        </tr>)}</tbody>
      </table>
    </div>)}
    {rows && rows.total > rows.pageSize && <nav className="record-actions order-pagination" aria-label="Ingredient log pages">
      <button type="button" className="button button-secondary" disabled={rows.page <= 1} onClick={() => navigate(rows.page - 1)}>Previous</button>
      <span>Page {rows.page} of {Math.ceil(rows.total / rows.pageSize)}</span>
      <button type="button" className="button button-secondary" disabled={rows.page * rows.pageSize >= rows.total} onClick={() => navigate(rows.page + 1)}>Next</button>
    </nav>}
  </section>
}
