import { useRef, useState } from 'react'
import { ApiError } from '../../services/api'

export default function usePendingOperation(kind: 'checkout' | 'waste' | 'restock' | 'adjustment', shopId?: string, userId?: string) {
  const storageKey = shopId && userId ? `cafenet-pending:${kind}:${shopId}:${userId}` : null
  const [pending, setPending] = useState<string | null>(() => {
    try { return storageKey ? sessionStorage.getItem(storageKey) : null }
    catch { return null }
  })
  const current = useRef(pending)

  function save(id: string | null) {
    current.current = id
    setPending(id)
    if (!storageKey) return
    try {
      if (id) sessionStorage.setItem(storageKey, id)
      else sessionStorage.removeItem(storageKey)
    } catch {
      // Continue with the in-memory key when browser storage is blocked.
    }
  }

  async function submit<T>(send: (id: string) => Promise<T>): Promise<T> {
    const previous = current.current
    const id = previous ?? crypto.randomUUID()
    save(id)
    try {
      const result = await send(id)
      save(null)
      return result
    } catch (error) {
      if (!previous && error instanceof ApiError && [400, 401, 403, 404, 409, 413, 415].includes(error.status)) {
        save(null)
      }
      throw error
    }
  }

  function clearAfterReview() {
    if (window.confirm('Have you checked the history and resolved the earlier submission? A new submission will use a new ID.')) {
      save(null)
    }
  }

  return { pending: pending !== null, submit, clearAfterReview }
}
