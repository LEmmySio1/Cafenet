import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { requireRouteShop } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { sendJson } from '../../http/json.js'
import { notificationInbox, readNotification } from '../models/notifications.js'
import { checkStockAlerts } from '../services/expiry.js'

type Params = Readonly<Record<string, string>>

export async function getNotifications(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'notifications.view')
  sendJson(response, 200, await notificationInbox(shopId, principal.userId))
}

export async function patchNotificationRead(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'notifications.view')
  const id = params.notificationId ?? ''
  if (!isDatabaseId(id) || !await readNotification(shopId, principal.userId, id)) throw new HttpError(404, 'Notification not found.')
  response.writeHead(204).end()
}

export async function postAlertCheck(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'inventory.adjust')
  await checkStockAlerts(shopId, principal.userId)
  response.writeHead(204).end()
}
