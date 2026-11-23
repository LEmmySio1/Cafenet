import type { SessionGrant } from '../models/auth'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// The bearer token lives only in memory: reloading or closing the tab signs the user out.
let token: string | null = null
let expiryTimer: number | undefined
let handleExpiry = () => {}

export function onSessionExpired(handler: () => void): void { handleExpiry = handler }
export function setSession(grant: SessionGrant): void {
  token = grant.token
  window.clearTimeout(expiryTimer)
  expiryTimer = window.setTimeout(expire, Math.max(0, Date.parse(grant.expiresAt) - Date.now()))
}
export function clearSession(): void {
  token = null
  window.clearTimeout(expiryTimer)
}
function expire(): void {
  if (!token) return
  clearSession()
  handleExpiry()
}

export async function apiRequest<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(`/api${path}`, { method: options.method ?? 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
  } catch {
    throw new ApiError(0, 'The server could not be reached.')
  }
  if (response.status === 401 && token) expire()
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null)
    const message = data && typeof data === 'object' && 'message' in data && typeof data.message === 'string' ? data.message : 'Request failed'
    throw new ApiError(response.status, message)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}
