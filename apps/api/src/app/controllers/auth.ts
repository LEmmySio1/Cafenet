import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { requireLoginAttempt } from '../../auth/loginLimiter.js'
import { hashPassword, isNewPassword, isPasswordInput, passwordRequirements, verifyPassword } from '../../auth/passwords.js'
import type { Principal } from '../../auth/roles.js'
import { isShopRole, shopPermissions } from '../../auth/shopPermissions.js'
import { createSession, readBearerToken, revokeSession } from '../../auth/sessions.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { findAccountSummary, findActiveMemberships, findLoginAccount, findProfile, type AccountProfile } from '../models/accounts.js'
import { changePassword, updateProfile } from '../services/accountSettings.js'
import { readEmail, readFields, readName } from './accountInput.js'

// Unknown emails still run one scrypt comparison so response time does not reveal which accounts exist.
let decoyHash: Promise<string> | undefined
const decoy = () => (decoyHash ??= hashPassword(randomBytes(32).toString('hex')))

export function readCredentials(body: unknown): { email: string; password: string } {
  const invalid = new HttpError(400, 'Email and password are required')
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid
  const fields = body as Record<string, unknown>
  if (Object.keys(fields).some(key => key !== 'email' && key !== 'password')) throw invalid
  const { email, password } = fields
  if (typeof email !== 'string' || !isPasswordInput(password)) throw invalid
  const normalized = email.trim().toLowerCase()
  if (!normalized || normalized.length > 255 || normalized.includes('\0')) throw invalid
  return { email: normalized, password }
}

export async function login(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const { email, password } = readCredentials(await readJson(request))
  const attempt = requireLoginAttempt(email)

  let accepted: boolean | undefined
  try {
    const account = await findLoginAccount(email)
    const valid = await verifyPassword(password, account?.password_hash ?? await decoy())
    accepted = account !== null && valid && account.is_active
    if (!account || !accepted) throw new HttpError(401, 'Email or password is incorrect')
    const session = await createSession(account.user_id, account.password_hash)
    if (!session) throw new HttpError(401, 'Email or password is incorrect')
    sendJson(response, 200, session)
  } finally {
    attempt.finish(accepted)
  }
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
  if (memberships.length !== 1) throw new HttpError(401, 'Authentication required')
  sendJson(response, 200, {
    user: { id: account.user_id, firstName: account.first_name, lastName: account.last_name, email: account.email },
    memberships: memberships.map(row => ({ shopId: row.shop_id, shopName: row.name, shopSlug: row.slug, shopStatus: row.status, role: row.role,
      permissions: isShopRole(row.role) && row.status === 'ACTIVE' ? shopPermissions[row.role] : [] })),
  })
}

function requireProfileToken(request: IncomingMessage): string {
  const token = readBearerToken(request.headers.authorization)
  if (!token) throw new HttpError(401, 'Authentication required')
  return token
}

export async function getProfile(_request: IncomingMessage, response: ServerResponse, principal: Principal | null): Promise<void> {
  const profile = principal && await findProfile(principal.userId)
  if (!profile) throw new HttpError(401, 'Authentication required')
  sendJson(response, 200, profile)
}

export async function patchProfile(request: IncomingMessage, response: ServerResponse, principal: Principal | null): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const token = requireProfileToken(request)
  const body = readFields(await readJson(request), ['firstName', 'lastName', 'middleName', 'email', 'currentPassword'])
  const fields: Partial<AccountProfile> = {}
  if ('firstName' in body) fields.firstName = readName(body.firstName, 'First name')
  if ('lastName' in body) fields.lastName = readName(body.lastName, 'Last name')
  if ('middleName' in body) fields.middleName = readName(body.middleName, 'Middle name', true)
  if ('email' in body) fields.email = readEmail(body.email)
  if (Object.keys(fields).length === 0) throw new HttpError(400, 'Include a profile field to update.')
  const { currentPassword } = body
  if (currentPassword !== undefined && !isPasswordInput(currentPassword)) {
    throw new HttpError(400, 'Enter your current password.')
  }
  sendJson(response, 200, await updateProfile(principal.userId, token, fields, currentPassword))
}

export async function postPassword(request: IncomingMessage, response: ServerResponse, principal: Principal | null): Promise<void> {
  if (!principal) throw new HttpError(401, 'Authentication required')
  const token = requireProfileToken(request)
  const { currentPassword, newPassword } = readFields(await readJson(request), ['currentPassword', 'newPassword'])
  if (!isPasswordInput(currentPassword)) throw new HttpError(400, 'Enter your current password.')
  if (!isNewPassword(newPassword)) throw new HttpError(400, passwordRequirements)
  await changePassword(principal.userId, token, currentPassword, newPassword)
  response.writeHead(204).end()
}
