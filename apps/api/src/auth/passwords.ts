import { randomBytes, scrypt as callback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(callback)
const minPasswordLength = 12
const maxPasswordBytes = 1024
export const passwordRequirements = `Password must have at least ${minPasswordLength} characters and at most ${maxPasswordBytes} bytes`

export function isPasswordInput(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= maxPasswordBytes
}

export function isNewPassword(value: unknown): value is string {
  return isPasswordInput(value) && value.length >= minPasswordLength
}

export async function hashPassword(password: string): Promise<string> {
  if (!isNewPassword(password)) throw new Error(passwordRequirements)
  const salt = randomBytes(16).toString('hex')
  const key = await scrypt(password, salt, 64) as Buffer
  return `scrypt$${salt}$${key.toString('hex')}`
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!isPasswordInput(password)) return false
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(stored)
  if (!match) return false
  const key = await scrypt(password, match[1]!, 64) as Buffer
  return timingSafeEqual(key, Buffer.from(match[2]!, 'hex'))
}
