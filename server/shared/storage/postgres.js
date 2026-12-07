import pg from 'pg'
import { AsyncLocalStorage } from 'node:async_hooks'
import { isDeepStrictEqual } from 'node:util'

// Transactions are request-scoped; no response is released until COMMIT succeeds.
let fileQueue = Promise.resolve()
export function createPostgresStore(connectionString) {
  const context = new AsyncLocalStorage()
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000 })
  pool.on('error', () => console.warn('Database idle connection lost; requests will reconnect'))
  const query = (sql, args) => (context.getStore() || pool).query(sql, args)
  async function initialize() {
    await transaction('auth', () => query(`
      CREATE TABLE IF NOT EXISTS travel_documents (key text PRIMARY KEY, value jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS travel_accounts (id text PRIMARY KEY, phone text UNIQUE NOT NULL, value jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS travel_sessions (id text PRIMARY KEY, account_id text NOT NULL REFERENCES travel_accounts(id), value jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS travel_expenses (
        trip_id text NOT NULL, payer_id text NOT NULL, request_id text NOT NULL, value jsonb NOT NULL,
        PRIMARY KEY(trip_id,payer_id,request_id));
    `))
  }
  async function transaction(key, action) {
    if (context.getStore()) return action()
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      client.afterCommit = []
      await client.query("SET LOCAL lock_timeout = '5s'")
      await client.query("SET LOCAL statement_timeout = '10s'")
      // Shared auth lock protects authentication against concurrent logout/profile changes.
      await client.query(key === 'auth' ? 'SELECT pg_advisory_xact_lock(hashtext($1))' : 'SELECT pg_advisory_xact_lock_shared(hashtext($1))', ['travel:auth'])
      if (key !== 'auth') await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['travel:' + key])
      const result = await context.run(client, action)
      await client.query('COMMIT')
      for (const effect of client.afterCommit) { try { effect() } catch { /* best-effort external notification */ } }
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally { client.release() }
  }
  async function read(key, fallback) {
    if (key === 'accounts' || key === 'sessions') {
      const table = key === 'accounts' ? 'travel_accounts' : 'travel_sessions'
      const { rows } = await query(`SELECT id, value FROM ${table}`)
      return Object.fromEntries(rows.map(row => [row.id, row.value]))
    }
    const { rows } = await query('SELECT value FROM travel_documents WHERE key=$1' + (context.getStore() ? ' FOR UPDATE' : ''), [key])
    return rows[0]?.value ?? fallback
  }
  async function write(key, value) {
    if (!context.getStore()) throw new Error('Writes require a transaction')
    if (key === 'accounts' || key === 'sessions') {
      const table = key === 'accounts' ? 'travel_accounts' : 'travel_sessions'
      const previous = await read(key, {})
      for (const [id, record] of Object.entries(value)) {
        if (isDeepStrictEqual(previous[id], record)) continue
        if (key === 'accounts') await query('INSERT INTO travel_accounts VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET phone=$2,value=$3', [id, record.phone, record])
        else await query('INSERT INTO travel_sessions VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET account_id=$2,value=$3', [id, record.accountId, record])
      }
      await query(`DELETE FROM ${table} WHERE NOT(id = ANY($1::text[]))`, [Object.keys(value)])
      return
    }
    const previous = await read(key, null)
    if (previous && value.version !== previous.version + 1) throw new Error('Invalid trip revision')
    await query('INSERT INTO travel_documents VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2', [key, value])
    const originalExpenses = new Map((previous?.sharedExpenses || []).map(item => [item.payerId + ':' + item.requestId, item]))
    for (const expense of value.sharedExpenses || []) {
      const original = originalExpenses.get(expense.payerId + ':' + expense.requestId)
      if (original) {
        if (!isDeepStrictEqual(original, expense)) throw new Error('Persisted expense is immutable')
        continue
      }
      const result = await query(`INSERT INTO travel_expenses VALUES($1,$2,$3,$4)
        ON CONFLICT(trip_id,payer_id,request_id) DO UPDATE SET value=travel_expenses.value
        RETURNING value`, [value.id, expense.payerId, expense.requestId, expense])
      if (!isDeepStrictEqual(result.rows[0].value, expense)) throw new Error('Persisted expense is immutable')
    }
  }
  async function list() {
    return (await query("SELECT key FROM travel_documents WHERE key LIKE 'trips/%' ORDER BY key")).rows.map(row => row.key)
  }
  const afterCommit = effect => {
    const client = context.getStore()
    if (client) client.afterCommit.push(effect)
    else effect()
  }
  return { initialize, transaction, read, write, list, close: () => pool.end(), query, afterCommit }
}

export async function transactionalResponse(store, key, res, action) {
  if (!store) {
    const pending = fileQueue.then(() => action(res))
    fileQueue = pending.catch(() => {})
    return pending
  }
  let status = 200, body, ended = false
  const deferred = {
    status(code) { status = code; return this },
    json(value) { body = value; return this },
    end() { ended = true; return this }
  }
  await store.transaction(key, () => action(deferred))
  if (ended) res.status(status).end()
  else res.status(status).json(body)
}
