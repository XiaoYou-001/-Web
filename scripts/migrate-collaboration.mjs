import { readFile, readdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createPostgresStore } from '../server/shared/storage/postgres.js'

// Stop old writers and back up the JSON directory before running this command.
const directory = resolve(process.argv[2] || 'logs/runtime/collaboration')
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const store = createPostgresStore(process.env.DATABASE_URL)
const read = async (path, fallback) => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (error) { if (error.code === 'ENOENT') return fallback; throw error }
}
try {
  await store.initialize()
  const accounts = await read(join(directory, 'accounts.json'), {})
  const sessions = await read(join(directory, 'sessions.json'), {})
  const names = await readdir(join(directory, 'trips')).catch(error => { if (error.code === 'ENOENT') return []; throw error })
  const trips = await Promise.all(names.filter(name => /^[\w-]+\.json$/.test(name)).map(name => read(join(directory, 'trips', name))))
  for (const [id, account] of Object.entries(accounts)) {
    if (account.id !== id || !/^1[3-9]\d{9}$/.test(account.phone) || !/^[a-f0-9]{32}$/i.test(account.salt) || !/^[a-f0-9]{128}$/i.test(account.passwordHash)) throw new Error('Invalid source account; source files remain untouched')
  }
  for (const trip of trips) {
    if (!/^[\w-]{1,64}$/.test(trip.id) || !Number.isInteger(trip.version) || trip.version < 1 ||
      ['members', 'candidates', 'votes', 'comments', 'tasks', 'invites'].some(key => !Array.isArray(trip[key])) ||
      trip.members.some(member => !accounts[member.accountId])) throw new Error('Invalid source trip; source files remain untouched')
  }
  await store.transaction('auth', async () => {
    if (Object.keys(await store.read('accounts', {})).length || (await store.list()).length) throw new Error('Destination must be empty; restore into a separate database')
    await store.write('accounts', accounts)
    await store.write('sessions', sessions)
    for (const trip of trips) await store.write('trips/' + trip.id, trip)
    for (const trip of trips) {
      const row = await store.read('trips/' + trip.id)
      if (row.version !== trip.version || row.members.length !== trip.members.length || (row.sharedExpenses || []).reduce((sum, item) => sum + item.amountCents, 0) !== (trip.sharedExpenses || []).reduce((sum, item) => sum + item.amountCents, 0)) throw new Error('Migration verification failed')
    }
  })
  console.log(JSON.stringify({ accounts: Object.keys(accounts).length, sessions: Object.keys(sessions).length, trips: trips.length, verified: true }))
} finally { await store.close() }
