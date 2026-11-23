import { Pool } from 'pg'
import { env } from '../config/env.js'
export const pool = new Pool({ connectionString: env.databaseUrl, connectionTimeoutMillis: 5000 })
pool.on('error', () => console.error('An idle database connection failed'))
