import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal, Role } from './auth/roles.js'
import { sendJson } from './http/json.js'
import { login, logout, me } from './app/controllers/auth.js'
export type Route = {
  method: string
  path: string
  // 'authenticated' admits any active session; shop permissions are checked against memberships in the handler.
  access: 'public' | 'authenticated' | readonly Role[]
  handle: (request: IncomingMessage, response: ServerResponse, principal: Principal | null) => void | Promise<void>
}
export const routes: readonly Route[] = [
  { method: 'GET', path: '/health', access: 'public', handle: (_request, response) => sendJson(response, 200, { status: 'ok' }) },
  { method: 'POST', path: '/auth/login', access: 'public', handle: login },
  { method: 'POST', path: '/auth/logout', access: 'authenticated', handle: logout },
  { method: 'GET', path: '/me', access: 'authenticated', handle: me },
]
