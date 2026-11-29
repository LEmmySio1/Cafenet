import { useEffect, useState } from 'react'
import type { Ingredient } from '../../models/inventory'
import type { RestockBatch } from '../../models/restocks'
import { ApiError } from '../../services/api'
import { listBatches } from '../../services/restocks'
import ModalDialog from './ModalDialog'

export default function IngredientBatches({ shopId, ingredient, onClose }: { shopId: string; ingredient: Ingredient; onClose: () => void }) {
  const [batches, setBatches] = useState<RestockBatch[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const { ingredientId } = ingredient
  useEffect(() => {
    const request = new AbortController()
    void listBatches(shopId, ingredientId, request.signal).then(result => {
      if (!request.signal.aborted) setBatches(result)
    }).catch(caught => {
      if (!request.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'The batches could not be loaded.')
    })
    return () => request.abort()
  }, [shopId, ingredientId, attempt])

  return <ModalDialog title={`Batches for ${ingredient.name}`} onClose={onClose}>
    {error && <><p className="form-message" role="alert">{error}</p><button type="button" className="link-button" onClick={() => { setError(''); setAttempt(current => current + 1) }}>Try again</button></>}
    {!batches && !error && <p role="status">Loading batches…</p>}
    {batches && (batches.length === 0 ? <p>No batches recorded.</p> : <ul className="staff-list">
      {batches.map(batch => <li key={batch.batchId}>
        <div><strong>{batch.batchCode}</strong><p>{batch.quantityRemaining} {ingredient.unitSymbol} remaining of {batch.quantityReceived} {ingredient.unitSymbol} received</p>
        <p>Expires <time dateTime={batch.expiryDate}>{batch.expiryDate}</time></p></div>
      </li>)}
    </ul>)}
    <button type="button" className="button button-secondary" onClick={onClose}>Close</button>
  </ModalDialog>
}
