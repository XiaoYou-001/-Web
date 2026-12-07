import { createApp } from '../../server/app.js'
import { createPostgresStore } from '../../server/shared/storage/postgres.js'
const store = createPostgresStore(process.env.DATABASE_URL)
await store.initialize()
const server = createApp({ store, env: {} }).listen(0, '127.0.0.1', () => {
  process.send({ port: server.address().port })
})
process.on('message', async message => {
  if (message?.crashBeforeCommit) {
    await store.transaction('auth', async () => {
      await store.write(message.crashBeforeCommit, { id: message.crashBeforeCommit.slice(6), version: 1 })
      process.exit(91)
    })
  }
  if (message === 'stop') server.close(async () => { await store.close(); process.exit(0) })
})
