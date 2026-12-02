import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { authenticate } from './auth/sessions.js'
import { HttpError } from './http/errors.js'
import { sendJson } from './http/json.js'
import { routes, type Route } from './routes.js'
function matchPath(pattern: string, path: string): Record<string, string> | null {
  if (pattern === path && !pattern.includes(':')) return {}
  const segments = path.split('/')
  const expected = pattern.split('/')
  if (segments.length !== expected.length) return null
  const params: Record<string, string> = {}
  for (const [index, part] of expected.entries()) {
    const segment = segments[index]!
    if (part.startsWith(':') && segment) params[part.slice(1)] = segment
    else if (part !== segment) return null
  }
  return params
}

export function createApp(routeList: readonly Route[] = routes, identify = authenticate) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const requestId = randomUUID()
    response.setHeader('x-request-id', requestId)
    response.setHeader('x-content-type-options', 'nosniff')
    response.setHeader('cache-control', 'no-store')
    let route: Route | undefined
    try {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname
      let params: Record<string, string> | null = null
      route = routeList.find(item => item.method === request.method && (params = matchPath(item.path, path)) !== null)
      if (!route) throw new HttpError(404, 'Not found')
      const principal = route.access === 'public' ? null : await identify(request.headers.authorization)
      if (route.access !== 'public') {
        if (!principal) throw new HttpError(401, 'Authentication required')
        if (route.access !== 'authenticated' && !route.access.includes(principal.role)) throw new HttpError(403, 'Access denied')
      }
      await route.handle(request, response, principal, params ?? {})
    } catch (error) {
      if (response.headersSent) { response.destroy(); return }
      if (error instanceof HttpError) {
        for (const [name, value] of Object.entries(error.headers ?? {})) response.setHeader(name, value)
        sendJson(response, error.status, { message: error.message, requestId })
      }
      else {
        const code = error instanceof Error && 'code' in error ? error.code : undefined
        const category = typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : 'unexpected'
        console.error(JSON.stringify({ event: 'request-error', requestId, route: route?.path, method: route?.method, category }))
        sendJson(response, 500, { message: 'Internal server error', requestId })
      }
    }
  }
}
