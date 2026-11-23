import { pool } from './database.js'
try {
  const result = await pool.query('SELECT current_database() AS database, current_schema() AS schema')
  const tables = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")
  console.log(JSON.stringify({ connected: true, ...result.rows[0], tables: tables.rows.map(row => row.tablename) }, null, 2))
} catch (error) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNKNOWN'
  console.error(JSON.stringify({ connected: false, code, message: 'Database connection failed. Check backend DATABASE_URL and PostgreSQL availability.' }))
  process.exitCode = 1
} finally { await pool.end() }
