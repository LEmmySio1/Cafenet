import { readdir, readFile } from 'node:fs/promises'
import { matchesChecksum, migrationChecksum } from './checksums.js'
import { pool } from './database.js'

// Source SQL is retained in deployments; compiled JS resolves the same source directory.
const directory = new URL('../../src/database/migrations/', import.meta.url)
const client = await pool.connect()
try {
  await client.query('SELECT pg_advisory_lock(120012)')
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`)
  const filenames = (await readdir(directory)).filter(name => /^\d+_.*\.sql$/.test(name)).sort()
  if (filenames.length === 0) throw new Error('No SQL migrations found')
  const migrations = new Map(await Promise.all(filenames.map(async name =>
    [name, await readFile(new URL(name, directory), 'utf8')] as const,
  )))
  const applied = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations')
  const appliedNames = new Set<string>()
  for (const { name, checksum } of applied.rows) {
    const source = migrations.get(name)
    if (source === undefined) throw new Error(`Applied migration file is missing: ${name}`)
    if (!matchesChecksum(source, checksum)) throw new Error(`Applied migration was modified: ${name}`)
    appliedNames.add(name)
  }
  for (const name of filenames.slice(0, appliedNames.size)) {
    if (!appliedNames.has(name)) throw new Error(`Migration history is missing an earlier migration: ${name}`)
  }
  for (const [name, source] of migrations) {
    if (appliedNames.has(name)) continue
    const checksum = migrationChecksum(source)
    // Transaction boundaries belong to the runner so the ledger commits atomically.
    const sql = source.replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, '')
    await client.query('BEGIN')
    await client.query(sql)
    await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum])
    await client.query('COMMIT')
    console.log(`Applied ${name}`)
  }
} finally {
  // Closing the session releases its advisory lock and rolls back any unfinished migration.
  client.release(true)
  await pool.end()
}
