import type { PoolClient } from 'pg'
import { requireLoginAttempt } from '../../auth/loginLimiter.js'
import { hashPassword, verifyPassword } from '../../auth/passwords.js'
import { lockActiveSession, revokeOtherSessions } from '../../auth/sessions.js'
import { pool } from '../../database/database.js'
import { HttpError } from '../../http/errors.js'
import {
  lockProfile, updateAccountPassword, updateAccountProfile, writeAccountAudit, type AccountProfile,
} from '../models/accounts.js'

export async function withLockedAccount<T>(
  userId: string,
  token: string,
  operation: (client: PoolClient, profile: AccountProfile, passwordHash: string) => Promise<T>,
  lockShopId?: string,
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    if (lockShopId) await client.query('SELECT shop_id FROM shops WHERE shop_id=$1 FOR NO KEY UPDATE', [lockShopId])
    const account = await lockProfile(client, userId)
    if (!account || !await lockActiveSession(client, userId, token)) {
      throw new HttpError(401, 'Authentication required')
    }
    const { password_hash, ...profile } = account
    const result = await operation(client, profile, password_hash)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function verifyCurrentPassword(email: string, currentPassword: string, passwordHash: string): Promise<void> {
  const attempt = requireLoginAttempt(email.toLowerCase())
  let accepted: boolean | undefined
  try {
    accepted = await verifyPassword(currentPassword, passwordHash)
    if (!accepted) throw new HttpError(400, 'Current password is incorrect.')
  } finally {
    attempt.finish(accepted)
  }
}

export function updateProfile(
  userId: string, token: string, fields: Partial<AccountProfile>, currentPassword?: string,
): Promise<AccountProfile> {
  return withLockedAccount(userId, token, async (client, profile, passwordHash) => {
    const updated = { ...profile, ...fields }
    if (updated.email.toLowerCase() !== profile.email.toLowerCase()) {
      if (!currentPassword) throw new HttpError(400, 'Current password is required to change your email.')
      await verifyCurrentPassword(profile.email, currentPassword, passwordHash)
    } else {
      updated.email = profile.email
    }
    if (updated.firstName === profile.firstName && updated.lastName === profile.lastName &&
        updated.middleName === profile.middleName && updated.email === profile.email) return profile

    try {
      await updateAccountProfile(client, userId, updated)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        throw new HttpError(409, 'This email address is already in use.')
      }
      throw error
    }
    await writeAccountAudit(client, userId, 'UPDATE_PROFILE', profile, updated)
    return updated
  })
}

export async function changePassword(
  userId: string, token: string, currentPassword: string, newPassword: string,
): Promise<void> {
  await withLockedAccount(userId, token, async (client, profile, passwordHash) => {
    await verifyCurrentPassword(profile.email, currentPassword, passwordHash)
    await updateAccountPassword(client, userId, await hashPassword(newPassword))
    await revokeOtherSessions(client, userId, token)
    await writeAccountAudit(client, userId, 'CHANGE_PASSWORD', null, null)
  })
}
