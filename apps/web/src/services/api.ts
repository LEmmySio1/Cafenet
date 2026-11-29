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

export function onSessionExpired(handler: () => void): () => void {
  handleExpiry = handler
  return () => { if (handleExpiry === handler) handleExpiry = () => {} }
}
export function setSession(grant: SessionGrant): void {
  token = grant.token
  window.clearTimeout(expiryTimer)
  expiryTimer = window.setTimeout(expire, Math.max(0, Date.parse(grant.expiresAt) - Date.now()))
}
export function clearSession(): string | null {
  const previous = token
  token = null
  window.clearTimeout(expiryTimer)
  return previous
}
function expire(): void {
  if (!token) return
  clearSession()
  handleExpiry()
}

type RequestOptions = {
  method?: string
  body?: unknown
  bearer?: string | null
  signal?: AbortSignal
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const bearer = options.bearer === undefined ? token : options.bearer
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (bearer) headers.authorization = `Bearer ${bearer}`
  let response: Response
  try {
    response = await fetch(`/api${path}`, { method: options.method ?? 'GET', headers, signal: options.signal, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
  } catch {
    throw new ApiError(0, 'The server could not be reached.')
  }
  if (response.status === 401 && options.bearer === undefined && bearer === token) expire()
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null)
    const message = data && typeof data === 'object' && 'message' in data && typeof data.message === 'string' ? data.message : 'Request failed'
    throw new ApiError(response.status, message)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}
