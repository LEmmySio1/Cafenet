import { HttpError } from '../http/errors.js'

// In-memory admission limit. Each API process has its own budget.
const windowMs = 15 * 60 * 1000
const maxFailures = 5
const maxConcurrent = 4
const maxTrackedEmails = 10000

type EmailAttempts = { failures: number; pending: number; resetAt: number }
type LoginAttempt = { retryAfter: number } | { finish: (accepted?: boolean) => void }

const attempts = new Map<string, EmailAttempts>()
let pending = 0
let nextPrune = 0

export function beginLoginAttempt(email: string, now = Date.now()): LoginAttempt {
  let entry = attempts.get(email)
  if (entry && entry.resetAt <= now) {
    attempts.delete(email)
    entry = undefined
  }
  if (entry && entry.failures >= maxFailures) {
    return { retryAfter: Math.ceil((entry.resetAt - now) / 1000) }
  }
  if (pending >= maxConcurrent || (entry && entry.failures + entry.pending >= maxFailures)) {
    return { retryAfter: 1 }
  }
  if (!entry) {
    if (attempts.size >= maxTrackedEmails && now >= nextPrune) {
      nextPrune = now + 1000
      for (const [key, tracked] of attempts) {
        if (tracked.resetAt <= now) attempts.delete(key)
      }
    }
    if (attempts.size >= maxTrackedEmails) return { retryAfter: 1 }
    entry = { failures: 0, pending: 0, resetAt: now + windowMs }
    attempts.set(email, entry)
  }

  const reserved = entry
  reserved.pending += 1
  pending += 1
  return {
    // An interrupted attempt releases capacity without adding a credential failure.
    finish(accepted) {
      reserved.pending -= 1
      pending -= 1
      if (accepted === true) reserved.failures = 0
      if (accepted === false) reserved.failures += 1
      if (reserved.pending === 0 && reserved.failures === 0 && attempts.get(email) === reserved) {
        attempts.delete(email)
      }
    },
  }
}

export function requireLoginAttempt(email: string): { finish: (accepted?: boolean) => void } {
  const attempt = beginLoginAttempt(email)
  if ('retryAfter' in attempt) {
    throw new HttpError(429, 'Too many password attempts. Try again shortly.', { 'retry-after': String(attempt.retryAfter) })
  }
  return attempt
}
