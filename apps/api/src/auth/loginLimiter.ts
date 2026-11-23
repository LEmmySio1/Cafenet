// In-memory, per-process limiter keyed by normalized email. Behind several API instances use a shared store instead.
const windowMs = 15 * 60 * 1000
const maxFailures = 5
const failures = new Map<string, { count: number; resetAt: number }>()

export function retryAfterSeconds(key: string, now = Date.now()): number {
  const entry = failures.get(key)
  if (!entry || entry.resetAt <= now || entry.count < maxFailures) return 0
  return Math.ceil((entry.resetAt - now) / 1000)
}
export function recordFailure(key: string, now = Date.now()): void {
  if (failures.size > 10000) for (const [stale, entry] of failures) if (entry.resetAt <= now) failures.delete(stale)
  const entry = failures.get(key)
  if (!entry || entry.resetAt <= now) failures.set(key, { count: 1, resetAt: now + windowMs })
  else entry.count += 1
}
export function clearFailures(key: string): void {
  failures.delete(key)
}
