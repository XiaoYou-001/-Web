import { normalizeItinerary, inspectItinerary, repairItinerary, optimizeDay } from '../../src/utils/itineraryConstraints.js'
import { mkdir, writeFile } from 'node:fs/promises'

const start = performance.now(), cases = []
for (let i = 0; i < 50; i++) {
  const plan = { destination: '北京', startDate: '2030-01-01', endDate: '2030-01-01', budget: 40 + i, persons: 1, preferences: ['culture'], pace: 'normal' }
  const activities = Array.from({ length: 3 }, (_, j) => ({ time: `09:${String(j * 10).padStart(2, '0')}`, title: '地点' + j, description: '固定实验夹具', durationMinutes: 20 + i, travelMinutes: 5 + j, costCents: i % 4 === 0 ? 4000 : 1000, opensAt: i % 5 === 0 ? null : '08:00', closesAt: '18:00', timeLocked: i % 3 === 0 && j === 1 }))
  const raw = normalizeItinerary({ days: [{ date: plan.startDate, activities }] }, plan)
  const repaired = repairItinerary(raw)
  const optimized = optimizeDay(repaired.days[0].activities, [[0, 12, 3], [12, 0, 4], [3, 4, 0]])
  cases.push({ id: i, raw: inspectItinerary(raw, plan), repaired: inspectItinerary(repaired, plan), optimized: optimized ? inspectItinerary({ days: [{ date: plan.startDate, activities: optimized.activities }] }, plan) : null })
}
const report = { kind: 'deterministic-fixtures-not-live-model', cases: cases.length, elapsedMs: performance.now() - start,
  stages: Object.fromEntries(['raw', 'repaired', 'optimized'].map(stage => [stage, { available: cases.filter(c => c[stage]).length, violated: cases.filter(c => c[stage]?.issues.length).length, unknown: cases.filter(c => c[stage]?.unknown.length).length }])), modelCalls: 0, modelCost: 0, details: cases }
await mkdir('logs/reliability', { recursive: true })
await writeFile('logs/reliability/itinerary.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify({ ...report, details: undefined }, null, 2))
