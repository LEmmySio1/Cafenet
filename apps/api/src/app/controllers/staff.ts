import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal } from '../../auth/roles.js'
import { isNewPassword, isPasswordInput, passwordRequirements } from '../../auth/passwords.js'
import { authenticate, readBearerToken } from '../../auth/sessions.js'
import { canPerform, requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson, sendJson } from '../../http/json.js'
import { listMembers, listPendingInvitations, type MemberStatus, type StaffRole } from '../models/staff.js'
import { acceptStaffInvitation, createStaffInvitation, previewStaffInvitation, revokeStaffInvitation, updateStaffMember } from '../services/staff.js'
import { readEmail, readFields, readName } from './accountInput.js'

type Params = Readonly<Record<string, string>>
function staffUser(principal: Principal | null): string {
  if (!principal) throw new HttpError(401, 'Authentication required')
  return principal.userId
}

function readStaffRole(value: unknown): StaffRole {
  if (value !== 'MANAGER' && value !== 'EMPLOYEE') throw new HttpError(400, 'Choose Manager or Employee.')
  return value
}

function readMemberStatus(value: unknown): MemberStatus {
  if (value !== 'ACTIVE' && value !== 'DISABLED') throw new HttpError(400, 'Choose Active or Disabled.')
  return value
}

function invitationToken(params: Params): string {
  const token = params.token ?? ''
  if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(404, 'Invitation not found.')
  return token
}

export async function getStaffMembers(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const shopId = await requireRouteShop(staffUser(principal), params, 'staff.manageEmployees')
  sendJson(response, 200, await listMembers(shopId))
}

export async function patchStaffMember(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const userId = staffUser(principal)
  const shopId = await requireRouteShop(userId, params, 'staff.manageEmployees')
  const membershipId = params.membershipId ?? ''
  if (!isDatabaseId(membershipId)) throw new HttpError(404, 'Member not found.')
  const body = readFields(await readJson(request), ['role', 'status'])
  if (Object.keys(body).length === 0) throw new HttpError(400, 'Choose a role or status to update.')
  const role = 'role' in body ? readStaffRole(body.role) : undefined
  const status = 'status' in body ? readMemberStatus(body.status) : undefined
  sendJson(response, 200, await updateStaffMember({ shopId, userId }, membershipId, { role, status }))
}

export async function getStaffInvitations(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const shopId = params.shopId ?? ''
  const role = await requireShopPermission(staffUser(principal), shopId, 'staff.manageEmployees')
  sendJson(response, 200, await listPendingInvitations(shopId, canPerform(role, 'staff.manageManagers')))
}

// Manual delivery for now. Introduce real email delivery at this boundary.
function deliverInvitationLink(invitationId: string, expiresAt: Date, token: string) {
  return { invitationId, expiresAt, invitePath: `/#/accept-invitation/${token}` }
}

export async function postStaffInvitation(request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const userId = staffUser(principal)
  const shopId = await requireRouteShop(userId, params, 'staff.manageEmployees')
  const body = readFields(await readJson(request), ['email', 'role'])
  const { invitation, token } = await createStaffInvitation({ shopId, userId }, readEmail(body.email), readStaffRole(body.role))
  sendJson(response, 201, deliverInvitationLink(invitation.invitationId, invitation.expiresAt, token))
}

export async function deleteStaffInvitation(_request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Params): Promise<void> {
  const userId = staffUser(principal)
  const shopId = await requireRouteShop(userId, params, 'staff.manageEmployees')
  const invitationId = params.invitationId ?? ''
  if (!isDatabaseId(invitationId)) throw new HttpError(404, 'Invitation not found.')
  await revokeStaffInvitation({ shopId, userId }, invitationId)
  response.writeHead(204).end()
}

export async function getPublicInvitation(_request: IncomingMessage, response: ServerResponse, _principal: Principal | null, params: Params): Promise<void> {
  sendJson(response, 200, await previewStaffInvitation(invitationToken(params)))
}

export async function postAcceptInvitation(request: IncomingMessage, response: ServerResponse, _principal: Principal | null, params: Params): Promise<void> {
  const token = invitationToken(params)
  let session: { userId: string; token: string } | null = null
  const authorization = request.headers.authorization
  if (authorization !== undefined) {
    const sessionToken = readBearerToken(authorization)
    const principal = sessionToken && await authenticate(authorization)
    if (!sessionToken || !principal) throw new HttpError(401, 'Authentication required')
    session = { userId: principal.userId, token: sessionToken }
  }

  let credentials = null
  let currentPassword: string | null = null
  if (request.headers['transfer-encoding'] || Number(request.headers['content-length']) > 0) {
    const body = readFields(await readJson(request), ['firstName', 'lastName', 'password', 'currentPassword'])
    if ('currentPassword' in body) {
      if (Object.keys(body).length !== 1 || !isPasswordInput(body.currentPassword)) {
        throw new HttpError(400, 'Enter the password for the invited account.')
      }
      currentPassword = body.currentPassword
    } else if (Object.keys(body).length > 0) {
      const { password } = body
      if (!isNewPassword(password)) throw new HttpError(400, passwordRequirements)
      credentials = { firstName: readName(body.firstName, 'First name'), lastName: readName(body.lastName, 'Last name'), password }
    }
  }
  await acceptStaffInvitation(token, session, credentials, currentPassword)
  response.writeHead(204).end()
}
