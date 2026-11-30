import { HttpError } from '../../http/errors.js'

export function readText(value: unknown, label: string, max: number, optional: true): string | null
export function readText(value: unknown, label: string, max: number, optional?: false): string
export function readText(value: unknown, label: string, max: number, optional = false): string | null {
  if (optional && value === null) return null
  const text = typeof value === 'string' ? value.trim() : ''
  if (typeof value !== 'string' || text.includes('\0') || text.length > max || (!optional && !text)) {
    throw new HttpError(400, `${label} must have ${optional ? `at most ${max}` : `1 to ${max}`} characters.`)
  }
  return text || null
}

export function readDecimal(value: unknown, label: string, digits: number, scale: number): string {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  const pattern = new RegExp(`^\\d{1,${digits}}(?:\\.\\d{1,${scale}})?$`)
  if (!pattern.test(text)) {
    throw new HttpError(400, `${label} must be non-negative with up to ${digits} whole and ${scale} decimal digits.`)
  }
  return text
}

export function readDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    throw new HttpError(400, `Enter a valid ${label.toLowerCase()}.`)
  }
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, `Enter a valid ${label.toLowerCase()}.`)
  }
  return value
}

export function readOperationId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)) {
    throw new HttpError(400, `Enter a valid ${label}.`)
  }
  return value
}

export function readPage(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback
  if (!/^[1-9]\d{0,6}$/.test(value) || Number(value) > max) throw new HttpError(400, 'Invalid pagination.')
  return Number(value)
}
