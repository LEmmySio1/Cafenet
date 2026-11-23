import type { Account, SessionGrant } from '../models/auth'
import { apiRequest, clearSession, setSession } from './api'

export async function signIn(email: string, password: string): Promise<Account> {
  setSession(await apiRequest<SessionGrant>('/auth/login', { method: 'POST', body: { email, password } }))
  try { return await apiRequest<Account>('/me') }
  catch (error) { clearSession(); throw error }
}

export async function signOut(): Promise<void> {
  try { await apiRequest<void>('/auth/logout', { method: 'POST' }) }
  catch { /* The local session is cleared regardless; the server session also expires on its own. */ }
  finally { clearSession() }
}
