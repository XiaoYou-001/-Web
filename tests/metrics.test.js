import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApp } from '../server/app.js'
test('internal metrics require configured credentials and contain no request identity', async t => {
  const server = createApp({ env: { MONITOR_SECRET: 'metrics-test-secret-only' } }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  await fetch(base + '/api/health')
  assert.equal((await fetch(base + '/api/internal/metrics')).status, 403)
  const result = await fetch(base + '/api/internal/metrics', { headers: { 'x-monitor-secret': 'metrics-test-secret-only' } }).then(r => r.json())
  assert.ok(result.counters.requests_total >= 2)
  assert.equal(result.scope, 'process')
  assert.ok(!JSON.stringify(result).includes('metrics-test-secret-only'))
})
