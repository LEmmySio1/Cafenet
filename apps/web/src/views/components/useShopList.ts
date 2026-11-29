import { useEffect, useState } from 'react'
import { ApiError } from '../../services/api'

export default function useShopList<T>(shopId: string | undefined, load: (shopId: string, signal: AbortSignal) => Promise<T[]>) {
  const [records, setRecords] = useState<T[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!shopId) return
    const controller = new AbortController()
    void load(shopId, controller.signal).then(result => {
      if (!controller.signal.aborted) setRecords(result)
    }).catch(caught => {
      if (!controller.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'The list could not be loaded.')
    })
    return () => controller.abort()
  }, [shopId, load, attempt])

  const retry = () => {
    setError('')
    setRecords(null)
    setAttempt(previous => previous + 1)
  }

  return { records, setRecords, error, retry }
}
