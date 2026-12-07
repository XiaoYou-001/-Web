import { test } from 'node:test'
import assert from 'node:assert/strict'
import { optimizeRoute } from '../src/utils/routeOptimization.js'
import { prepareOptimization } from '../src/services/routeOptimization.js'

const rows = n => Array.from({ length: n }, (_, i) => ({ id: String(i), title: '站点' + i, time: '09:00', durationMinutes: 10, place: { location: [116 + i / 100, 39], coordinateSystem: 'GCJ-02' } }))
test('exact search agrees with known optimum; heuristic never worsens feasible original travel', () => {
  const matrix = [[0,9,2,8],[9,0,3,1],[2,3,0,7],[8,1,7,0]]
  assert.deepEqual(optimizeRoute(rows(4), matrix).proposal.order, [0,2,1,3])
  const large = Array.from({ length: 12 }, (_, i) => Array.from({ length: 12 }, (_, j) => Math.abs(i - j)))
  const result = optimizeRoute(rows(12), large)
  assert.equal(result.strategy, 'heuristic')
  assert.ok(result.proposal.travelMinutes <= result.originalTravelMinutes)
  assert.equal(result.proposal.order[0], 0)
  assert.equal(new Set(result.proposal.order).size, 12)
  const locked = rows(3); locked[1].timeLocked = true; locked[1].time = '09:01'
  assert.equal(optimizeRoute(locked, [[0,5,5],[5,0,5],[5,5,0]]).proposal, null)
})

test('matrix queries are directional, bounded and preserve provider provenance', async () => {
  let active = 0, peak = 0, completed = 0
  const input = rows(4), original = JSON.stringify(input)
  const result = await prepareOptimization(input, 'walking', {
    journey: async (from, to, mode) => { active++; peak = Math.max(peak, active); await new Promise(resolve => setTimeout(resolve, 2)); active--; return { minutes: 5, source: 'fixture', checkedAt: '2030-01-01', origin: from, destination: to, mode } },
    onProgress: count => { completed = count },
    client: { request: async (_path, { json }) => optimizeRoute(json.activities, json.matrix) }
  })
  assert.equal(completed, 12); assert.ok(peak <= 3)
  assert.equal(result.proposed[0].travelEstimate.source, 'fixture')
  assert.equal(JSON.stringify(input), original)
})

test('failed or cancelled matrix never invokes optimizer or mutates input', async () => {
  const input = rows(3), original = JSON.stringify(input)
  let calls = 0
  await assert.rejects(prepareOptimization(input, 'walking', { journey: async () => { throw new Error('provider down') }, client: { request: () => { calls++ } } }), /provider down/)
  const controller = new AbortController(); controller.abort()
  await assert.rejects(prepareOptimization(input, 'walking', { signal: controller.signal, journey: async () => { calls++ } }), /取消/)
  assert.equal(calls, 0); assert.equal(JSON.stringify(input), original)
})
