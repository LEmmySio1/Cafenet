import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Client, type Pool } from 'pg'
import { hashPassword } from './auth/passwords.js'

type TestApi = {
  pool: Pool
  shopSlug: string
  request: (method: string, path: string, body?: object, token?: string) => Promise<Response>
  login: (email: string, password: string) => Promise<string>
}

// The test runner isolates integration test files, each with its own app pool and database.
export async function withIntegrationApp(run: (api: TestApi) => Promise<void>): Promise<void> {
  const testUrl = process.env.TEST_DATABASE_URL
  assert.ok(testUrl, 'Set TEST_DATABASE_URL to a maintenance connection on a disposable PostgreSQL server with CREATEDB')
  const databaseUrl = new URL(testUrl)
  const databaseName = `cafenet_test_${randomUUID().replaceAll('-', '')}`
  const shopSlug = `test-${randomUUID()}`
  const admin = new Client({ connectionString: testUrl, connectionTimeoutMillis: 5000 })
  let created = false
  let pool: Pool | undefined

  try {
    await admin.connect()
    await admin.query(`CREATE DATABASE "${databaseName}"`)
    created = true
    databaseUrl.pathname = `/${databaseName}`
    process.env.DATABASE_URL = databaseUrl.href
    process.env.SHOP_SLUG = shopSlug
    await promisify(execFile)(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('./database/migrate.ts', import.meta.url))], {
      timeout: 15000,
    })
    const { createApp } = await import('./app.js')
    pool = (await import('./database/database.js')).pool
    const server = createServer(createApp())
    try {
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      assert.ok(address && typeof address !== 'string')
      const request: TestApi['request'] = (method, path, body, token) => fetch(`http://127.0.0.1:${address.port}${path}`, {
        method,
        headers: {
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      const login: TestApi['login'] = async (email, password) => {
        const response = await request('POST', '/auth/login', { email, password })
        assert.equal(response.status, 200)
        const body: unknown = await response.json()
        assert.ok(body && typeof body === 'object' && 'token' in body && typeof body.token === 'string')
        return body.token
      }
      await run({ pool, request, login, shopSlug })
    } finally {
      server.closeAllConnections()
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  } finally {
    try {
      await pool?.end()
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${databaseName}"`)
      } finally {
        await admin.end()
      }
    }
  }
}

type TestAccount = { userId: string; email: string; password: string }

export async function createTestAccount(pool: Pool): Promise<TestAccount> {
  const email = `${randomUUID()}@example.invalid`
  const password = randomUUID()
  const result = await pool.query<{ userId: string }>(
    `INSERT INTO users (role_id, first_name, last_name, email, password_hash)
     SELECT role_id, $1, $2, $3, $4 FROM roles WHERE code = 'EMPLOYEE' RETURNING user_id::text AS "userId"`,
    ['First', 'Last', email, await hashPassword(password)],
  )
  assert.ok(result.rows[0])
  return { ...result.rows[0], email, password }
}

export async function createTestShop(pool: Pool, ownerId: string, timezone: string, slug?: string) {
  const name = slug ?? randomUUID()
  const result = await pool.query<{ shopId: string }>(
    `WITH shop AS (
       INSERT INTO shops (name, slug, created_by_user_id, status, timezone)
       VALUES ($1, $1, $2, 'ACTIVE', $3) RETURNING shop_id
     )
     INSERT INTO shop_memberships (shop_id, user_id, role)
     SELECT shop_id, $2, 'OWNER' FROM shop RETURNING shop_id::text AS "shopId"`,
    [name, ownerId, timezone],
  )
  assert.ok(result.rows[0])
  return { ...result.rows[0], name }
}

type Row = Record<string, unknown>

export async function readTestRows(response: Response): Promise<Row[]> {
  assert.equal(response.status, 200)
  const data: unknown = await response.json()
  assert.ok(Array.isArray(data))
  assert.ok(data.every((item: unknown) => item && typeof item === 'object' && !Array.isArray(item)))
  return data as Row[]
}

export async function readTestRow(response: Response, status: number): Promise<Row> {
  assert.equal(response.status, status)
  const data: unknown = await response.json()
  assert.ok(data && typeof data === 'object' && !Array.isArray(data))
  return data as Row
}

export async function createTestIngredient(pool: Pool, shopId: string, minimumStock: string = '0.000') {
  const result = await pool.query<{ ingredientId: string; name: string }>(
    `INSERT INTO ingredients (shop_id, unit_id, name, minimum_stock, target_stock)
     SELECT $1, unit_id, $2, $3, $3 FROM units ORDER BY unit_id LIMIT 1
     RETURNING ingredient_id::text AS "ingredientId", name`,
    [shopId, randomUUID(), minimumStock],
  )
  assert.ok(result.rows[0])
  return result.rows[0]
}

export async function receiveTestStock(
  pool: Pool, shopId: string, userId: string, ingredientId: string,
  batches: { quantity: string; daysUntilExpiry: number }[],
) {
  const result = await pool.query<{ batchId: string; daysUntilExpiry: number }>(
    `WITH restock AS (
       INSERT INTO restocks (shop_id, received_by_user_id, received_at)
       VALUES ($1, $2, NOW()) RETURNING restock_id
     ), items AS (
       INSERT INTO restock_items (shop_id, restock_id, ingredient_id, quantity_received, unit_cost)
       SELECT $1, restock_id, $3, b.quantity, 1 FROM restock
       CROSS JOIN unnest($4::numeric[]) WITH ORDINALITY AS b(quantity, position)
       ORDER BY b.position
       RETURNING restock_item_id, quantity_received
     ), mapped AS (
       SELECT restock_item_id, quantity_received,
         $5::integer[] AS offsets, row_number() OVER (ORDER BY restock_item_id)::int AS idx
       FROM items
     ), shop_day AS (
       SELECT (CURRENT_TIMESTAMP AT TIME ZONE timezone)::date AS day FROM shops WHERE shop_id = $1
     ), created AS (
       INSERT INTO ingredient_batches (shop_id, restock_item_id, batch_code, quantity_received, quantity_remaining, expiry_date)
       SELECT $1, restock_item_id, restock_item_id::text, quantity_received, quantity_received, day + offsets[idx]
       FROM mapped CROSS JOIN shop_day RETURNING batch_id, expiry_date, restock_item_id
     ), recorded AS (
       INSERT INTO stock_movements (shop_id, batch_id, recorded_by_user_id, movement_type, quantity_change)
       SELECT $1, batch_id, $2, 'RESTOCK', quantity_received FROM created JOIN items USING (restock_item_id)
     )
     SELECT batch_id::text AS "batchId", expiry_date - day AS "daysUntilExpiry" FROM created CROSS JOIN shop_day
     ORDER BY expiry_date, batch_id`,
    [shopId, userId, ingredientId, batches.map(batch => batch.quantity), batches.map(batch => batch.daysUntilExpiry)],
  )
  assert.equal(result.rowCount, batches.length)
  return result.rows
}
