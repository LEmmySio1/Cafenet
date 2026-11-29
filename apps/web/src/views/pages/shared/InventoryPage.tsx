import { useEffect, useState } from 'react'
import type { Membership } from '../../../models/auth'
import type { Ingredient, StockStatus, Unit } from '../../../models/inventory'
import { archiveIngredient, listIngredients, listUnits, saveIngredient } from '../../../services/inventory'
import IngredientBatches from '../../components/IngredientBatches'
import RecordDialog from '../../components/RecordDialog'
import useShopList from '../../components/useShopList'

const statusLabels: Record<StockStatus, string> = {
  AVAILABLE: 'Available', LOW: 'Low stock', EXPIRING: 'Expiring', OUT_OF_STOCK: 'Out of stock', EXPIRED: 'Expired',
}
type Dialog = { mode: 'add' } | { mode: 'edit' | 'archive'; ingredient: Ingredient }

export default function InventoryPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.shopId
  const canManage = membership?.permissions.includes('inventory.manage') ?? false
  const { records, setRecords, error, retry } = useShopList(shopId, listIngredients)
  const [units, setUnits] = useState<Unit[] | null>(null)
  const [unitError, setUnitError] = useState(false)
  const [unitAttempt, setUnitAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState('')
  const [viewBatchFor, setViewBatchFor] = useState<Ingredient | null>(null)

  useEffect(() => {
    if (!canManage) return
    const controller = new AbortController()
    void listUnits(controller.signal).then(values => {
      if (!controller.signal.aborted) setUnits(values)
    }).catch(() => {
      if (!controller.signal.aborted) setUnitError(true)
    })
    return () => controller.abort()
  }, [canManage, unitAttempt])

  if (!shopId) return <p>Select a shop to view its ingredients.</p>
  const active = records?.filter(ingredient => ingredient.isActive) ?? []
  const summary = [
    { label: 'Available', count: active.filter(item => item.status === 'AVAILABLE').length },
    { label: 'Low or expiring', count: active.filter(item => item.status === 'LOW' || item.status === 'EXPIRING').length },
    { label: 'Out of stock', count: active.filter(item => item.status === 'OUT_OF_STOCK').length },
    { label: 'Expired', count: active.filter(item => item.status === 'EXPIRED').length },
  ]
  const match = search.trim().toLowerCase()
  const visible = records?.filter(ingredient => ingredient.name.toLowerCase().includes(match)) ?? []
  const close = () => setDialog(null)
  const open = (next: Dialog) => { setNotice(''); setDialog(next) }
  const selected = dialog && dialog.mode !== 'add' ? dialog.ingredient : undefined

  return <section aria-labelledby="ingredient-title">
    <h1 id="ingredient-title">Ingredients &amp; Stock</h1>
    <div className="record-actions">
      <a className="button button-secondary" href="#/app/ingredient-logs">View ingredient history</a>
      {membership?.permissions.includes("inventory.adjust") && <a className="button button-secondary" href="#/app/adjustments">Record an adjustment or waste</a>}
    </div>
    {notice && <p className="form-message" role="status">{notice}</p>}
    {error && <><p className="form-message" role="alert">{error}</p><button type="button" className="button button-secondary" onClick={retry}>Try again</button></>}
    {!records && !error && <p role="status">Loading ingredients…</p>}
    {records && <>
      <dl className="record-summary">
        {summary.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.count}</dd></div>)}
      </dl>
      <div className="record-actions record-toolbar">
        <div className="field">
          <label htmlFor="ingredient-search">Search ingredients</label>
          <input id="ingredient-search" type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </div>
        {canManage && <button type="button" className="button" onClick={() => open({ mode: 'add' })}>Add ingredient</button>}
      </div>
      {visible.length === 0 ? <p role="status">{match ? 'No ingredients match your search.' : 'No ingredients yet.'}</p> :
        <div className="record-table" tabIndex={0} role="region" aria-label="Ingredients and stock table">
          <table>
            <thead><tr><th scope="col">Ingredient</th><th scope="col">On hand</th><th scope="col">Minimum / target</th><th scope="col">Nearest expiry</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>{visible.map(ingredient => <tr key={ingredient.ingredientId}>
              <th scope="row">{ingredient.name}</th>
              <td>{ingredient.availableQuantity} {ingredient.unitSymbol}{Number(ingredient.expiredQuantity) > 0 && <small> · {ingredient.expiredQuantity} {ingredient.unitSymbol} expired, awaiting write-off</small>}</td>
              <td>{ingredient.minimumStock} / {ingredient.targetStock} {ingredient.unitSymbol}</td>
              <td>{ingredient.nearestExpiryDate ? <time dateTime={ingredient.nearestExpiryDate}>{ingredient.nearestExpiryDate}</time> : '—'}</td>
              <td>{ingredient.isActive ? statusLabels[ingredient.status] : 'Archived'}</td>
              <td><div className="record-actions">
                <button className="link-button" type="button" aria-label={`View batches for ${ingredient.name}`} onClick={() => setViewBatchFor(ingredient)}>Batches</button>
                {canManage && ingredient.isActive && <>
                  <button className="link-button" type="button" aria-label={`Edit ${ingredient.name}`} onClick={() => open({ mode: 'edit', ingredient })}>Edit</button>
                  <button className="link-button" type="button" aria-label={`Archive ${ingredient.name}`} onClick={() => open({ mode: 'archive', ingredient })}>Archive</button>
                </>}
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>}
    </>}
    {viewBatchFor && <IngredientBatches shopId={shopId} ingredient={viewBatchFor} onClose={() => setViewBatchFor(null)} />}
    {dialog?.mode === 'archive' && selected && <RecordDialog title={`Archive ${selected.name}?`} submitLabel="Archive ingredient" onClose={close}
      onSubmit={async (_, signal) => {
        await archiveIngredient(shopId, selected.ingredientId, signal)
        if (signal.aborted) return
        setRecords(current => current?.map(item => item.ingredientId === selected.ingredientId ? { ...item, isActive: false } : item) ?? null)
        setNotice('Ingredient archived.')
      }}><p>Archived ingredients are hidden from staff inventory. Existing records are kept.</p></RecordDialog>}
    {dialog && dialog.mode !== 'archive' && <RecordDialog title={dialog.mode === 'add' ? 'Add ingredient' : `Edit ${selected?.name}`} submitLabel="Save ingredient" onClose={close}
      disabled={!units?.length} onSubmit={async (fields, signal) => {
        const saved = await saveIngredient(shopId, selected?.ingredientId, {
          name: String(fields.get('name') ?? '').trim(),
          unitId: String(fields.get('unitId') ?? ''),
          minimumStock: String(fields.get('minimumStock') ?? ''),
          targetStock: String(fields.get('targetStock') ?? ''),
        }, signal)
        if (signal.aborted) return
        setRecords(current => (selected ? (current ?? []).map(item => item.ingredientId === saved.ingredientId ? saved : item) : [...(current ?? []), saved])
          .sort((a, b) => a.name.localeCompare(b.name)))
        setNotice('Ingredient saved.')
      }}>
      <div className="field"><label htmlFor="ingredient-name">Name</label><input id="ingredient-name" name="name" required maxLength={150} defaultValue={selected?.name} /></div>
      <div className="field"><label htmlFor="ingredient-unit">Unit</label><select id="ingredient-unit" name="unitId" required defaultValue={selected?.unitId ?? ''}>
        <option value="">Choose a unit</option>{units?.map(unit => <option key={unit.unitId} value={unit.unitId}>{unit.name} ({unit.symbol})</option>)}
      </select></div>
      {unitError ? <p role="alert">Units could not be loaded. <button className="link-button" type="button" onClick={() => { setUnitError(false); setUnitAttempt(attempt => attempt + 1) }}>Try again</button></p>
        : !units ? <p role="status">Loading units…</p> : units.length === 0 && <p>No units are configured.</p>}
      <div className="field"><label htmlFor="ingredient-minimum">Minimum stock</label><input id="ingredient-minimum" name="minimumStock" type="number" min="0" max="99999999999.999" step="0.001" required defaultValue={selected?.minimumStock ?? '0'} /></div>
      <div className="field"><label htmlFor="ingredient-target">Target stock</label><input id="ingredient-target" name="targetStock" type="number" min="0" max="99999999999.999" step="0.001" required defaultValue={selected?.targetStock ?? '0'} /></div>
    </RecordDialog>}
  </section>
}
