import test from 'node:test'
import assert from 'node:assert/strict'
import { tripFeasibility } from '../src/utils/feasibility.js'

const trip = (days, extra = {}) => ({ id: 'trip', title: '可行性', days, expenses: [], ...extra })
const day = (activities, date = '2031-06-01') => ({ date, activities })

const act = (overrides = {}) => ({
  title: '活动', time: '09:00', durationMinutes: 60, travelMinutes: 15, ...overrides
})

test('宽松的一天：时间、停留、交通、预算都齐全时得到高分且分项满分', () => {
  const result = tripFeasibility(trip([
    day([act({ title: 'A', time: '09:00' }), act({ title: 'B', time: '11:00' })])
  ], { budget: 500, expenses: [{ title: '住宿', estimate: 300 }] }))
  assert.equal(result.score, 100)
  assert.equal(result.grade, '宽松')
  assert.deepEqual(result.checks.map(check => [check.id, check.points]), [
    ['daily', 40], ['density', 25], ['transfer', 15], ['conflict', 10], ['budget', 10]
  ])
  assert.equal(result.counts.missing, 0)
  assert.equal(result.counts.conflicts, 0)
})

test('缺时间、缺停留、缺交通都会按比例扣分，而不是默认合格', () => {
  const result = tripFeasibility(trip([
    day([
      act({ title: 'A', time: '09:00', durationMinutes: null }),
      act({ title: 'B', time: '11:00', travelMinutes: null }),
      act({ title: 'C', time: '', durationMinutes: 30 })
    ])
  ]))
  const byId = Object.fromEntries(result.checks.map(check => [check.id, check]))
  // 完整度按整项活动判定：A 缺停留、C 缺开始时间，只有 B 同时齐全。
  assert.equal(result.counts.missing, 2)
  // 3 项中 1 项完整 → round(1/3*25) = 8，不再因为「有空时间」被算成完整。
  assert.equal(byId.density.points, 8)
  // 两段衔接都拿不到分：A→B 虽然填了交通，但 A 本身缺停留时长、出发时刻无法确认；
  // B→C 则是 C 的时刻空着、B→C 交通也没填。缺数据一律记为待确认，不白拿分。
  assert.equal(byId.transfer.points, 0)
  assert.match(byId.transfer.detail, /2 段需要衔接的行程中 0 段有交通估算，2 段待确认/)
  assert.equal(byId.budget.points, 0)
  assert.equal(byId.budget.detail, '未填写预算上限，无法判断是否超支')
  assert.ok(result.score < 70)
})

test('跨度超过 15 小时、时间重叠和超出开放时间都扣分，并且逐日标出偏满', () => {
  const result = tripFeasibility(trip([
    day([
      act({ title: '早', time: '06:30', durationMinutes: 60, opensAt: '08:00', closesAt: '20:00' }),
      act({ title: '重叠', time: '07:00', durationMinutes: 30 }),
      act({ title: '晚', time: '21:30', durationMinutes: 120 })
    ])
  ]))
  const byId = Object.fromEntries(result.checks.map(check => [check.id, check]))
  assert.equal(byId.daily.points, 0)
  // 2 处冲突（与前一活动时间重叠、早于填写的开放时间），每处 -2.5
  assert.equal(result.counts.conflicts, 2)
  assert.equal(byId.conflict.points, 5)
  assert.equal(result.days[0].level, 'heavy')
  assert.match(result.checks.find(check => check.id === 'conflict').detail, /重叠|开放时间/)
})

test('交通时间计入当天跨度，22:00 才抵达不会被判为宽松', () => {
  const result = tripFeasibility(trip([
    day([act({ time: '08:00', durationMinutes: 120, travelMinutes: 60 }), act({ time: '12:00', durationMinutes: 480, travelMinutes: 120 })])
  ]))
  // 08:00 出发 → 12:00 停留到 20:00 → 交通 2 小时 → 22:00 抵达，跨度 14 小时
  assert.equal(result.days[0].spanHours, 14)
  assert.equal(result.days[0].level, 'heavy')
  // 14 小时落在 8–15 小时的线性区间：3 - ((840-480)/420)*3 = 0.4286 → round(0.4286/3*40) = 6
  assert.equal(result.checks.find(check => check.id === 'daily').points, 6)
})

test('没有活动的日期不进入强度分母，空旅行给出可解释的低分', () => {
  const empty = tripFeasibility(trip([day([]), day([], '2031-06-02')]))
  // 没有任何冲突（10）+ 没有需要衔接的行程（中性 8）
  assert.equal(empty.score, 18)
  assert.equal(empty.grade, '需要调整')
  assert.deepEqual(empty.days.map(item => item.level), ['empty', 'empty'])
  assert.match(empty.checks.find(check => check.id === 'daily').detail, /还没有/)
})

test('超出预算按比例扣分，比例越大扣得越多', () => {
  const over = ratio => tripFeasibility(trip([day([act()])], { budget: 100, expenses: [{ title: '酒店', estimate: 100 * ratio }] }))
  assert.equal(over(1).checks.find(check => check.id === 'budget').points, 10)
  assert.equal(over(1.1).checks.find(check => check.id === 'budget').points, 8)
  assert.equal(over(2).checks.find(check => check.id === 'budget').points, 0)
  const note = over(1.5).checks.find(check => check.id === 'budget')
  assert.match(note.detail, /超出预算上限 ¥50\.00/)
  assert.equal(over(2).counts.overBudget, true)
})

test('评分在 0–100 之间且等级与分数一致', () => {
  const cases = [
    tripFeasibility(trip([])),
    tripFeasibility(trip([day([act()])], { budget: 10, expenses: [{ title: 'x', estimate: 999 }] })),
    tripFeasibility(trip([day(Array.from({ length: 12 }, (_, i) => act({ title: `A${i}`, time: '08:00' })))]))
  ]
  for (const result of cases) {
    assert.ok(result.score >= 0 && result.score <= 100)
    const expected = result.score >= 85 ? '宽松' : result.score >= 70 ? '可行' : result.score >= 50 ? '偏紧' : '需要调整'
    assert.equal(result.grade, expected)
  }
})
