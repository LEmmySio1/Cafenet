import { pool } from '../../database/database.js'

export async function findLoginAccount(email: string) {
  const result = await pool.query<{ user_id: string; password_hash: string; is_active: boolean }>(
    'SELECT user_id::text, password_hash, is_active FROM users WHERE LOWER(email) = $1', [email])
  return result.rows[0] ?? null
}
export async function findAccountSummary(userId: string) {
  const result = await pool.query<{ user_id: string; first_name: string; last_name: string; email: string; is_platform_admin: boolean }>(
    `SELECT u.user_id::text, u.first_name, u.last_name, u.email,
       EXISTS (SELECT 1 FROM platform_administrators p WHERE p.user_id = u.user_id AND p.is_active) AS is_platform_admin
     FROM users u WHERE u.user_id = $1 AND u.is_active`, [userId])
  return result.rows[0] ?? null
}
// Closed shops and disabled memberships grant no workspace.
export async function findActiveMemberships(userId: string) {
  const result = await pool.query<{ shop_id: string; name: string; slug: string; status: string; role: string }>(
    `SELECT s.shop_id::text, s.name, s.slug, s.status, m.role
     FROM shop_memberships m JOIN shops s ON s.shop_id = m.shop_id
     WHERE m.user_id = $1 AND m.status = 'ACTIVE' AND s.status <> 'CLOSED'
     ORDER BY s.name`, [userId])
  return result.rows
}
