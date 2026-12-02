import { useRef, useState } from 'react'
import { ApiError } from '../../services/api'

// crypto.randomUUID needs a secure context; counters on a plain-HTTP LAN would otherwise never submit.
function newOperationId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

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
    const id = previous ?? newOperationId()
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
