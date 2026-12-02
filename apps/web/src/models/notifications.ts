export type Notification = { notificationId: string; type: string; title: string; message: string; createdAt: string; resolvedAt: string | null; readAt: string | null; disposalConfirmedAt: string | null }
export type NotificationFeed = { notifications: Notification[]; criticalCount: number; warningCount: number }
