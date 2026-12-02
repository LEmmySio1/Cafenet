import type { NotificationFeed } from '../models/notifications'
import { apiRequest } from './api'

const path = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/notifications`

export const getNotifications = (shopId: string, signal: AbortSignal, page: number, unreadOnly: boolean) =>
  apiRequest<NotificationFeed>(`${path(shopId)}?page=${page}&unread=${unreadOnly}`, { signal })
export const markNotificationRead = (shopId: string, notificationId: string, signal: AbortSignal) =>
  apiRequest<void>(`${path(shopId)}/${encodeURIComponent(notificationId)}/read`, { method: 'PATCH', signal })
export const confirmNotificationDisposal = (shopId: string, notificationId: string, signal: AbortSignal) =>
  apiRequest<void>(`${path(shopId)}/${encodeURIComponent(notificationId)}/disposal`, { method: 'PATCH', signal })
export const checkNotifications = (shopId: string, signal: AbortSignal) =>
  apiRequest<void>(`${path(shopId)}/check`, { method: 'POST', signal })
