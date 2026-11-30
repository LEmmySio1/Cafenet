import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestAccount, createTestShop, readTestRows, withIntegrationApp } from './integrationTestApp.js'

test('attendance and schedules enforce one open shift per shop and employee visibility', async () => {
  await withIntegrationApp(async ({ pool, request, login, shopSlug }) => {
    const owner = await createTestAccount(pool)
    const employee = await createTestAccount(pool)
    const { shopId } = await createTestShop(pool, owner.userId, 'Asia/Manila', shopSlug)
    const { shopId: secondShop } = await createTestShop(pool, owner.userId, 'Pacific/Honolulu')
    const memberships = await pool.query<{ shop_id: string; membership_id: string }>(
      "INSERT INTO shop_memberships (shop_id, user_id, role) VALUES ($1, $3, 'EMPLOYEE'), ($2, $3, 'EMPLOYEE') RETURNING shop_id, membership_id",
      [shopId, secondShop, employee.userId],
    )
    const membership = memberships.rows.find(row => row.shop_id === shopId)
    const foreignMembership = memberships.rows.find(row => row.shop_id === secondShop)
    assert.ok(membership && foreignMembership)
    const ownerMember = await pool.query<{ membership_id: string }>(
      "SELECT membership_id FROM shop_memberships WHERE shop_id = $1 AND role = 'OWNER'", [shopId],
    )
    const ownerSession = await login(owner.email, owner.password)
    const employeeSession = await login(employee.email, employee.password)
    const workforce = `/shops/${shopId}/workforce`
    const other = `/shops/${secondShop}/workforce`

    assert.equal((await request('POST', `${workforce}/clock-out`, {}, employeeSession)).status, 409)
    assert.equal((await request('POST', `${workforce}/clock-in`, {}, ownerSession)).status, 204)
    const attempts = await Promise.all([
      request('POST', `${workforce}/clock-in`, {}, employeeSession),
      request('POST', `${workforce}/clock-in`, {}, employeeSession),
    ])
    assert.deepEqual(attempts.map(result => result.status).sort(), [204, 409])
    assert.equal((await request('POST', `${other}/clock-in`, {}, employeeSession)).status, 404)
    const legacy = await pool.query<{ id: string }>(
      'INSERT INTO attendance (shop_id,user_id,time_in) VALUES ($1,$2,NOW()) RETURNING attendance_id::text AS id',
      [secondShop, employee.userId],
    )
    const foreignAttendance = legacy.rows[0]?.id
    assert.ok(foreignAttendance)
    assert.equal((await request('GET', `${workforce}/attendance`, undefined, employeeSession)).status, 403)
    assert.equal((await request('GET', `${workforce}/my-attendance?from=2024-02-30`, undefined, employeeSession)).status, 400)
    const mine = await readTestRows(await request('GET', `${workforce}/my-attendance`, undefined, employeeSession))
    assert.equal((await request('GET', `${other}/my-attendance`, undefined, employeeSession)).status, 404)
    const all = await readTestRows(await request('GET', `${workforce}/attendance`, undefined, ownerSession))
    assert.equal(mine.length, 1)
    assert.notEqual(mine[0].id, foreignAttendance)
    assert.equal(all.length, 2)
    assert.ok(all.some(entry => entry.id === mine[0].id && entry.end === null))
    assert.ok(all.every(entry => entry.id !== foreignAttendance))

    const earlier = (offsetMinutes: number) => new Date(Date.now() + offsetMinutes * 60000).toISOString()
    const correction = { id: mine[0].id, start: earlier(-120), end: earlier(-30), reason: randomUUID() }
    assert.equal((await request('POST', `${workforce}/correct-attendance`, correction, employeeSession)).status, 403)
    assert.equal((await request('POST', `${workforce}/correct-attendance`, { ...correction, reason: '' }, ownerSession)).status, 400)
    assert.equal((await request('POST', `${workforce}/correct-attendance`, { ...correction, id: foreignAttendance }, ownerSession)).status, 404)
    assert.equal((await request('POST', `${workforce}/correct-attendance`, correction, ownerSession)).status, 204)
    const corrected = await readTestRows(await request('GET', `${workforce}/my-attendance`, undefined, employeeSession))
    assert.equal(corrected[0]?.start, correction.start)
    assert.equal(corrected[0]?.end, correction.end)
    assert.equal((await request('POST', `${workforce}/clock-out`, {}, employeeSession)).status, 409)
    assert.equal((await request('POST', `${other}/clock-out`, {}, employeeSession)).status, 404)
    assert.equal((await pool.query('SELECT time_out FROM attendance WHERE attendance_id = $1', [foreignAttendance])).rows[0]?.time_out, null)

    const shift = { membershipId: membership.membership_id, start: earlier(60), end: earlier(120), notes: randomUUID() }
    assert.equal((await request('POST', `${workforce}/assign-shift`, shift, employeeSession)).status, 403)
    assert.equal((await request('POST', `${workforce}/assign-shift`, { ...shift, membershipId: foreignMembership.membership_id }, ownerSession)).status, 400)
    assert.equal((await request('POST', `${workforce}/assign-shift`, { ...shift, end: shift.start }, ownerSession)).status, 400)
    assert.equal((await request('POST', `${workforce}/assign-shift`, shift, ownerSession)).status, 204)
    assert.equal((await request('POST', `${workforce}/assign-shift`, { ...shift, start: earlier(-120), end: earlier(-60) }, ownerSession)).status, 204)
    assert.equal((await request('POST', `${workforce}/assign-shift`, { ...shift, membershipId: ownerMember.rows[0]?.membership_id }, ownerSession)).status, 204)
    assert.equal((await request('GET', `${workforce}/schedules`, undefined, employeeSession)).status, 403)
    const upcoming = await readTestRows(await request('GET', `${workforce}/my-schedule`, undefined, employeeSession))
    assert.deepEqual(upcoming.map(item => [item.start, item.end, item.notes]), [[shift.start, shift.end, shift.notes]])
    assert.equal((await readTestRows(await request('GET', `${workforce}/schedules`, undefined, ownerSession))).length, 3)
    assert.equal((await request('GET', `${other}/my-schedule`, undefined, employeeSession)).status, 404)

    const audits = await pool.query(
      `SELECT action, user_id, shop_id, new_values FROM audit_logs
       WHERE action IN ('CORRECT_ATTENDANCE', 'ASSIGN_SHIFT') ORDER BY audit_id`,
    )
    assert.deepEqual(audits.rows.map(item => item.action), ['CORRECT_ATTENDANCE', 'ASSIGN_SHIFT', 'ASSIGN_SHIFT', 'ASSIGN_SHIFT'])
    assert.ok(audits.rows.every(item => item.user_id === owner.userId && item.shop_id === shopId))
    assert.deepEqual(audits.rows[0]?.new_values, { start: correction.start, end: correction.end, reason: correction.reason })
  })
})
