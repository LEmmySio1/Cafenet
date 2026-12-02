import { useEffect, useState } from 'react'
import type { NotificationFeed } from '../models/notifications'
import { ApiError } from '../services/api'
import { getNotifications } from '../services/notifications'

export type ShopNotifications = { data: NotificationFeed | null; pageReady: boolean; error: string; reload: () => void; page: number; unreadOnly: boolean; setPage: (page: number) => void; setUnreadOnly: (value: boolean) => void }

export default function useShopNotifications(shopId?: string): ShopNotifications {
  const [last, setLast] = useState<{ shopId: string; page: number; unreadOnly: boolean; data: NotificationFeed | null; error: string }>()
  const [attempt, setAttempt] = useState(0)
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  useEffect(() => {
    if (!shopId) return
    let current: AbortController | undefined
    const load = () => {
      current?.abort()
      const request = new AbortController()
      current = request
      void getNotifications(shopId, request.signal, page, unreadOnly).then(data => {
        if (!request.signal.aborted) setLast({ shopId, page, unreadOnly, data, error: '' })
      }).catch(caught => {
        if (!request.signal.aborted) setLast(previous => ({
          shopId, page: previous?.page ?? 0, unreadOnly: previous?.unreadOnly ?? false,
          data: previous?.shopId === shopId ? previous.data : null,
          error: caught instanceof ApiError ? caught.message : 'Notifications could not be loaded.',
        }))
      })
    }
    load()
    const timer = window.setInterval(load, 60_000)
    return () => { window.clearInterval(timer); current?.abort() }
  }, [shopId, attempt, page, unreadOnly])

  return {
    data: last?.shopId === shopId ? last?.data ?? null : null,
    error: last?.shopId === shopId ? last?.error ?? '' : '',
    pageReady: last?.shopId === shopId && last?.page === page && last?.unreadOnly === unreadOnly,
    page, unreadOnly, setPage,
    setUnreadOnly: value => { setUnreadOnly(value); setPage(1) },
    reload: () => setAttempt(current => current + 1),
  }
}
