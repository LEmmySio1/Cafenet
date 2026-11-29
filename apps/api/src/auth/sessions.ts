import type { PoolClient } from 'pg'
import { createHash, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import { pool } from '../database/database.js'
import { isRole, type Principal } from './roles.js'
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
export function readBearerToken(authorization?: string): string | null {
  return /^Bearer ([a-f0-9]{64})$/.exec(authorization ?? '')?.[1] ?? null
}
// Call only after verifying credentials, never with an untrusted user ID.
export async function createSession(userId: string, verifiedPasswordHash: string): Promise<{ token: string; expiresAt: string } | null> {
  const token = randomBytes(32).toString('hex')
  // Share the user lock with the password change so an old hash cannot create a session after revocation.
  const result = await pool.query<{ expires_at: Date }>(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     SELECT $1, user_id, NOW() + INTERVAL '8 hours'
     FROM users u WHERE u.user_id = $2 AND u.password_hash = $3 AND u.is_active
       AND EXISTS (
         SELECT 1 FROM shop_memberships m JOIN shops s ON s.shop_id = m.shop_id
         WHERE m.user_id = u.user_id AND m.status = 'ACTIVE' AND s.status = 'ACTIVE' AND s.slug = $4
       ) FOR SHARE OF u
     RETURNING expires_at`, [hash(token), userId, verifiedPasswordHash, env.shopSlug])
  const session = result.rows[0]
  return session ? { token, expiresAt: session.expires_at.toISOString() } : null
}
export async function authenticate(authorization?: string): Promise<Principal | null> {
  const token = readBearerToken(authorization)
  if (!token) return null
  const result = await pool.query<{ user_id: string; code: string }>(
    `SELECT u.user_id::text, r.code FROM sessions s
     JOIN users u ON u.user_id = s.user_id JOIN roles r ON r.role_id = u.role_id
     JOIN shop_memberships m ON m.user_id = u.user_id AND m.status = 'ACTIVE'
     JOIN shops shop ON shop.shop_id = m.shop_id AND shop.status = 'ACTIVE'
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.is_active AND shop.slug = $2`, [hash(token), env.shopSlug])
  const user = result.rows[0]
  return user && isRole(user.code) ? { userId: user.user_id, role: user.code } : null
}
export async function revokeSession(token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)])
}

export async function lockActiveSession(client: PoolClient, userId: string, token: string): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM sessions s JOIN shop_memberships m ON m.user_id = s.user_id AND m.status = 'ACTIVE'
     JOIN shops shop ON shop.shop_id = m.shop_id AND shop.status = 'ACTIVE' AND shop.slug = $3
     WHERE s.user_id = $1 AND s.token_hash = $2 AND s.expires_at > clock_timestamp() FOR UPDATE OF s`,
    [userId, hash(token), env.shopSlug])
  return result.rowCount === 1
}

export async function revokeOtherSessions(client: PoolClient, userId: string, currentToken: string): Promise<void> {
  await client.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, hash(currentToken)])
}
