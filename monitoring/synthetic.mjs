import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

export async function probeBusiness({ base, wsBase, phone, password, tripId = 'monitor-synthetic', ai = false }) {
  const request = async (path, body, token, method = 'POST') => {
    const response = await fetch(new URL('/api/' + path, base), {
      method, signal: AbortSignal.timeout(45000), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    })
    const data = await response.json()
    if (!response.ok) { const error = new Error('HTTP ' + response.status); error.code = data.code; throw error }
    return data
  }
  let stage = 'authentication'
  const started = performance.now()
  try {
  let login
  try { login = await request('auth/login', { phone, password }) }
  catch (error) { if (error.code !== 'INVALID_CREDENTIALS') throw error; login = await request('auth/register', { phone, password, nickname: '业务探测专用' }) }
  const { token, user } = login
  stage = 'collaboration-write-read'
  const path = 'collaboration/trips/' + tripId
  try { await request('collaboration/trips', { id: tripId, title: '业务探测隔离空间' }, token) }
  catch (error) { if (error.code !== 'TRIP_EXISTS') throw error }
  // Bounded comments exercise a real transactional write every run; ledger replay exercises idempotency.
  const nonce = randomUUID()
  const written = await request(path + '/comments', { content: nonce }, token)
  const read = await request(path, null, token, 'GET')
  if (!read.trip.comments.some(item => item.id === written.comment.id && item.content === nonce)) throw new Error('collaboration readback failed')
  await request(path + '/comments/' + written.comment.id, null, token, 'DELETE')
  stage = 'ledger-idempotency'
  const receipt = { requestId: 'monitor-receipt', title: '探测账本', amountCents: 1, participantIds: [user.id] }
  await request(path + '/ledger/expenses', receipt, token)
  const replay = await request(path + '/ledger/expenses', receipt, token)
  if (replay.trip.sharedLedger.expenses.filter(item => item.requestId === receipt.requestId).length !== 1) throw new Error('ledger replay failed')
  stage = 'durable-chat-delivery'
  const signed = await request(path + '/chat-token', {}, token)
  const url = new URL('/ws', wsBase)
  url.searchParams.set('token', signed.token); url.searchParams.set('roomId', signed.roomId)
  url.searchParams.set('userId', user.id); url.searchParams.set('username', user.nickname)
  const sender = new WebSocket(url), receiver = new WebSocket(url)
  try {
    const open = ws => new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('WebSocket open failed')), { once: true }) })
    await Promise.race([Promise.all([open(sender), open(receiver)]), new Promise((_, reject) => setTimeout(() => reject(new Error('WebSocket timeout')), 10000).unref())])
    const delivered = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('message delivery timeout')), 10000)
      receiver.addEventListener('message', event => {
        const message = JSON.parse(event.data)
        if (message.id === nonce && message.content === nonce && message.durable === true) { clearTimeout(timer); resolve() }
      })
    })
    sender.send(JSON.stringify({ type: 'message', id: nonce, content: nonce }))
    await delivered
  } finally { sender.close(); receiver.close() }
  if (ai) {
    stage = 'ai-generation'
    const plan = { destination: '北京', startDate: '2030-01-01', endDate: '2030-01-01', budget: 1000, persons: 1, preferences: ['culture'], pace: 'easy' }
    const generated = await request('ai/itinerary', plan)
    if (!generated.days?.length || generated.validation?.issues?.length) throw new Error('AI generation failed')
  }
  return { ok: true, durationMs: Math.round(performance.now() - started), checkedAt: new Date().toISOString(), checks: ['collaboration-write-read', 'ledger-idempotency', 'durable-chat-delivery', ...(ai ? ['ai-generation'] : [])] }
  } catch (error) { error.step = stage; throw error }
}

if (process.argv.includes('--serve')) {
  let result = { ok: false, reason: 'starting' }, lastAI = 0
  const run = async () => {
    const ai = process.env.SYNTHETIC_AI === '1' && Date.now() - lastAI >= 86400000
    if (ai) lastAI = Date.now() // at most one paid probe per day, including failures
    try { result = await probeBusiness({ base: process.env.SYNTHETIC_API, wsBase: process.env.SYNTHETIC_WS, phone: process.env.SYNTHETIC_PHONE, password: process.env.SYNTHETIC_PASSWORD, ai }) }
    catch (error) { result = { ok: false, failedStep: error.step || 'startup', reason: 'business probe failed', checkedAt: new Date().toISOString() } }
    setTimeout(run, 300000).unref()
  }
  createServer((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(result)) }).listen(8091, '0.0.0.0')
  run()
}
