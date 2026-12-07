import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeItinerary, inspectItinerary, repairItinerary, optimizeDay } from '../src/utils/itineraryConstraints.js'
const plan = { destination: '北京', startDate: '2030-01-01', endDate: '2030-01-01', budget: 100, persons: 1, preferences: ['culture'], pace: 'normal' }
const activity = (patch = {}) => ({ title: '景点', description: '估算', time: '09:00', durationMinutes: 60, travelMinutes: 20, costCents: 1000, opensAt: '08:00', closesAt: '18:00', ...patch })

for (let i = 0; i < 50; i++) test(`constraint fixture ${i}: preserves locks, detects budget and unknown facts`, () => {
  const budgetCase = i % 5 === 0, locked = i % 5 === 1, unknown = i % 5 === 2, closed = i % 5 === 3
  const duration = 60 + i
  const raw = { days: [{ date: plan.startDate, activities: [activity({ durationMinutes: duration }), activity({ time: '09:30', timeLocked: locked, costCents: budgetCase ? 20000 + i : unknown ? null : 1000 + i, closesAt: closed ? '10:00' : '18:00' })] }] }
  const result = repairItinerary(normalizeItinerary(raw, plan))
  const report = inspectItinerary(result, plan)
  if (locked) assert.equal(result.days[0].activities[1].time, '09:30')
  else assert.equal(result.days[0].activities[1].time, `${String(Math.floor((620 + i) / 60)).padStart(2, '0')}:${String((620 + i) % 60).padStart(2, '0')}`)
  assert.equal(report.issues.some(issue => issue.code === 'OVERLAP'), locked)
  assert.equal(report.issues.some(issue => issue.code === 'OVER_BUDGET'), budgetCase)
  assert.equal(report.issues.some(issue => issue.code === 'AFTER_CLOSE'), closed)
  assert.equal(report.costsComplete, !unknown)
  if (unknown) assert.equal(report.feasible, false)
})

test('small optimizer matches independent exhaustive route cost and respects appointments', () => {
  const rows = [activity(), activity(), activity(), activity()]
  const matrix = [[0, 9, 2, 8], [9, 0, 3, 1], [2, 3, 0, 7], [8, 1, 7, 0]]
  const candidateCosts = [[1,2,3],[1,3,2],[2,1,3],[2,3,1],[3,1,2],[3,2,1]].map(order => matrix[0][order[0]] + matrix[order[0]][order[1]] + matrix[order[1]][order[2]])
  const result = optimizeDay(rows, matrix)
  assert.equal(result.travelMinutes, Math.min(...candidateCosts))
  assert.deepEqual(result.order, [0,2,1,3])
  rows[1] = activity({ timeLocked: true, time: '09:01' })
  assert.equal(optimizeDay(rows, matrix), null)
})
