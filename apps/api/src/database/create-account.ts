import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { Writable } from 'node:stream'
import { hashPassword } from '../auth/passwords.js'
import { createAccount } from '../app/models/accounts.js'
import { env } from '../config/env.js'
import { pool } from './database.js'

// Operator tool for the configured shop's first owner and staff accounts. Never script passwords into it.
// Readline echoes typing through this stream, so muting it hides passwords in a real terminal.
let hidden = false
const output = new Writable({ write(chunk, encoding, done) { if (!hidden) stdout.write(chunk, encoding); done() } })
const prompt = createInterface({ input: stdin, output, terminal: stdin.isTTY === true })

async function ask(question: string, check: (value: string) => string | null): Promise<string> {
  for (;;) {
    const value = (await prompt.question(question)).trim()
    const problem = check(value)
    if (!problem) return value
    console.log(problem)
  }
}
async function askPassword(question: string): Promise<string> {
  if (!stdin.isTTY) return prompt.question(question)
  stdout.write(question)
  hidden = true
  try { return await prompt.question('') } finally { hidden = false; stdout.write('\n') }
}
const required = (max: number) => (value: string) => value && value.length <= max ? null : `Enter 1 to ${max} characters.`

try {
  const slug = env.shopSlug
  const configured = await pool.query<{ status: string }>('SELECT status FROM shops WHERE slug = $1', [slug])
  const initializing = configured.rows[0] === undefined
  if (!initializing && configured.rows[0]?.status !== 'ACTIVE') throw new Error('The configured shop is inactive.')
  if (!stdin.isTTY) console.log('Warning: this terminal cannot hide typed passwords. Use Command Prompt or PowerShell to hide them.')
  const email = (await ask('Email: ', value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 255 ? null : 'Enter a valid email address.')).toLowerCase()
  const existing = await pool.query<{ user_id: string }>('SELECT user_id::text FROM users WHERE LOWER(email) = $1', [email])
  let newUser: { firstName: string; lastName: string; passwordHash: string } | null = null
  if (existing.rows[0]) console.log('This email already has an account. Its password will not change.')
  else {
    const firstName = await ask('First name: ', required(100))
    const lastName = await ask('Last name: ', required(100))
    for (;;) {
      const password = await askPassword('Password (at least 12 characters): ')
      if (password !== await askPassword('Repeat password: ')) { console.log('Passwords do not match.'); continue }
      try { newUser = { firstName, lastName, passwordHash: await hashPassword(password) }; break }
      catch (error) { console.log(error instanceof Error ? error.message : 'Invalid password.') }
    }
  }
  const shopName = initializing ? await ask('Name of the configured shop: ', required(150)) : null
  const role = initializing ? 'OWNER' : (await ask('Role (MANAGER or EMPLOYEE): ',
    value => ['MANAGER', 'EMPLOYEE'].includes(value.toUpperCase()) ? null : 'Enter MANAGER or EMPLOYEE.')).toUpperCase()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('cafenet-shop-bootstrap:' || $1::text, 0))", [slug])
    const { rows } = await client.query<{ shopId: string; status: string }>(
      'SELECT shop_id::text AS "shopId", status FROM shops WHERE slug = $1 FOR NO KEY UPDATE', [slug])
    const configuredShop = rows[0]
    if (initializing === Boolean(configuredShop) || (configuredShop && configuredShop.status !== 'ACTIVE')) {
      throw new Error('The configured shop has changed. Run the command again.')
    }
    let userId = existing.rows[0]?.user_id
    if (userId) {
      const active = await client.query(
        'SELECT 1 FROM users WHERE user_id = $1 AND LOWER(email) = $2 AND is_active FOR UPDATE', [userId, email],
      )
      if (!active.rowCount) throw new Error('This account changed or is inactive. Access was not granted.')
    } else if (newUser) {
      userId = await createAccount(client, { ...newUser, email })
    }
    if (!userId) throw new Error('Account was not created.')
    let shopId = configuredShop?.shopId
    if (!shopId) {
      const shop = await client.query<{ shopId: string }>(
        "INSERT INTO shops (name, slug, created_by_user_id, status) VALUES ($1, $2, $3, 'ACTIVE') RETURNING shop_id::text AS \"shopId\"",
        [shopName, slug, userId])
      shopId = shop.rows[0]!.shopId
    }
    const added = await client.query(
      'INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (shop_id, user_id) DO NOTHING',
      [shopId, userId, role])
    if (!added.rowCount) throw new Error('This account already belongs to the configured shop. Its role was not changed.')
    await client.query('COMMIT')
    console.log('Account access saved. Sign in from the web portal.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
} catch (error) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  const constraint = error && typeof error === 'object' && 'constraint' in error ? error.constraint : null
  if (code === '23505' && constraint === 'shops_slug_key') console.error('That shop address is already taken.')
  else if (code === '23505' && (constraint === 'users_email_key' || constraint === 'users_email_case_insensitive'))
    console.error('That email now has an account. Run the command again to grant access to the existing account.')
  else if (code === '42P01') console.error('Required tables are missing. Apply the database migrations first.')
  else console.error(error instanceof Error ? error.message : 'Account creation failed.')
  process.exitCode = 1
} finally {
  prompt.close()
  await pool.end()
}
