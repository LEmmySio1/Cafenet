import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { clearFailures, recordFailure, retryAfterSeconds } from '../../auth/loginLimiter.js'
import { hashPassword, verifyPassword } from '../../auth/passwords.js'
import type { Principal } from '../../auth/roles.js'
import { isShopRole, shopPermissions } from '../../auth/shopPermissions.js'
import { createSession, readBearerToken, revokeSession } from '../../auth/sessions.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { findAccountSummary, findActiveMemberships, findLoginAccount } from '../models/accounts.js'

// Unknown emails still run one scrypt comparison so response time does not reveal which accounts exist.
let decoyHash: Promise<string> | undefined
const decoy = () => (decoyHash ??= hashPassword(randomBytes(32).toString('hex')))

export function readCredentials(body: unknown): { email: string; password: string } {
  const invalid = new HttpError(400, 'Email and password are required')
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid
  const fields = body as Record<string, unknown>
  if (Object.keys(fields).some(key => key !== 'email' && key !== 'password')) throw invalid
  const { email, password } = fields
  if (typeof email !== 'string' || typeof password !== 'string') throw invalid
  const normalized = email.trim().toLowerCase()
  if (!normalized || normalized.length > 255 || !password || Buffer.byteLength(password) > 1024) throw invalid
  return { email: normalized, password }
}

export async function login(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const { email, password } = readCredentials(await readJson(request))
  const wait = retryAfterSeconds(email)
  if (wait > 0) {
    response.setHeader('retry-after', String(wait))
    throw new HttpError(429, 'Too many sign-in attempts. Try again in a few minutes.')
  }
  const account = await findLoginAccount(email)
  const valid = await verifyPassword(password, account?.password_hash ?? await decoy())
  if (!account || !valid || !account.is_active) {
    recordFailure(email)
    throw new HttpError(401, 'Email or password is incorrect')
  }
  clearFailures(email)
  sendJson(response, 200, await createSession(account.user_id))
}

export async function logout(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const token = readBearerToken(request.headers.authorization)
  if (token) await revokeSession(token)
  response.writeHead(204)
  response.end()
}

export async function me(_request: IncomingMessage, response: ServerResponse, principal: Principal | null): Promise<void> {
  const account = principal && await findAccountSummary(principal.userId)
  if (!principal || !account) throw new HttpError(401, 'Authentication required')
  const memberships = await findActiveMemberships(principal.userId)
  sendJson(response, 200, {
    user: { id: account.user_id, firstName: account.first_name, lastName: account.last_name, email: account.email },
    isPlatformAdmin: account.is_platform_admin,
    memberships: memberships.map(row => ({ shopId: row.shop_id, shopName: row.name, shopSlug: row.slug, shopStatus: row.status, role: row.role,
      permissions: isShopRole(row.role) && row.status === 'ACTIVE' ? shopPermissions[row.role] : [] })),
  })
}
