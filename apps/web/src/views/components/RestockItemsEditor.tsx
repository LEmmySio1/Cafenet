import { useState } from 'react'
import type { Ingredient } from '../../models/inventory'

export default function RestockItemsEditor({ ingredients, receiving = false }: { ingredients: Ingredient[]; receiving?: boolean }) {
  const [rows, setRows] = useState([{ id: 0, ingredientId: '' }])
  const [nextRow, setNextRow] = useState(1)
  const [search, setSearch] = useState('')
  const choices = ingredients.filter(item => item.isActive).filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()))

  return <div className="restock-editor">
    <h3>Ingredients</h3>
    {ingredients.length > 0 && <div className="field"><label htmlFor="restock-ingredient-search">Search ingredients</label><input id="restock-ingredient-search" type="search" value={search} onChange={event => setSearch(event.target.value)} /></div>}
    {rows.map((row, index) => {
      const current = ingredients.find(item => item.ingredientId === row.ingredientId)
      return <section className="restock-row" key={row.id} aria-label={`Ingredient item ${index + 1}`}>
        <div className="field"><label htmlFor={`restock-ingredient-${row.id}`}>Ingredient</label>
          <select id={`restock-ingredient-${row.id}`} name="ingredientId" required value={row.ingredientId} onChange={event => {
            setRows(items => items.map(item => item.id === row.id ? { ...item, ingredientId: event.target.value } : item))
          }}>
            <option value="">Choose an ingredient</option>
            {current && !choices.some(item => item.ingredientId === current.ingredientId) && <option value={current.ingredientId}>{current.name}</option>}
            {choices.map(item => <option key={item.ingredientId} value={item.ingredientId}
              disabled={!receiving && rows.some(other => other.id !== row.id && other.ingredientId === item.ingredientId)}>{item.name}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor={`restock-quantity-${row.id}`}>Quantity {current && `(${current.unitSymbol})`}</label>
          <input id={`restock-quantity-${row.id}`} name="quantity" type="number" min="0.001" step="0.001" max="99999999999.999" required /></div>
        {receiving && <>
          <div className="field"><label htmlFor={`restock-cost-${row.id}`}>Unit cost in shop currency</label><input id={`restock-cost-${row.id}`} name="unitCost" type="number" min="0" step="0.0001" max="9999999999.9999" required /></div>
          <div className="field"><label htmlFor={`restock-expiry-${row.id}`}>Expiry date</label><input id={`restock-expiry-${row.id}`} type="date" name="expiryDate" required /></div>
          <div className="field"><label htmlFor={`restock-batch-${row.id}`}>Batch code (optional)</label><input id={`restock-batch-${row.id}`} name="batchCode" maxLength={100} /></div>
        </>}
        {rows.length > 1 && <button type="button" className="link-button" aria-label={`Remove ingredient item ${index + 1}`} onClick={() =>
          setRows(items => items.filter(item => item.id !== row.id))}>Remove item</button>}
      </section>
    })}
    <button type="button" className="button button-secondary" disabled={rows.length >= 100 || (!receiving && rows.length >= ingredients.filter(item => item.isActive).length)}
      onClick={() => { setRows(items => [...items, { id: nextRow, ingredientId: '' }]); setNextRow(value => value + 1) }}>Add item</button>
  </div>
}
