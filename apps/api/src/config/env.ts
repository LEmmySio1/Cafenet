import { config } from 'dotenv'
import { fileURLToPath } from 'node:url'
config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true })
const port = Number(process.env.PORT)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535')
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required')
if (!['postgres:', 'postgresql:'].includes(new URL(databaseUrl).protocol)) throw new Error('DATABASE_URL must use PostgreSQL')
const shopSlug = process.env.SHOP_SLUG?.trim()
if (!shopSlug || shopSlug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(shopSlug)) {
  throw new Error('SHOP_SLUG is required and must be a lowercase shop slug')
}
export const env = { port, databaseUrl, shopSlug }
