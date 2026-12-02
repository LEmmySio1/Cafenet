import type { PoolClient } from 'pg'
import { canPerform, shopRoles, type ShopPermission } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'

type AlertType = 'LOW_STOCK' | 'OUT_OF_STOCK' | 'EXPIRING' | 'EXPIRED'
type NotificationInput = {
  type: 'RESTOCK_REQUEST' | 'RESTOCK_RECEIVED' | AlertType | 'SPOILAGE'
  title: string; message: string; ingredientId?: string; batchId?: string
}
type StockAlert = NotificationInput & { type: AlertType; ingredientId: string }

async function assignRecipients(client: PoolClient, shopId: string, permission: ShopPermission, ids: string[]): Promise<void> {
  if (!ids.length) return
  await client.query(`
    INSERT INTO notification_recipients (shop_id, notification_id, user_id)
    SELECT $1, notice.notification_id, m.user_id
    FROM unnest($2::bigint[]) AS notice(notification_id)
    CROSS JOIN shop_memberships m JOIN users u ON u.user_id = m.user_id
    WHERE m.shop_id = $1 AND m.status = 'ACTIVE' AND u.is_active AND m.role = ANY($3::varchar[])`,
    [shopId, ids, shopRoles.filter(role => canPerform(role, permission))])
}

export async function createShopNotification(
  client: PoolClient, shopId: string, permission: ShopPermission, notification: NotificationInput,
): Promise<void> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO notifications (shop_id, type, title, message, ingredient_id, batch_id)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING notification_id::text AS id`,
    [shopId, notification.type, notification.title, notification.message, notification.ingredientId ?? null, notification.batchId ?? null])
  await assignRecipients(client, shopId, permission, [rows[0]!.id])
}

export async function synchronizeStockAlerts(client: PoolClient, shopId: string, alerts: StockAlert[]): Promise<void> {
  const { rows } = await client.query<{ id: string }>(`
    WITH desired AS (
      SELECT * FROM unnest($2::varchar[], $3::bigint[], $4::bigint[], $5::varchar[], $6::text[])
        AS input(type, ingredient_id, batch_id, title, message)
    ), resolved AS (
      UPDATE notifications n SET resolved_at = clock_timestamp()
      WHERE n.shop_id = $1 AND n.resolved_at IS NULL
        AND n.type IN ('LOW_STOCK','OUT_OF_STOCK','EXPIRING')
        AND NOT EXISTS (
          SELECT 1 FROM desired d WHERE d.type = n.type
            AND d.ingredient_id IS NOT DISTINCT FROM n.ingredient_id AND d.batch_id IS NOT DISTINCT FROM n.batch_id
        )
    )
    INSERT INTO notifications (shop_id,type,ingredient_id,batch_id,title,message)
    SELECT $1,type,ingredient_id,batch_id,title,message FROM desired
    ON CONFLICT (shop_id,type,ingredient_id,batch_id)
      WHERE resolved_at IS NULL AND type IN ('LOW_STOCK','OUT_OF_STOCK','EXPIRING','EXPIRED')
    DO NOTHING RETURNING notification_id::text AS id`,
    [shopId, alerts.map(a => a.type), alerts.map(a => a.ingredientId), alerts.map(a => a.batchId ?? null),
      alerts.map(a => a.title), alerts.map(a => a.message)])
  await assignRecipients(client, shopId, 'notifications.view', rows.map(row => row.id))
}

export async function notificationInbox(shopId: string, userId: string, page: number, unreadOnly: boolean) {
  const { rows } = await pool.query<{ notifications: object[]; criticalCount: number; warningCount: number }>(`
    WITH inbox AS (
      SELECT n.notification_id, n.type, n.title, n.message, n.created_at, n.resolved_at, n.disposal_confirmed_at, r.read_at
      FROM notification_recipients r
      JOIN notifications n ON n.shop_id = r.shop_id AND n.notification_id = r.notification_id
      WHERE r.shop_id = $1 AND r.user_id = $2
    ), page AS (
      SELECT * FROM inbox WHERE NOT $4::boolean OR read_at IS NULL
      ORDER BY created_at DESC, notification_id DESC LIMIT 25 OFFSET $3
    )
    SELECT COUNT(*) FILTER (WHERE n.resolved_at IS NULL AND n.type IN ('EXPIRED','OUT_OF_STOCK'))::integer AS "criticalCount",
      COUNT(*) FILTER (WHERE n.resolved_at IS NULL AND n.type IN ('LOW_STOCK','EXPIRING'))::integer AS "warningCount",
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('notificationId', p.notification_id::text, 'type', p.type,
        'title', p.title, 'message', p.message, 'createdAt', p.created_at, 'resolvedAt', p.resolved_at,
        'readAt', p.read_at, 'disposalConfirmedAt', p.disposal_confirmed_at)
        ORDER BY p.created_at DESC, p.notification_id DESC), '[]'::jsonb) FROM page p) AS notifications
    FROM inbox n`, [shopId, userId, (page - 1) * 25, unreadOnly])
  return rows[0]!
}

export async function resolveExpiredNotification(client: PoolClient, shopId: string, id: string) {
  const { rows } = await client.query<{ confirmedAt: Date }>(
    `UPDATE notifications SET resolved_at = statement_timestamp(), disposal_confirmed_at = statement_timestamp()
     WHERE shop_id = $1 AND notification_id = $2 AND type = 'EXPIRED' AND batch_id IS NOT NULL AND resolved_at IS NULL
     RETURNING disposal_confirmed_at AS "confirmedAt"`, [shopId, id],
  )
  return rows[0]?.confirmedAt
}

export async function readNotification(shopId: string, userId: string, notificationId: string): Promise<boolean> {
  const { rowCount } = await pool.query(`
    UPDATE notification_recipients SET read_at = COALESCE(read_at, clock_timestamp())
    WHERE shop_id = $1 AND user_id = $2 AND notification_id = $3`, [shopId, userId, notificationId])
  return rowCount === 1
}
