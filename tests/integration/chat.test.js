import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { signChatToken } from '../../server/domains/collaboration/collaboration.js'

test('real sockets recover durable acknowledgements after process kill and reject conflicting retries', { skip: !process.env.CHAT_BINARY, timeout: 45000 }, async t => {
  const port = 18081, secret = 'integration-chat-secret-only', room = 'trip-' + randomUUID()
  let child
  async function start() {
    child = spawn(process.env.CHAT_BINARY, [], { env: { ...process.env, CHAT_LISTEN_ADDR: '127.0.0.1:' + port, CHAT_AUTH_SECRET: secret }, stdio: 'ignore' })
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error('Chat exited before readiness')
      try { await fetch('http://127.0.0.1:' + port + '/history'); return } catch { await delay(100) }
    }
    throw new Error('Chat startup timeout')
  }
  t.after(() => child?.kill())
  const sockets = []
  t.after(() => sockets.forEach(ws => ws.close()))
  async function connect(user) {
    const signed = signChatToken({ secret, accountId: user, name: user, roomId: room })
    const url = new URL('ws://127.0.0.1:' + port + '/ws')
    for (const [key, value] of Object.entries({ token: signed.token, roomId: room, userId: user, username: user })) url.searchParams.set(key, value)
    const ws = new WebSocket(url); sockets.push(ws)
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('socket failed')) })
    return { ws, token: signed.token }
  }
  const message = (ws, id) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ws.removeEventListener('message', handler); reject(new Error('message timeout')) }, 5000)
    const handler = event => { const data = JSON.parse(event.data); if (data.id === id) { clearTimeout(timer); ws.removeEventListener('message', handler); resolve(data) } }
    ws.addEventListener('message', handler)
  })
  await start()
  const a = await connect('sender'), b = await connect('receiver')
  const payload = { type: 'message', id: randomUUID(), content: 'durable message' }
  const ack = message(a.ws, payload.id), delivery = message(b.ws, payload.id)
  a.ws.send(JSON.stringify(payload))
  assert.equal((await ack).durable, true)
  assert.equal((await delivery).content, payload.content)
  const exited = once(child, 'exit'); child.kill(); await exited
  await start()
  const again = await connect('sender'), receiver = await connect('receiver')
  let duplicates = 0
  receiver.ws.addEventListener('message', event => { if (JSON.parse(event.data).id === payload.id) duplicates++ })
  const replay = message(again.ws, payload.id)
  again.ws.send(JSON.stringify(payload))
  assert.equal((await replay).durable, true)
  await delay(150); assert.equal(duplicates, 0)
  const conflict = message(again.ws, payload.id)
  again.ws.send(JSON.stringify({ ...payload, content: 'different' }))
  assert.equal((await conflict).type, 'error')
  const history = await fetch(`http://127.0.0.1:${port}/history?roomId=${room}&token=${again.token}`).then(r => r.json())
  assert.equal(history.messages.length, 1)
  assert.equal(history.messages[0].content, payload.content)
})
