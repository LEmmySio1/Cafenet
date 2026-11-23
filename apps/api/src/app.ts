import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { authenticate } from './auth/sessions.js'
import { HttpError } from './http/errors.js'
import { sendJson } from './http/json.js'
import { routes, type Route } from './routes.js'
export function createApp(routeList: readonly Route[] = routes, identify = authenticate) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const requestId = randomUUID()
    response.setHeader('x-request-id', requestId)
    response.setHeader('x-content-type-options', 'nosniff')
    response.setHeader('cache-control', 'no-store')
    try {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname
      const route = routeList.find(item => item.method === request.method && item.path === path)
      if (!route) throw new HttpError(404, 'Not found')
      const principal = route.access === 'public' ? null : await identify(request.headers.authorization)
      if (route.access !== 'public') {
        if (!principal) throw new HttpError(401, 'Authentication required')
        if (route.access !== 'authenticated' && !route.access.includes(principal.role)) throw new HttpError(403, 'Access denied')
      }
      await route.handle(request, response, principal)
    } catch (error) {
      if (response.headersSent) { response.destroy(); return }
      if (error instanceof HttpError) sendJson(response, error.status, { message: error.message, requestId })
      else {
        console.error(`Unhandled request error: ${requestId}`)
        sendJson(response, 500, { message: 'Internal server error', requestId })
      }
    }
  }
}
