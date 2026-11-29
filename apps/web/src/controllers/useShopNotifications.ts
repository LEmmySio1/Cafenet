import { useEffect, useState } from 'react'
import type { NotificationFeed } from '../models/notifications'
import { ApiError } from '../services/api'
import { getNotifications } from '../services/notifications'

export type ShopNotifications = { data: NotificationFeed | null; error: string; reload: () => void }

export default function useShopNotifications(shopId?: string): ShopNotifications {
  const [last, setLast] = useState<{ shopId: string; data: NotificationFeed | null; error: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!shopId) return
    let current: AbortController | undefined
    const load = () => {
      current?.abort()
      const request = new AbortController()
      current = request
      void getNotifications(shopId, request.signal).then(data => {
        if (!request.signal.aborted) setLast({ shopId, data, error: '' })
      }).catch(caught => {
        if (!request.signal.aborted) setLast(previous => ({
          shopId,
          data: previous?.shopId === shopId ? previous.data : null,
          error: caught instanceof ApiError ? caught.message : 'Notifications could not be loaded.',
        }))
      })
    }
    load()
    const timer = window.setInterval(load, 60_000)
    return () => { window.clearInterval(timer); current?.abort() }
  }, [shopId, attempt])

  return {
    data: last?.shopId === shopId ? last?.data ?? null : null,
    error: last?.shopId === shopId ? last?.error ?? '' : '',
    reload: () => setAttempt(current => current + 1),
  }
}
