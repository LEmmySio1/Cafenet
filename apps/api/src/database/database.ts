import { Pool } from 'pg'
import { env } from '../config/env.js'
export const pool = new Pool({ connectionString: env.databaseUrl, connectionTimeoutMillis: 5000 })
export async function isDatabaseReady(): Promise<boolean> {
  const client = await pool.connect().catch(() => null)
  if (!client) return false
  const probe = { text: 'SELECT 1', query_timeout: 2000 }
  try {
    await client.query(probe)
    client.release()
    return true
  } catch {
    client.release(true)
    return false
  }
}
pool.on('error', () => console.error('An idle database connection failed'))
