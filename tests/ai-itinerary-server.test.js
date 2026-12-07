import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import { createAiRouter } from '../server/domains/ai/ai.js'

const plan = { destination: '北京', startDate: '2030-01-01', endDate: '2030-01-01', budget: 100, persons: 1, preferences: ['culture'], pace: 'normal' }
const output = cost => ({ days: [{ date: plan.startDate, activities: [{ time: '09:00', title: '景点', description: '估算', durationMinutes: 60, travelMinutes: 0, costCents: cost, opensAt: '08:00', closesAt: '18:00' }] }] })
async function fixture(t, fetchImpl) {
  const app = express(); app.use(express.json())
  app.use(createAiRouter({ config: { aiRateLimit: 100, timeoutMs: 1000, aiModelApiKey: 'test-only', aiModelApiEndpoint: 'http://fixture', models: { 'open-source-llm': 'fixture' } }, fetchImpl }))
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  return (body = plan) => fetch('http://127.0.0.1:' + server.address().port + '/itinerary', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
const response = value => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }], usage: { total_tokens: 10 } }) })

test('server owns prompt, repairs bounded budget violations and reports real token usage', async t => {
  let calls = 0
  const request = await fixture(t, async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.ok(!body.messages[0].content.includes('malicious-client-prompt'))
    calls++
    return response(output(calls === 1 ? 20000 : 1000))
  })
  const result = await request({ ...plan, systemPrompt: 'malicious-client-prompt' }).then(r => r.json())
  assert.equal(calls, 2); assert.equal(result.generation.tokens, 20)
  assert.deepEqual(result.validation.issues, [])
  assert.equal(result.days[0].activities[0].provenance.estimated, true)
})
test('unsatisfiable plans stop after two repairs and never become successful itineraries', async t => {
  let calls = 0
  const request = await fixture(t, async () => { calls++; return response(output(20000)) })
  const result = await request()
  assert.equal(result.status, 422); assert.equal(calls, 3)
  assert.equal((await result.json()).issues[0].code, 'OVER_BUDGET')
})
test('unknown costs remain unknown and invalid requests consume no upstream calls', async t => {
  let calls = 0
  const request = await fixture(t, async () => { calls++; return response(output(null)) })
  assert.equal((await request({ ...plan, budget: -1 })).status, 400)
  assert.equal(calls, 0)
  const result = await request().then(r => r.json())
  assert.equal(result.validation.feasible, false); assert.equal(result.validation.costsComplete, false)
})
test('abort deadline covers all generation attempts', async t => {
  const request = await fixture(t, async (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })))
  assert.equal((await request()).status, 504)
})
