import { createHash, randomBytes } from 'node:crypto'
import { pool } from '../database/database.js'
import { isRole, type Principal } from './roles.js'
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
export function readBearerToken(authorization?: string): string | null {
  return /^Bearer ([a-f0-9]{64})$/.exec(authorization ?? '')?.[1] ?? null
}
// Call only after verifying credentials, never with an untrusted user ID.
export async function createSession(userId: string): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString('hex')
  const result = await pool.query<{ expires_at: Date }>("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '8 hours') RETURNING expires_at", [hash(token), userId])
  return { token, expiresAt: result.rows[0]!.expires_at.toISOString() }
}
export async function authenticate(authorization?: string): Promise<Principal | null> {
  const token = readBearerToken(authorization)
  if (!token) return null
  const result = await pool.query<{ user_id: string; code: string }>(
    `SELECT u.user_id::text, r.code FROM sessions s
     JOIN users u ON u.user_id = s.user_id JOIN roles r ON r.role_id = u.role_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.is_active = TRUE`, [hash(token)])
  const user = result.rows[0]
  return user && isRole(user.code) ? { userId: user.user_id, role: user.code } : null
}
export async function revokeSession(token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)])
}
