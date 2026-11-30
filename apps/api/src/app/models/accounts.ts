import type { PoolClient } from 'pg'
import { env } from '../../config/env.js'
import { pool } from '../../database/database.js'

export async function findLoginAccount(email: string) {
  const result = await pool.query<{ user_id: string; password_hash: string; is_active: boolean }>(
    'SELECT user_id::text, password_hash, is_active FROM users WHERE LOWER(email) = $1', [email])
  return result.rows[0] ?? null
}
export async function findAccountSummary(userId: string) {
  const result = await pool.query<{ user_id: string; first_name: string; last_name: string; email: string }>(
    `SELECT u.user_id::text, u.first_name, u.last_name, u.email
     FROM users u WHERE u.user_id = $1 AND u.is_active`, [userId])
  return result.rows[0] ?? null
}
// Closed shops and disabled memberships grant no workspace.
export async function findActiveMemberships(userId: string) {
  const result = await pool.query<{ shop_id: string; name: string; slug: string; status: string; role: string }>(
    `SELECT s.shop_id::text, s.name, s.slug, s.status, m.role
     FROM shop_memberships m JOIN shops s ON s.shop_id = m.shop_id
     WHERE m.user_id = $1 AND m.status = 'ACTIVE' AND s.status = 'ACTIVE' AND s.slug = $2`, [userId, env.shopSlug])
  return result.rows
}

export type AccountProfile = { firstName: string; lastName: string; middleName: string | null; email: string }

export async function findProfile(userId: string): Promise<AccountProfile | null> {
  const result = await pool.query<AccountProfile>(
    'SELECT first_name AS "firstName", last_name AS "lastName", middle_name AS "middleName", email FROM users WHERE user_id = $1 AND is_active',
    [userId])
  return result.rows[0] ?? null
}

export async function lockProfile(client: PoolClient, userId: string): Promise<(AccountProfile & { password_hash: string }) | null> {
  const result = await client.query<AccountProfile & { password_hash: string }>(
    `SELECT first_name AS "firstName", last_name AS "lastName", middle_name AS "middleName", email, password_hash
     FROM users WHERE user_id = $1 AND is_active FOR UPDATE`, [userId])
  return result.rows[0] ?? null
}

export async function updateAccountProfile(client: PoolClient, userId: string, profile: AccountProfile): Promise<void> {
  await client.query('UPDATE users SET first_name = $2, last_name = $3, middle_name = $4, email = $5 WHERE user_id = $1',
    [userId, profile.firstName, profile.lastName, profile.middleName, profile.email])
}

export async function updateAccountPassword(client: PoolClient, userId: string, passwordHash: string): Promise<void> {
  await client.query('UPDATE users SET password_hash = $2 WHERE user_id = $1', [userId, passwordHash])
}

export async function writeAccountAudit(
  client: PoolClient, userId: string, action: 'UPDATE_PROFILE' | 'CHANGE_PASSWORD',
  oldValues: AccountProfile | null, newValues: AccountProfile | null,
): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values, new_values, shop_id)
     VALUES ($1, $2, 'users', $1, $3, $4, NULL)`, [userId, action, oldValues, newValues])
}

type InvitationAccount = { id: string; isActive: boolean }
export function findAccountForInvitation(client: PoolClient, email: string): Promise<InvitationAccount | null>
export function findAccountForInvitation(client: PoolClient, email: string, lock: true): Promise<(InvitationAccount & { passwordHash: string }) | null>
export async function findAccountForInvitation(client: PoolClient, email: string, lock = false): Promise<InvitationAccount | null> {
  const sql = lock
    ? 'SELECT user_id::text AS id, is_active AS "isActive", password_hash AS "passwordHash" FROM users WHERE LOWER(email) = $1 FOR UPDATE'
    : 'SELECT user_id::text AS id, is_active AS "isActive" FROM users WHERE LOWER(email) = $1'
  const { rows } = await client.query<InvitationAccount>(sql, [email])
  return rows[0] ?? null
}

export async function createAccount(
  client: PoolClient, account: { firstName: string; lastName: string; email: string; passwordHash: string },
): Promise<string> {
  // users.role_id is for legacy compatibility; shop permissions always come from memberships.
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO users (role_id, first_name, last_name, email, password_hash)
     SELECT role_id, $1, $2, $3, $4 FROM roles WHERE code = 'EMPLOYEE' RETURNING user_id::text AS id`,
    [account.firstName, account.lastName, account.email, account.passwordHash])
  const user = rows[0]
  if (!user) throw new Error('The EMPLOYEE role is missing from the roles table.')
  return user.id
}
