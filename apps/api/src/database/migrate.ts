import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { pool } from './database.js'

// Source SQL is retained in deployments; compiled JS resolves the same source directory.
const directory = new URL('../../src/database/migrations/', import.meta.url)
const client = await pool.connect()
try {
  await client.query('SELECT pg_advisory_lock(120012)')
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`)
  const files = (await readdir(directory)).filter(name => /^\d+_.*\.sql$/.test(name)).sort()
  for (const name of files) {
    const source = await readFile(new URL(name, directory), 'utf8')
    const checksum = createHash('sha256').update(source).digest('hex')
    const applied = await client.query<{ checksum: string }>('SELECT checksum FROM schema_migrations WHERE name = $1', [name])
    if (applied.rows[0]) {
      if (applied.rows[0].checksum !== checksum) throw new Error(`Applied migration was modified: ${name}`)
      continue
    }
    // Transaction boundaries belong to the runner so the ledger commits atomically.
    const sql = source.replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, '')
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum])
      await client.query('COMMIT')
      console.log(`Applied ${name}`)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  }
} finally {
  await client.query('SELECT pg_advisory_unlock(120012)')
  client.release()
  await pool.end()
}
