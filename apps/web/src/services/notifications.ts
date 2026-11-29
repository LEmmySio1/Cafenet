import type { NotificationFeed } from '../models/notifications'
import { apiRequest } from './api'

const path = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/notifications`

export const getNotifications = (shopId: string, signal: AbortSignal) => apiRequest<NotificationFeed>(path(shopId), { signal })
export const markNotificationRead = (shopId: string, notificationId: string, signal: AbortSignal) =>
  apiRequest<void>(`${path(shopId)}/${encodeURIComponent(notificationId)}/read`, { method: 'PATCH', signal })
export const checkNotifications = (shopId: string, signal: AbortSignal) =>
  apiRequest<void>(`${path(shopId)}/check`, { method: 'POST', signal })
