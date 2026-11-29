import { HttpError } from '../../http/errors.js'

export function readFields(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Expected a JSON object.')
  const fields = value as Record<string, unknown>
  if (Object.keys(fields).some(key => !allowed.includes(key))) throw new HttpError(400, 'Unexpected field.')
  return fields
}

export function readName(value: unknown, label: string, optional: true): string | null
export function readName(value: unknown, label: string, optional?: false): string
export function readName(value: unknown, label: string, optional = false): string | null {
  if (optional && value === null) return null
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > 100 || (!optional && !value.trim())) {
    throw new HttpError(400, `${label} must have ${optional ? 'at most 100' : '1 to 100'} characters.`)
  }
  return value.trim() || null
}

export function readEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (email.length > 255 || !/^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }
  return email
}
