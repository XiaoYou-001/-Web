import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_DWELL_MS,
  MIN_DWELL_MS,
  MAX_DWELL_MS,
  soundDistance,
  biggestShifts,
  buildRoute,
  clampDwell,
  routeDuration,
  summarizeRoute,
  resolveProgress,
  timeline,
  positionAt
} from '../../../src/domains/soundscape/soundRoute.js'

const hutong = { humidity: 0.4, wind: 0.2, crowd: 0.7, birds: 0.3, water: 0.1, bells: 0.1 }
const xihu = { humidity: 0.6, wind: 0.4, crowd: 0.3, birds: 0.8, water: 0.9, bells: 0.2 }
const peak = { humidity: 0.3, wind: 0.9, crowd: 0.1, birds: 0.5, water: 0.1, bells: 0.4 }

const stopOf = (city, sounds, extra = {}) => ({ city, spot: city + '景点', sounds, ...extra })

test('同样的声景距离为 0，反差越大距离越大', () => {
  assert.equal(soundDistance(hutong, hutong), 0)
  const near = soundDistance(hutong, { ...hutong, crowd: hutong.crowd + 0.1 })
  const far = soundDistance(hutong, xihu)
  assert.ok(far > near, `期望远距离大于近距离，实际 ${far} / ${near}`)
  assert.ok(far <= 1)
})

test('距离对非法输入保持稳定并落在 0..1', () => {
  const value = soundDistance(null, { crowd: 'loud', birds: 5 })
  assert.ok(value >= 0 && value <= 1)
  assert.equal(Number.isFinite(value), true)
})

test('biggestShifts 只列出变化明显的维度，并按变化幅度排序', () => {
  const shifts = biggestShifts(hutong, xihu)
  assert.ok(shifts.length > 0 && shifts.length <= 3)
  assert.equal(shifts[0].key, 'water')
  for (const shift of shifts) {
    assert.ok(Math.abs(shift.delta) >= 0.15)
    assert.equal(typeof shift.label, 'string')
  }
  const magnitudes = shifts.map(shift => Math.abs(shift.delta))
  assert.deepEqual(magnitudes, [...magnitudes].sort((a, b) => b - a))
})

test('两站几乎相同时不产生落差条目', () => {
  assert.deepEqual(biggestShifts(hutong, { ...hutong }), [])
})

test('buildRoute 按顺序编号，并只给非首站计算落差', () => {
  const route = buildRoute([stopOf('北京', hutong), stopOf('杭州', xihu), stopOf('张家界', peak)])
  assert.equal(route.length, 3)
  assert.deepEqual(route.map(stop => stop.index), [0, 1, 2])
  assert.equal(route[0].distanceFromPrevious, null)
  assert.deepEqual(route[0].shifts, [])
  assert.equal(route[1].distanceFromPrevious, soundDistance(hutong, xihu))
  assert.equal(route[2].distanceFromPrevious, soundDistance(xihu, peak))
  assert.ok(route[1].shifts.length > 0)
})

test('buildRoute 会丢弃没有城市名的条目并规范化声景参数', () => {
  const route = buildRoute([
    { city: '   ' },
    null,
    { city: ' 丽江 ', sounds: { water: 2, birds: -1 } }
  ])
  assert.equal(route.length, 1)
  assert.equal(route[0].city, '丽江')
  assert.equal(route[0].sounds.water, 1)
  assert.equal(route[0].sounds.birds, 0)
  assert.equal(route[0].spot, '')
  assert.equal(route[0].presetId, '')
})

test('buildRoute 能接受 Promise 之外的空输入', () => {
  assert.deepEqual(buildRoute(undefined), [])
  assert.deepEqual(buildRoute([]), [])
})

test('clampDwell 把停留时间限制在合理区间', () => {
  assert.equal(clampDwell(MIN_DWELL_MS - 5000), MIN_DWELL_MS)
  assert.equal(clampDwell(MAX_DWELL_MS + 5000), MAX_DWELL_MS)
  assert.equal(clampDwell(9000), 9000)
  assert.equal(clampDwell('9000'), 9000)
  assert.equal(clampDwell('abc'), DEFAULT_DWELL_MS)
  assert.equal(clampDwell(NaN), DEFAULT_DWELL_MS)
})

test('routeDuration 汇总每站停留时间', () => {
  const route = buildRoute([stopOf('A', hutong), stopOf('B', xihu)], { dwellMs: 8000 })
  assert.equal(routeDuration(route), 16000)
  assert.equal(routeDuration([]), 0)
})

test('summarizeRoute 给出文字摘要与最大落差', () => {
  const route = buildRoute(
    [stopOf('北京', hutong), stopOf('杭州', xihu), stopOf('张家界', peak)],
    { dwellMs: 10000 }
  )
  const summary = summarizeRoute(route)
  assert.equal(summary.cities, 3)
  assert.equal(summary.totalMs, 30000)
  assert.ok(summary.text.includes('北京 → 杭州 → 张家界'))
  assert.ok(summary.text.includes('3 站'))
  assert.ok(summary.peak)
  const distances = route.slice(1).map(stop => stop.distanceFromPrevious)
  assert.equal(summary.peak.distanceFromPrevious, Math.max(...distances))
})

test('summarizeRoute 对空路线给出可读提示', () => {
  const summary = summarizeRoute([])
  assert.equal(summary.cities, 0)
  assert.equal(summary.totalMs, 0)
  assert.equal(summary.peak, null)
  assert.equal(summary.text, '还没有选择城市')
  assert.equal(summarizeRoute(undefined).cities, 0)
})

test('resolveProgress 能在整条路线上定位并判断结束', () => {
  const route = buildRoute([stopOf('A', hutong), stopOf('B', xihu)], { dwellMs: 10000 })
  assert.equal(resolveProgress(route, 0).index, 0)
  assert.equal(resolveProgress(route, 9999).index, 0)
  assert.equal(resolveProgress(route, 10000).index, 1)
  assert.equal(resolveProgress(route, 19999).finished, false)
  const done = resolveProgress(route, 20000)
  assert.equal(done.finished, true)
  assert.equal(done.index, 1)
  assert.equal(resolveProgress([], 0).finished, true)
})

test('timeline 给出每站起止时间且连续无重叠', () => {
  const route = buildRoute([stopOf('A', hutong), stopOf('B', xihu), stopOf('C', peak)], { dwellMs: 6000 })
  const entries = timeline(route)
  assert.equal(entries.length, 3)
  assert.deepEqual(entries.map(entry => entry.startMs), [0, 6000, 12000])
  assert.deepEqual(entries.map(entry => entry.endMs), [6000, 12000, 18000])
  for (let i = 1; i < entries.length; i++) assert.equal(entries[i].startMs, entries[i - 1].endMs)
  assert.deepEqual(timeline([]), [])
})

test('positionAt 按时间轴报告站点与站内进度', () => {
  const entries = timeline(buildRoute([stopOf('A', hutong), stopOf('B', xihu)], { dwellMs: 10000 }))
  const start = positionAt(entries, 0)
  assert.equal(start.index, 0)
  assert.equal(start.progress, 0)
  assert.equal(start.finished, false)

  const middle = positionAt(entries, 5000)
  assert.equal(middle.index, 0)
  assert.equal(middle.progress, 0.5)

  const second = positionAt(entries, 15000)
  assert.equal(second.index, 1)
  assert.equal(second.progress, 0.5)
  assert.equal(second.finished, false)

  const beyond = positionAt(entries, 99999)
  assert.equal(beyond.finished, true)
  assert.equal(beyond.index, 1)
  assert.equal(beyond.progress, 1)
})

test('positionAt 对空时间轴与负数时间保持安全', () => {
  const empty = positionAt([], 1000)
  assert.equal(empty.finished, true)
  assert.equal(empty.index, -1)
  const entries = timeline(buildRoute([stopOf('A', hutong)], { dwellMs: 8000 }))
  const negative = positionAt(entries, -500)
  assert.equal(negative.index, 0)
  assert.equal(negative.progress, 0)
  assert.equal(negative.finished, false)
})
