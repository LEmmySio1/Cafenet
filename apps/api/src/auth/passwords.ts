import { randomBytes, scrypt as callback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(callback)
export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || Buffer.byteLength(password) > 1024) throw new Error('Password must have at least 12 characters and at most 1024 bytes')
  const salt = randomBytes(16).toString('hex')
  const key = await scrypt(password, salt, 64) as Buffer
  return `scrypt$${salt}$${key.toString('hex')}`
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (Buffer.byteLength(password) > 1024) return false
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(stored)
  if (!match) return false
  const key = await scrypt(password, match[1]!, 64) as Buffer
  return timingSafeEqual(key, Buffer.from(match[2]!, 'hex'))
}
