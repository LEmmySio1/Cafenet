import { useEffect, useState } from 'react'
import type { Membership } from '../../../models/auth'
import type { RestockBatch } from '../../../models/restocks'
import { ApiError } from '../../../services/api'
import { listIngredients } from '../../../services/inventory'
import { recordAdjustment, recordWaste } from '../../../services/movements'
import { listBatches } from '../../../services/restocks'
import PendingStockNotice from '../../components/PendingStockNotice'
import RecordDialog from '../../components/RecordDialog'
import usePendingOperation from '../../components/usePendingOperation'
import useShopList from '../../components/useShopList'

export default function AdjustmentsWastePage({ membership, currentUserId }: { membership?: Membership; currentUserId?: string }) {
  const canWaste = membership?.permissions.includes('inventory.recordWaste') ?? false
  const canAdjust = membership?.permissions.includes('inventory.adjust') ?? false
  const shopId = canWaste || canAdjust ? membership?.shopId : undefined
  const { records, error, retry } = useShopList(shopId, listIngredients)
  const adjustment = usePendingOperation('adjustment', canAdjust ? shopId : undefined, currentUserId)
  const waste = usePendingOperation('waste', shopId, currentUserId)
  const [mode, setMode] = useState<'waste' | 'adjustment' | null>(null)
  const [ingredientId, setIngredientId] = useState('')
  const [batch, setBatch] = useState<string | null>(null)
  const [batches, setBatches] = useState<RestockBatch[] | null>(null)
  const [batchError, setBatchError] = useState('')
  const [batchAttempt, setBatchAttempt] = useState(0)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (mode !== 'adjustment' || !shopId || !ingredientId) return
    const request = new AbortController()
    void listBatches(shopId, ingredientId, request.signal).then(result => {
      if (!request.signal.aborted) setBatches(result)
    }).catch(caught => {
      if (!request.signal.aborted) setBatchError(caught instanceof ApiError ? caught.message : 'Could not load batches.')
    })
    return () => request.abort()
  }, [mode, shopId, ingredientId, batchAttempt])

  if (!shopId) return <p>You do not have permission to record inventory changes.</p>

  const open = (next: 'waste' | 'adjustment') => {
    setNotice('')
    setIngredientId('')
    setBatch(null)
    setBatches(null)
    setBatchError('')
    setMode(next)
  }
  const active = records?.filter(item => item.isActive) ?? []
  const choices = mode === 'waste' ? active : (records ?? [])
  const unit = records?.find(item => item.ingredientId === ingredientId)?.unitSymbol
  const batchInfo = batches?.find(item => item.batchId === batch)
  return <section aria-labelledby="adjustments-title">
    <h1 id="adjustments-title">{canAdjust ? 'Adjustments & Waste' : 'Record waste'}</h1>
    <p>{canAdjust ? 'Record waste or correct the remaining stock in a specific batch.' : 'Record the ingredients lost to spillage or spoilage.'}</p>
    {canWaste && waste.pending && !mode && <PendingStockNotice entry="waste entry" onClear={waste.clearAfterReview}>
      <a className="button button-secondary" href="#/app/ingredient-logs">Check Ingredient Logs</a>
    </PendingStockNotice>}
    {canAdjust && adjustment.pending && !mode && <PendingStockNotice entry="batch adjustment" onClear={adjustment.clearAfterReview}>
      <a className="button button-secondary" href="#/app/ingredient-logs">Check Ingredient Logs</a>
    </PendingStockNotice>}
    {notice && <p role="status" className="form-message">{notice}</p>}
    {error && <><p role="alert" className="form-message">{error}</p><button type="button" className="button button-secondary" onClick={retry}>Try again</button></>}
    {!records && !error && <p role="status">Loading ingredients…</p>}
    {records && <div className="record-actions">
      {canWaste && <button type="button" className="button" disabled={active.length === 0} onClick={() => open('waste')}>Record waste</button>}
      {canAdjust && <button type="button" className="button button-secondary" disabled={records.length === 0} onClick={() => open('adjustment')}>Adjust a batch</button>}
      {(canAdjust ? records.length === 0 : active.length === 0) && <p>No ingredients are available.</p>}
    </div>}
    {mode && <RecordDialog title={mode === 'waste' ? 'Record waste' : 'Adjust a batch'} submitLabel={mode === 'waste' ? 'Save waste' : 'Save adjustment'}
      onClose={() => setMode(null)} disabled={!ingredientId || (mode === 'adjustment' && !batch)}
      onSubmit={async (fields, signal) => {
        const quantity = String(fields.get('quantity') ?? '')
        const reason = String(fields.get('reason') ?? '').trim()
        if (!reason) throw new Error('Enter a reason for this change.')
        if (mode === 'waste') {
          try {
            await waste.submit(operationId => recordWaste(shopId, { operationId, ingredientId, quantity, type: fields.get('type') === 'SPOILAGE' ? 'SPOILAGE' : 'SPILLAGE', reason }, signal))
          } catch (error) {
            if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) {
              throw new Error('Waste could not be confirmed. Retry with the same details or check Ingredient History.')
            }
            throw error
          }
        } else if (batch) {
          if (!/[1-9]/.test(quantity)) throw new Error('Enter an adjustment above or below zero.')
          await adjustment.submit(operationId => recordAdjustment(shopId, { operationId, batchId: batch, quantityChange: quantity, reason }, signal))
        }
        if (!signal.aborted) setNotice(mode === 'waste' ? 'Waste recorded.' : 'Batch adjustment recorded.')
      }}>
      <div className="field"><label htmlFor="movement-ingredient">Ingredient</label>
        <select id="movement-ingredient" value={ingredientId} required onChange={event => {
          setIngredientId(event.target.value)
          setBatch(null)
          setBatches(null)
          setBatchError('')
        }}><option value="">Choose an ingredient</option>{choices.map(item => <option key={item.ingredientId} value={item.ingredientId}>{item.name}{!item.isActive && ' (archived)'}</option>)}</select>
      </div>
      {mode === 'waste'
        ? <div className="field"><label htmlFor="movement-type">Waste type</label><select name="type" id="movement-type"><option value="SPILLAGE">Spillage</option><option value="SPOILAGE">Spoilage</option></select></div>
        : <div className="field"><label htmlFor="movement-batch">Batch</label>
            <select id="movement-batch" value={batch ?? ''} disabled={!batches?.length} required onChange={event => setBatch(event.target.value || null)}>
              <option value="">Choose a batch</option>{batches?.map(item => <option key={item.batchId} value={item.batchId}>{item.batchCode} · Expires {item.expiryDate}</option>)}
            </select>
            {batchInfo && <p className="field-hint">{batchInfo.quantityRemaining} {unit} remaining of {batchInfo.quantityReceived} {unit} received.</p>}
            {batchError && <p role="alert">{batchError} <button type="button" className="link-button" onClick={() => { setBatchError(''); setBatchAttempt(current => current + 1) }}>Try again</button></p>}
            {ingredientId && !batches && !batchError && <p role="status">Loading batches…</p>}
            {batches?.length === 0 && <p>No batches recorded for this ingredient.</p>}
          </div>}
      <div className="field"><label htmlFor="movement-quantity">{mode === 'waste' ? 'Quantity lost' : 'Quantity change'}{unit && ` (${unit})`}</label>
        <input id="movement-quantity" type="number" name="quantity" step="0.001" min={mode === 'waste' ? '0.001' : undefined} required />
        {mode === 'adjustment' && <p className="field-hint">Use a negative quantity to remove stock and a positive quantity to add it back.</p>}
      </div>
      <div className="field"><label htmlFor="movement-reason">Reason</label><textarea id="movement-reason" name="reason" rows={3} maxLength={1000} required /></div>
    </RecordDialog>}
  </section>
}
