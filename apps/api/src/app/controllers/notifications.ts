import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { requireRouteShop } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { sendJson } from '../../http/json.js'
import { notificationInbox, readNotification } from '../models/notifications.js'
import { readPage } from './validation.js'
import { checkStockAlerts, confirmDisposal } from '../services/expiry.js'

type Params = Readonly<Record<string, string>>

export async function getNotifications(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'notifications.view')
  const query = new URL(request.url ?? '/', 'http://localhost').searchParams
  const page = readPage(query.get('page'), 1, 1_000_000)
  sendJson(response, 200, await notificationInbox(shopId, principal.userId, page, query.get('unread') === 'true'))
}

export async function patchNotificationRead(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'notifications.view')
  const id = params.notificationId ?? ''
  if (!isDatabaseId(id) || !await readNotification(shopId, principal.userId, id)) throw new HttpError(404, 'Notification not found.')
  response.writeHead(204).end()
}

export async function patchExpiryDisposal(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'inventory.adjust')
  const id = params.notificationId ?? ''
  if (!isDatabaseId(id) || !await confirmDisposal(shopId, principal.userId, id)) {
    throw new HttpError(404, 'Open expiry notification not found. Refresh notifications.')
  }
  response.writeHead(204).end()
}

export async function postAlertCheck(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const shopId = await requireRouteShop(principal.userId, params, 'inventory.adjust')
  await checkStockAlerts(shopId, principal.userId)
  response.writeHead(204).end()
}
