import type { Account, Profile, SessionGrant } from '../models/auth'
import { apiRequest, clearSession, setSession } from './api'

function revoke(bearer: string): Promise<void> {
  return apiRequest<void>('/auth/logout', { method: 'POST', bearer, signal: AbortSignal.timeout(5000) })
}

export async function signIn(email: string, password: string, signal: AbortSignal): Promise<Account> {
  // Keep the login response so an abandoned attempt can revoke any grant the server issued.
  const grant = await apiRequest<SessionGrant>('/auth/login', { method: 'POST', body: { email, password }, bearer: null })
  try {
    signal.throwIfAborted()
    const account = await apiRequest<Account>('/me', { bearer: grant.token, signal })
    signal.throwIfAborted()
    setSession(grant)
    return account
  } catch (error) {
    void revoke(grant.token).catch(() => { /* The unused grant still expires on the server. */ })
    throw error
  }
}

export function getAccount(signal: AbortSignal): Promise<Account> {
  return apiRequest<Account>('/me', { signal })
}

export function getProfile(signal: AbortSignal): Promise<Profile> {
  return apiRequest<Profile>('/me/profile', { signal })
}

export function updateProfile(profile: Partial<Profile>, currentPassword: string | undefined, signal: AbortSignal): Promise<Profile> {
  return apiRequest<Profile>('/me/profile', { method: 'PATCH', body: { ...profile, currentPassword }, signal })
}

export function changePassword(currentPassword: string, newPassword: string, signal: AbortSignal): Promise<void> {
  return apiRequest<void>('/me/password', { method: 'POST', body: { currentPassword, newPassword }, signal })
}

export async function signOut(): Promise<void> {
  const bearer = clearSession()
  if (bearer) await revoke(bearer)
}
