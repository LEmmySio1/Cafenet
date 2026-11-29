import type { PoolClient } from 'pg'
import { writeAudit } from './audit.js'
import type { ShopRole } from '../../auth/shopPermissions.js'
import { env } from '../../config/env.js'
import { pool } from '../../database/database.js'

export type StaffRole = Exclude<ShopRole, 'OWNER'>
export type MemberStatus = 'ACTIVE' | 'DISABLED'
export type Member = {
  membershipId: string; userId: string; firstName: string; lastName: string; email: string
  role: ShopRole; status: MemberStatus
}
export type PendingInvitation = { invitationId: string; email: string; role: StaffRole; expiresAt: Date }
type LiveInvitation = PendingInvitation & { shopId: string; shopName: string; inviterId: string; hasAccount: boolean }

const memberSelect = `
  SELECT m.membership_id::text AS "membershipId", u.user_id::text AS "userId",
    u.first_name AS "firstName", u.last_name AS "lastName", u.email, m.role, m.status
  FROM shop_memberships m JOIN users u ON u.user_id = m.user_id`

export async function listMembers(shopId: string): Promise<Member[]> {
  const { rows } = await pool.query<Member>(
    `${memberSelect} WHERE m.shop_id = $1 ORDER BY u.last_name, u.first_name, m.membership_id`, [shopId])
  return rows
}

export async function lockMember(
  client: PoolClient, shopId: string, lookup: { membershipId: string } | { userId: string },
): Promise<Member | null> {
  const { rows } = await client.query<Member>(
    `${memberSelect} WHERE m.shop_id = $1 AND (m.membership_id = $2 OR m.user_id = $3) FOR UPDATE OF m`,
    [shopId, 'membershipId' in lookup ? lookup.membershipId : null, 'userId' in lookup ? lookup.userId : null])
  return rows[0] ?? null
}

export async function updateMember(client: PoolClient, shopId: string, membershipId: string, role: ShopRole, status: MemberStatus): Promise<void> {
  await client.query('UPDATE shop_memberships SET role = $3, status = $4 WHERE shop_id = $1 AND membership_id = $2',
    [shopId, membershipId, role, status])
}

export async function addMember(client: PoolClient, shopId: string, userId: string, role: StaffRole): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, $3)
     ON CONFLICT (shop_id, user_id) DO NOTHING RETURNING membership_id::text AS id`, [shopId, userId, role])
  return rows[0]?.id ?? null
}

export async function listPendingInvitations(shopId: string, seeManagers: boolean): Promise<PendingInvitation[]> {
  const { rows } = await pool.query<PendingInvitation>(
    `SELECT invitation_id::text AS "invitationId", email, role, expires_at AS "expiresAt"
     FROM shop_invitations WHERE shop_id = $1 AND status = 'PENDING' AND expires_at > clock_timestamp()
       AND ($2 OR role = 'EMPLOYEE') ORDER BY created_at DESC, invitation_id DESC`, [shopId, seeManagers])
  return rows
}

export async function findPendingInvitation(client: PoolClient, shopId: string, invitationId: string): Promise<PendingInvitation | null> {
  const { rows } = await client.query<PendingInvitation>(
    `SELECT invitation_id::text AS "invitationId", email, role, expires_at AS "expiresAt"
     FROM shop_invitations WHERE shop_id = $1 AND invitation_id = $2 AND status = 'PENDING' AND expires_at > clock_timestamp()`,
    [shopId, invitationId])
  return rows[0] ?? null
}

export async function hasPendingInvitation(client: PoolClient, shopId: string, email: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM shop_invitations WHERE shop_id = $1 AND email = $2 AND status = 'PENDING'
       AND expires_at > clock_timestamp() LIMIT 1`, [shopId, email])
  return rowCount === 1
}

export async function addInvitation(
  client: PoolClient, shopId: string, inviterId: string, email: string, role: StaffRole, tokenHash: string,
): Promise<PendingInvitation> {
  const { rows } = await client.query<PendingInvitation>(
    `INSERT INTO shop_invitations (shop_id, email, role, token_hash, invited_by_membership_id, created_at, expires_at)
     SELECT shop_id, $3, $4, $5, membership_id, statement_timestamp(), statement_timestamp() + INTERVAL '168 hours'
     FROM shop_memberships WHERE shop_id = $1 AND user_id = $2
     RETURNING invitation_id::text AS "invitationId", email, role, expires_at AS "expiresAt"`,
    [shopId, inviterId, email, role, tokenHash])
  const invitation = rows[0]
  if (!invitation) throw new Error('Inviter membership disappeared')
  return invitation
}

export async function findLiveInvitation(tokenHash: string, client: PoolClient | typeof pool = pool): Promise<LiveInvitation | null> {
  const { rows } = await client.query<LiveInvitation>(
    `SELECT i.shop_id::text AS "shopId", s.name AS "shopName", i.invitation_id::text AS "invitationId",
       i.email, i.role, i.expires_at AS "expiresAt", m.user_id::text AS "inviterId",
       EXISTS (SELECT 1 FROM users u WHERE LOWER(u.email) = i.email) AS "hasAccount"
     FROM shop_invitations i JOIN shops s ON s.shop_id = i.shop_id
     JOIN shop_memberships m ON m.shop_id = i.shop_id AND m.membership_id = i.invited_by_membership_id
     WHERE i.token_hash = $1 AND i.status = 'PENDING' AND i.expires_at > clock_timestamp()
       AND s.status = 'ACTIVE' AND s.slug = $2`, [tokenHash, env.shopSlug])
  return rows[0] ?? null
}

export async function finishInvitation(
  client: PoolClient, shopId: string, invitationId: string, acceptedBy: string | null,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE shop_invitations
     SET status = CASE WHEN $3::bigint IS NULL THEN 'REVOKED' ELSE 'ACCEPTED' END,
       accepted_by_user_id = $3, accepted_at = CASE WHEN $3 IS NULL THEN NULL ELSE clock_timestamp() END
     WHERE shop_id = $1 AND invitation_id = $2 AND status = 'PENDING' AND expires_at > clock_timestamp()`,
    [shopId, invitationId, acceptedBy])
  return rowCount === 1
}

export async function lockStaffShop(client: PoolClient, shopId: string): Promise<void> {
  await client.query('SELECT 1 FROM shops WHERE shop_id = $1 FOR NO KEY UPDATE', [shopId])
}

export async function writeStaffAudit(
  client: PoolClient, scope: { shopId: string; userId: string },
  action: 'CREATE_INVITATION' | 'ACCEPT_INVITATION' | 'REVOKE_INVITATION' | 'UPDATE_MEMBERSHIP',
  recordId: string, before: object | null, after: object,
): Promise<void> {
  const tableName = action === 'UPDATE_MEMBERSHIP' ? 'shop_memberships' : 'shop_invitations'
  await writeAudit(client, { ...scope, action, tableName, recordId, before, after })
}
