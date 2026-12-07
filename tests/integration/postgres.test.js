import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { createPostgresStore } from '../../server/shared/storage/postgres.js'
import { createServer } from 'node:http'

test('two processes preserve versions, claims and 100 idempotent receipts across restart', { timeout: 60000 }, async t => {
  assert.ok(process.env.DATABASE_URL, 'DATABASE_URL must point to an isolated test database')
  const workers = []
  async function worker() {
    const child = fork(new URL('./api-worker.mjs', import.meta.url), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    workers.push(child)
    const [info] = await once(child, 'message')
    return { child, base: 'http://127.0.0.1:' + info.port }
  }
  t.after(() => workers.forEach(child => child.kill()))
  const a = await worker(), b = await worker()
  async function request(node, path, body, token, method = 'POST') {
    const response = await fetch(node.base + '/api/' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    })
    return { status: response.status, data: await response.json() }
  }
  const phone = () => '139' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0')
  const owner = (await request(a, 'auth/register', { phone: phone(), password: 'test-only-pass' })).data
  const member = (await request(b, 'auth/register', { phone: phone(), password: 'test-only-pass' })).data
  const id = randomUUID()
  const path = 'collaboration/trips/' + id
  assert.equal((await request(a, 'collaboration/trips', { id, title: 'Reliability test' }, owner.token)).status, 201)
  const invite = (await request(a, path + '/invites', {}, owner.token)).data
  assert.equal((await request(b, 'collaboration/invites/accept', { code: invite.code }, member.token)).status, 200)
  const snapshot = (await request(a, path, null, owner.token, 'GET')).data.trip
  const updates = await Promise.all([a, b].map((node, i) => request(node, path, { version: snapshot.version, title: 'Title ' + i }, owner.token, 'PUT')))
  assert.deepEqual(updates.map(r => r.status).sort(), [200, 409])
  const task = (await request(a, path + '/tasks', { title: 'Exclusive task' }, owner.token)).data.task
  const claims = await Promise.all([request(a, path + '/tasks/' + task.id + '/claim', {}, owner.token), request(b, path + '/tasks/' + task.id + '/claim', {}, member.token)])
  assert.deepEqual(claims.map(r => r.status).sort(), [200, 409])
  const expense = { requestId: randomUUID(), title: 'Receipt', amountCents: 1001, participantIds: [owner.user.id, member.user.id] }
  const start = performance.now()
  const durations = []
  const receipts = await Promise.all(Array.from({ length: 100 }, async (_, i) => {
    const began = performance.now()
    const receipt = await request(i % 2 ? a : b, path + '/ledger/expenses', expense, owner.token)
    durations.push(performance.now() - began)
    return receipt
  }))
  assert.equal(receipts.filter(r => r.status === 201).length, 1)
  assert.equal(receipts.filter(r => r.status === 200).length, 99)
  durations.sort((a, b) => a - b)
  t.diagnostic(JSON.stringify({ concurrentRetries: 100, elapsedMs: Math.round(performance.now() - start), p95Ms: Math.round(durations[94]), errors: 0 }))
  // Proxy receives a committed response, then resets the downstream socket: real response loss.
  const lostExpense = { ...expense, requestId: randomUUID(), title: 'Lost response' }
  const proxy = createServer(async (_req, res) => {
    await request(a, path + '/ledger/expenses', lostExpense, owner.token)
    res.destroy()
  }).listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  try { await assert.rejects(fetch('http://127.0.0.1:' + proxy.address().port)) }
  finally { proxy.close() }
  assert.equal((await request(b, path + '/ledger/expenses', lostExpense, owner.token)).status, 200)
  a.child.kill(); b.child.kill()
  const restarted = await worker()
  const replay = await request(restarted, path + '/ledger/expenses', expense, owner.token)
  assert.equal(replay.status, 200)
  assert.equal(replay.data.trip.sharedLedger.expenses.length, 2)
  assert.equal(replay.data.trip.sharedLedger.totalCents, 2002)
  assert.equal((await request(restarted, path + '/ledger/expenses', { ...expense, amountCents: 999 }, owner.token)).status, 409)
})

test('transaction failure rolls back and database constraints reject duplicates', async () => {
  const store = createPostgresStore(process.env.DATABASE_URL)
  try {
    await store.initialize()
    const key = 'trips/' + randomUUID()
    await assert.rejects(store.transaction('auth', async () => {
      await store.write(key, { id: key.slice(6), version: 1 })
      throw new Error('injected storage failure')
    }))
    assert.equal(await store.read(key, null), null)
    const accountId = randomUUID(), phone = 'test-' + randomUUID()
    await store.query('INSERT INTO travel_accounts VALUES($1,$2,$3)', [accountId, phone, { id: accountId, phone }])
    await assert.rejects(store.query('INSERT INTO travel_accounts VALUES($1,$2,$3)', [randomUUID(), phone, {}]), { code: '23505' })
  } finally { await store.close() }
})

test('process death before commit leaves no partial trip', { timeout: 15000 }, async t => {
  const child = fork(new URL('./api-worker.mjs', import.meta.url), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
  t.after(() => child.kill())
  await once(child, 'message')
  const key = 'trips/' + randomUUID()
  const exited = once(child, 'exit')
  child.send({ crashBeforeCommit: key })
  assert.equal((await exited)[0], 91)
  const store = createPostgresStore(process.env.DATABASE_URL)
  try { assert.equal(await store.read(key, null), null) } finally { await store.close() }
})
