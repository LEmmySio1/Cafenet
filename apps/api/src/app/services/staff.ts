import { createHash, randomBytes } from 'node:crypto'
import type { PoolClient } from 'pg'
import { hashPassword } from '../../auth/passwords.js'
import { lockActiveSession } from '../../auth/sessions.js'
import { canPerform, requireShopPermission, type ShopPermission, type ShopRole } from '../../auth/shopPermissions.js'
import { pool } from '../../database/database.js'
import { HttpError } from '../../http/errors.js'
import { verifyCurrentPassword } from './accountSettings.js'
import { createAccount, findAccountForInvitation } from '../models/accounts.js'
import {
  addInvitation, addMember, findLiveInvitation, findPendingInvitation, finishInvitation,
  hasPendingInvitation, lockMember, lockStaffShop, updateMember, writeStaffAudit,
  type Member, type MemberStatus, type PendingInvitation, type StaffRole,
} from '../models/staff.js'

type StaffScope = { shopId: string; userId: string }
type Credentials = { firstName: string; lastName: string; password: string }
type InvitationSession = { userId: string; token: string }

const notFound = () => new HttpError(404, 'Invitation not found.')
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

function invitationPermission(role: StaffRole): ShopPermission {
  return role === 'MANAGER' ? 'staff.manageManagers' : 'staff.manageEmployees'
}

function requireMemberManagement(actor: ShopRole, target: ShopRole): void {
  if (target === 'OWNER' || (target === 'MANAGER' && !canPerform(actor, 'staff.manageManagers'))) {
    throw new HttpError(403, 'Access denied')
  }
}

async function withShopTransaction<T>(
  shopId: string, operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Serialize staff writes for this shop. Permission and target checks run with the lock held.
    await lockStaffShop(client, shopId)
    const result = await operation(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function updateStaffMember(
  scope: StaffScope, membershipId: string, changes: { role?: StaffRole; status?: MemberStatus },
): Promise<Member> {
  return withShopTransaction(scope.shopId, async client => {
    const actor = await requireShopPermission(scope.userId, scope.shopId, 'staff.manageEmployees', client)
    const member = await lockMember(client, scope.shopId, { membershipId })
    if (!member) throw new HttpError(404, 'Member not found.')
    if (member.userId === scope.userId) throw new HttpError(403, 'You cannot change your own membership.')
    requireMemberManagement(actor, member.role)
    const role = changes.role ?? member.role
    const status = changes.status ?? member.status
    if (role === 'OWNER' || (role === 'MANAGER' && !canPerform(actor, 'staff.manageManagers'))) {
      throw new HttpError(403, 'Access denied')
    }
    if (role === member.role && status === member.status) return member
    await updateMember(client, scope.shopId, membershipId, role, status)
    await writeStaffAudit(client, scope, 'UPDATE_MEMBERSHIP', membershipId,
      { role: member.role, status: member.status }, { role, status })
    return { ...member, role, status }
  })
}

function ensureInvitableMember(actor: ShopRole, member: Member | null): void {
  if (!member) return
  if (member.status === 'ACTIVE') throw new HttpError(409, 'This account is already a member of this shop.')
  requireMemberManagement(actor, member.role)
}

export async function createStaffInvitation(
  scope: StaffScope, email: string, role: StaffRole,
): Promise<{ invitation: PendingInvitation; token: string }> {
  return withShopTransaction(scope.shopId, async client => {
    const actor = await requireShopPermission(scope.userId, scope.shopId, invitationPermission(role), client)
    // This check does not take a user-row lock. Acceptance rechecks the latest account and membership.
    const account = await findAccountForInvitation(client, email)
    if (account) ensureInvitableMember(actor, await lockMember(client, scope.shopId, { userId: account.id }))
    if (await hasPendingInvitation(client, scope.shopId, email)) {
      throw new HttpError(409, 'There is already a pending invitation for this email address.')
    }
    const token = randomBytes(32).toString('hex')
    const invitation = await addInvitation(client, scope.shopId, scope.userId, email, role, tokenHash(token))
    await writeStaffAudit(client, scope, 'CREATE_INVITATION', invitation.invitationId, null, { email, role, status: 'PENDING' })
    return { invitation, token }
  })
}

export async function revokeStaffInvitation(scope: StaffScope, invitationId: string): Promise<void> {
  await withShopTransaction(scope.shopId, async client => {
    const actor = await requireShopPermission(scope.userId, scope.shopId, 'staff.manageEmployees', client)
    const invitation = await findPendingInvitation(client, scope.shopId, invitationId)
    if (!invitation) throw notFound()
    if (!canPerform(actor, invitationPermission(invitation.role))) throw new HttpError(403, 'Access denied')
    if (!await finishInvitation(client, scope.shopId, invitationId, null)) throw notFound()
    await writeStaffAudit(client, scope, 'REVOKE_INVITATION', invitationId, { status: 'PENDING' }, { status: 'REVOKED' })
  })
}

async function requireInvitationIssuer(
  invitation: { inviterId: string; shopId: string; role: StaffRole }, client?: PoolClient,
): Promise<ShopRole> {
  try {
    return await requireShopPermission(invitation.inviterId, invitation.shopId, invitationPermission(invitation.role), client)
  } catch (error) {
    if (error instanceof HttpError && (error.status === 403 || error.status === 404)) throw notFound()
    throw error
  }
}

export async function previewStaffInvitation(token: string): Promise<{ shopName: string; role: StaffRole; hasAccount: boolean }> {
  const invitation = await findLiveInvitation(tokenHash(token))
  if (!invitation) throw notFound()
  await requireInvitationIssuer(invitation)
  const { shopName, role, hasAccount } = invitation
  return { shopName, role, hasAccount }
}

export async function acceptStaffInvitation(
  token: string, session: InvitationSession | null, credentials: Credentials | null, currentPassword: string | null,
): Promise<void> {
  const hash = tokenHash(token)
  const lookup = await findLiveInvitation(hash)
  if (!lookup) throw notFound()
  await withShopTransaction(lookup.shopId, async client => {
    const invitation = await findLiveInvitation(hash, client)
    if (!invitation || invitation.shopId !== lookup.shopId) throw notFound()
    const { shopId, invitationId, email, role } = invitation
    const inviter = await requireInvitationIssuer(invitation, client)
    const account = await findAccountForInvitation(client, email, true)
    let userId: string
    if (account) {
      if (!account.isActive) throw new HttpError(403, 'The invited account is inactive.')
      if (session) {
        if (account.id !== session.userId || !await lockActiveSession(client, account.id, session.token)) {
          throw new HttpError(403, 'Use the invited account to accept.')
        }
      } else {
        if (!currentPassword) throw new HttpError(401, 'Enter the password for the invited account.')
        await verifyCurrentPassword(email, currentPassword, account.passwordHash)
      }
      userId = account.id
    } else {
      if (session) throw new HttpError(403, 'Sign out before creating an invited account.')
      if (currentPassword) throw new HttpError(400, 'Enter your first name, last name and new password.')
      if (!credentials) throw new HttpError(400, 'Enter your first name, last name and password.')
      const passwordHash = await hashPassword(credentials.password)
      try {
        userId = await createAccount(client, { ...credentials, email, passwordHash })
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
          throw new HttpError(409, 'An account now exists for this email address. Sign in to accept.')
        }
        throw error
      }
    }

    const member = await lockMember(client, shopId, { userId })
    ensureInvitableMember(inviter, member)
    if (member) {
      await updateMember(client, shopId, member.membershipId, role, 'ACTIVE')
      await writeStaffAudit(client, { shopId, userId }, 'UPDATE_MEMBERSHIP', member.membershipId,
        { role: member.role, status: member.status }, { role, status: 'ACTIVE' })
    }
    const membershipId = member?.membershipId ?? await addMember(client, shopId, userId, role)
    if (!membershipId) throw new HttpError(409, 'This account is already a member of this shop.')
    if (!await finishInvitation(client, shopId, invitationId, userId)) throw notFound()
    await writeStaffAudit(client, { shopId, userId }, 'ACCEPT_INVITATION', invitationId, { status: 'PENDING' },
      { status: 'ACCEPTED', membershipId, role })
  })
}
