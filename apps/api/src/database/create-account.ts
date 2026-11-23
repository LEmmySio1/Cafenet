import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { Writable } from 'node:stream'
import { hashPassword } from '../auth/passwords.js'
import { pool } from './database.js'

// Operator tool for first accounts while registration and invitations are not built. Never script passwords into it.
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
  console.log('Access to grant:\n  1) Platform administrator (root access for the system developer)\n  2) Owner of a new shop\n  3) Manager or employee of an existing shop')
  const access = await ask('Choose 1, 2 or 3: ', value => ['1', '2', '3'].includes(value) ? null : 'Choose 1, 2 or 3.')
  const slugRule = (value: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 100 ? null : 'Use lowercase letters, numbers and single hyphens, for example twelve-coffee-digos.'
  const shopName = access === '2' ? await ask('Shop name: ', required(150)) : ''
  const slug = access === '1' ? '' : await ask('Shop address (slug): ', slugRule)
  const role = access === '3' ? await ask('Role (MANAGER or EMPLOYEE): ', value => ['MANAGER', 'EMPLOYEE'].includes(value.toUpperCase()) ? null : 'Enter MANAGER or EMPLOYEE.') : 'OWNER'

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    let userId = existing.rows[0]?.user_id
    if (!userId && newUser) {
      // users.role_id is a legacy global role; workspace access comes from shop memberships.
      const created = await client.query<{ user_id: string }>(
        `INSERT INTO users (role_id, first_name, last_name, email, password_hash)
         SELECT role_id, $1, $2, $3, $4 FROM roles WHERE code = 'EMPLOYEE' RETURNING user_id::text`,
        [newUser.firstName, newUser.lastName, email, newUser.passwordHash])
      userId = created.rows[0]?.user_id
      if (!userId) throw new Error('The EMPLOYEE role is missing from the roles table.')
    }
    if (access === '1') {
      await client.query('INSERT INTO platform_administrators (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET is_active = TRUE', [userId])
    } else if (access === '2') {
      // Operator-created shops skip the review queue; shops from public registration must go through review.
      const shop = await client.query<{ shop_id: string }>(
        "INSERT INTO shops (name, slug, created_by_user_id, status) VALUES ($1, $2, $3, 'ACTIVE') RETURNING shop_id::text", [shopName, slug, userId])
      await client.query("INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, 'OWNER')", [shop.rows[0]!.shop_id, userId])
    } else {
      const shop = await client.query<{ shop_id: string }>("SELECT shop_id::text FROM shops WHERE slug = $1 AND status <> 'CLOSED'", [slug])
      if (!shop.rows[0]) throw new Error('No open shop uses that address.')
      const added = await client.query('INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (shop_id, user_id) DO NOTHING', [shop.rows[0].shop_id, userId, role.toUpperCase()])
      if (added.rowCount === 0) throw new Error('This account is already a member of that shop. Its role was not changed.')
    }
    await client.query('COMMIT')
    console.log('Account access saved. Sign in from the web portal.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
} catch (error) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  console.error(code === '23505' ? 'That shop address is already taken.' : code === '42P01' ? 'Required tables are missing. Apply the database migrations first.' : error instanceof Error ? error.message : 'Account creation failed.')
  process.exitCode = 1
} finally {
  prompt.close()
  await pool.end()
}
