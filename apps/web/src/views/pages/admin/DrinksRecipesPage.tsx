import { useState } from 'react'
import type { Membership } from '../../../models/auth'
import type { Ingredient } from '../../../models/inventory'
import type { Drink, DrinkVariant, RecipeItem } from '../../../models/menu'
import { listIngredients } from '../../../services/inventory'
import { addVariant, archiveDrink, archiveVariant, editVariant, listDrinks, saveDrink, saveRecipe } from '../../../services/menu'
import RecordDialog from '../../components/RecordDialog'
import useShopList from '../../components/useShopList'

type Editor =
  | { mode: 'drink'; drink?: Drink }
  | { mode: 'variant'; drink: Drink; variant?: DrinkVariant }
  | { mode: 'recipe'; drink: Drink; variant: DrinkVariant }
  | { mode: 'archiveDrink'; drink: Drink }
  | { mode: 'archiveVariant'; drink: Drink; variant: DrinkVariant }

function RecipeGrid({ items, ingredients }: { items: RecipeItem[]; ingredients: Ingredient[] }) {
  const [rows, setRows] = useState(() => items.map((item, id) => ({ id, ingredientId: item.ingredientId, quantity: item.quantityRequired })))
  const [nextId, setNextId] = useState(items.length)

  return <div>
    {rows.length === 0 && <p className="field-hint">Add an ingredient before making this size available for sale.</p>}
    {rows.map(row => {
      const ingredient = ingredients.find(item => item.ingredientId === row.ingredientId)
      return <div className="recipe-editor-row" key={row.id}>
        <div className="field"><label htmlFor={`recipe-ingredient-${row.id}`}>Ingredient</label><select id={`recipe-ingredient-${row.id}`} name="ingredientId" value={row.ingredientId} required
          onChange={event => setRows(current => current.map(item => item.id === row.id ? { ...item, ingredientId: event.target.value } : item))}>
          <option value="">Choose ingredient</option>
          {ingredients.filter(item => item.isActive || item.ingredientId === row.ingredientId).map(item => <option key={item.ingredientId} value={item.ingredientId} disabled={rows.some(other => other.id !== row.id && other.ingredientId === item.ingredientId)}>{item.name}{!item.isActive && ' (archived)'}</option>)}
        </select></div>
        <div className="field"><label htmlFor={`recipe-quantity-${row.id}`}>Quantity {ingredient && `(${ingredient.unitSymbol})`}</label>
          <input id={`recipe-quantity-${row.id}`} name="quantityRequired" type="number" min="0.001" step="0.001" max="99999999999.999" defaultValue={row.quantity} required />
        </div>
        <button type="button" className="link-button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>Remove</button>
      </div>
    })}
    <button type="button" className="button button-secondary" disabled={rows.length >= ingredients.filter(item => item.isActive).length} onClick={() => {
      setRows(current => [...current, { id: nextId, ingredientId: '', quantity: '' }])
      setNextId(current => current + 1)
    }}>Add ingredient</button>
  </div>
}

export default function DrinksRecipesPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.permissions.includes('menu.manage') ? membership.shopId : undefined
  const { records, setRecords, error, retry } = useShopList(shopId, listDrinks)
  const ingredients = useShopList(shopId, listIngredients)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [notice, setNotice] = useState('')
  if (!shopId) return <p>You do not have access to this shop’s menu editor.</p>

  const categories = [...new Set(records?.map(drink => drink.category) ?? [])].sort((a, b) => a.localeCompare(b))
  const begin = (editor: Editor) => { setNotice(''); setEditor(editor) }
  const close = () => setEditor(null)
  const writeDrink = (replacement: Drink) => setRecords(current => {
    const next = current ?? []
    return next.some(drink => drink.drinkId === replacement.drinkId)
      ? next.map(drink => drink.drinkId === replacement.drinkId ? replacement : drink)
      : [...next, replacement]
  })
  const writeVariant = (drink: Drink, replacement: DrinkVariant) => writeDrink({ ...drink, variants: drink.variants.some(item => item.variantId === replacement.variantId)
    ? drink.variants.map(item => item.variantId === replacement.variantId ? replacement : item) : [...drink.variants, replacement] })

  return <section aria-labelledby="drinks-title">
    <h1 id="drinks-title">Drinks &amp; Recipes</h1>
    <p>Set prices by size and define the ingredients used for each size.</p>
    {notice && <p className="form-message" role="status">{notice}</p>}
    {error && <><p className="form-message" role="alert">{error}</p><button type="button" className="button button-secondary" onClick={retry}>Try again</button></>}
    {!records && !error && <p role="status">Loading drinks…</p>}
    {records && <>
      <button type="button" className="button" onClick={() => begin({ mode: 'drink' })}>Add drink</button>
      {records.length === 0 && <p>No drinks yet.</p>}
      {categories.map(category => <section className="drink-category" key={category} aria-label={category}>
        <h2>{category}</h2>
        {records.filter(drink => drink.category === category).map(drink => <article className="drink-editor" key={drink.drinkId}>
          <div className="record-actions drink-editor-heading">
            <h3>{drink.name}</h3><span>{drink.isActive ? 'Active' : 'Inactive'}</span>
            <button className="link-button" type="button" aria-label={`Edit ${drink.name}`} onClick={() => begin({ mode: 'drink', drink })}>Edit drink</button>
            {drink.isActive && <button className="link-button" type="button" aria-label={`Archive ${drink.name}`} onClick={() => begin({ mode: 'archiveDrink', drink })}>Archive</button>}
          </div>
          {drink.description && <p>{drink.description}</p>}
          {drink.variants.length === 0 ? <p>No sizes yet.</p> : <ul className="staff-list">
            {drink.variants.map(variant => <li key={variant.variantId}>
              <div><strong>{variant.name}</strong><p>{variant.sellingPrice} · {variant.isActive ? 'Active' : 'Inactive'} · {variant.recipeItems.length} recipe items</p></div>
              <div className="record-actions">
                <button className="link-button" type="button" aria-label={`Edit ${drink.name} ${variant.name}`} onClick={() => begin({ mode: 'variant', drink, variant })}>Edit size</button>
                <button className="link-button" type="button" aria-label={`Edit recipe for ${drink.name} ${variant.name}`} onClick={() => begin({ mode: 'recipe', drink, variant })}>Recipe</button>
                {variant.isActive && <button className="link-button" type="button" aria-label={`Archive ${drink.name} ${variant.name}`} onClick={() => begin({ mode: 'archiveVariant', drink, variant })}>Archive</button>}
              </div>
            </li>)}
          </ul>}
          <button type="button" className="button button-secondary" onClick={() => begin({ mode: 'variant', drink })}>Add size</button>
        </article>)}
      </section>)}
    </>}
    {editor?.mode === 'drink' && <RecordDialog title={editor.drink ? 'Edit drink' : 'Add drink'} submitLabel="Save drink" onClose={close}
      onSubmit={async (fields, signal) => {
        const saved = await saveDrink(shopId, editor.drink?.drinkId, {
          name: String(fields.get('name') ?? '').trim(),
          description: String(fields.get('description') ?? '').trim() || null,
          imagePath: String(fields.get('imagePath') ?? '').trim() || null,
          category: String(fields.get('category') ?? '').trim(),
          isActive: fields.has('isActive'),
        }, signal)
        if (!signal.aborted) { writeDrink(saved); setNotice('Drink saved.') }
      }}>
      <div className="field"><label htmlFor="drink-name">Name</label><input id="drink-name" name="name" maxLength={150} defaultValue={editor.drink?.name} required /></div>
      <div className="field"><label htmlFor="drink-description">Description</label><textarea id="drink-description" name="description" rows={3} maxLength={1000} defaultValue={editor.drink?.description ?? ''} /></div>
      <div className="field"><label htmlFor="drink-image">Image path (optional)</label><input id="drink-image" name="imagePath" maxLength={150} placeholder="/drink-images/drink.jpg" defaultValue={editor.drink?.imagePath ?? ""} /><p className="field-hint">Use an existing local image. Leave empty for no image.</p></div>
      <div className="field"><label htmlFor="drink-category">Category</label><input id="drink-category" name="category" maxLength={100} defaultValue={editor.drink?.category} required /></div>
      <label className="record-checkbox"><input name="isActive" type="checkbox" defaultChecked={editor.drink?.isActive ?? true} /> Active</label>
    </RecordDialog>}
    {editor?.mode === 'variant' && <RecordDialog title={editor.variant ? 'Edit size' : 'Add size'} submitLabel="Save size" onClose={close}
      onSubmit={async (fields, signal) => {
        const body = { name: String(fields.get('name') ?? '').trim(), sellingPrice: String(fields.get('sellingPrice') ?? '') }
        const saved = editor.variant
          ? await editVariant(shopId, editor.drink.drinkId, editor.variant.variantId, { ...body, isActive: fields.has('isActive') }, signal)
          : await addVariant(shopId, editor.drink.drinkId, body, signal)
        if (!signal.aborted) { writeVariant(editor.drink, saved); setNotice('Size saved.') }
      }}>
      <div className="field"><label htmlFor="variant-name">Size name</label><input id="variant-name" name="name" maxLength={100} defaultValue={editor.variant?.name} required /></div>
      <div className="field"><label htmlFor="variant-price">Price in shop currency</label><input id="variant-price" name="sellingPrice" type="number" min="0" max="9999999999.99" step="0.01" defaultValue={editor.variant?.sellingPrice} required /></div>
      {editor.variant && editor.variant.recipeItems.length > 0
        ? <label className="record-checkbox"><input name="isActive" type="checkbox" defaultChecked={editor.variant.isActive} /> Active for sale</label>
        : <p className="field-hint">Add a recipe before activating this size.</p>}
    </RecordDialog>}
    {editor?.mode === 'recipe' && <RecordDialog title={`Recipe for ${editor.drink.name} (${editor.variant.name})`} submitLabel="Save recipe" onClose={close}
      disabled={!ingredients.records} onSubmit={async (fields, signal) => {
        const quantities = fields.getAll('quantityRequired')
        const items = fields.getAll('ingredientId').map((ingredientId, index) => ({ ingredientId: String(ingredientId), quantityRequired: String(quantities[index] ?? '') }))
        const saved = await saveRecipe(shopId, editor.drink.drinkId, editor.variant.variantId, items, signal)
        if (!signal.aborted) { writeVariant(editor.drink, saved); setNotice('Recipe saved.') }
      }}>
      {ingredients.records ? <RecipeGrid items={editor.variant.recipeItems} ingredients={ingredients.records} /> : ingredients.error
        ? <p role="alert">{ingredients.error} <button type="button" className="link-button" onClick={ingredients.retry}>Try again</button></p>
        : <p role="status">Loading ingredients…</p>}
    </RecordDialog>}
    {editor && (editor.mode === 'archiveDrink' || editor.mode === 'archiveVariant') && <RecordDialog
      title={`Archive ${editor.mode === 'archiveDrink' ? editor.drink.name : editor.variant.name}?`} submitLabel="Archive" onClose={close}
      onSubmit={async (_, signal) => {
        if (editor.mode === 'archiveDrink') {
          await archiveDrink(shopId, editor.drink.drinkId, signal)
          if (!signal.aborted) writeDrink({ ...editor.drink, isActive: false })
        } else {
          await archiveVariant(shopId, editor.drink.drinkId, editor.variant.variantId, signal)
          if (!signal.aborted) writeVariant(editor.drink, { ...editor.variant, isActive: false })
        }
        if (!signal.aborted) setNotice('Archived.')
      }}><p>This removes it from sale and keeps existing records.</p></RecordDialog>}
  </section>
}
