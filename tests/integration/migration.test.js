import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createPostgresStore } from '../../server/shared/storage/postgres.js'

test('JSON migration preserves accounts, membership, revisions and integer ledger totals', async () => {
  const admin = createPostgresStore(process.env.DATABASE_URL)
  const schema = 'migration_' + randomUUID().replaceAll('-', '')
  const directory = await mkdtemp(join(tmpdir(), 'travel-migration-'))
  const url = new URL(process.env.DATABASE_URL); url.searchParams.set('options', '-csearch_path=' + schema)
  const destination = createPostgresStore(url.href)
  try {
    await admin.query(`CREATE SCHEMA ${schema}`)
    await mkdir(join(directory, 'trips'))
    await writeFile(join(directory, 'accounts.json'), JSON.stringify({ a: { id: 'a', phone: '13900000000', nickname: '迁移测试', salt: 'a'.repeat(32), passwordHash: 'b'.repeat(128) } }))
    await writeFile(join(directory, 'sessions.json'), JSON.stringify({ hash: { accountId: 'a', expiresAt: 9999999999999 } }))
    const trip = { id: 'migrated', version: 7, members: [{ accountId: 'a', role: 'owner' }], candidates: [], votes: [], comments: [], tasks: [], invites: [], sharedExpenses: [{ payerId: 'a', requestId: 'original', amountCents: 1001 }] }
    await writeFile(join(directory, 'trips', 'migrated.json'), JSON.stringify(trip))
    const args = ['scripts/migrate-collaboration.mjs', directory]
    await promisify(execFile)(process.execPath, args, { env: { ...process.env, DATABASE_URL: url.href } })
    assert.deepEqual(await destination.read('trips/migrated'), trip)
    assert.equal((await destination.read('accounts')).a.passwordHash, 'b'.repeat(128))
    assert.equal((await destination.query('SELECT count(*)::int AS n FROM travel_expenses')).rows[0].n, 1)
    await assert.rejects(promisify(execFile)(process.execPath, args, { env: { ...process.env, DATABASE_URL: url.href } }))
    assert.deepEqual(await destination.read('trips/migrated'), trip)
  } finally {
    await destination.close()
    await admin.query(`DROP SCHEMA ${schema} CASCADE`)
    await admin.close()
    assert.ok(directory.startsWith(join(tmpdir(), 'travel-migration-')))
    await rm(directory, { recursive: true, force: true })
  }
})
