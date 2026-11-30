/**
 * 声音地图：把若干座城市的声景按顺序串成一次「听觉旅行」。
 *
 * 这里只做纯数据推演：路线顺序、每段停留、相邻两站的声学落差、以及整体摘要。
 * 播放由 services/soundscape.js 负责，两者互不依赖，便于单独测试。
 */
import { CONTROLS, CONTROL_KEYS, normalizeSounds } from '../services/soundscape.js'

export const DEFAULT_DWELL_MS = 12000
export const MIN_DWELL_MS = 4000
export const MAX_DWELL_MS = 60000

/**
 * 计算两座城市声景之间的「距离」。
 * 取六个参数差的加权平均，再转成 0..1；数值越大代表听觉反差越强。
 */
export function soundDistance(a, b) {
  const left = normalizeSounds(a)
  const right = normalizeSounds(b)
  const total = CONTROL_KEYS.reduce((sum, key) => sum + Math.abs(left[key] - right[key]), 0)
  return Math.round((total / CONTROL_KEYS.length) * 100) / 100
}

/**
 * 指出两站之间反差最大的三个声学维度，用于在界面上解释「为什么这里听起来换了地方」。
 */
export function biggestShifts(a, b) {
  const left = normalizeSounds(a)
  const right = normalizeSounds(b)
  return CONTROL_KEYS
    .map(key => ({ key, label: CONTROLS.find(control => control.key === key)?.label || key, delta: right[key] - left[key] }))
    .filter(item => Math.abs(item.delta) >= 0.15)
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
    .slice(0, 3)
}

/**
 * 把用户挑中的城市整理成一条可播放的路线。
 * stops 中每一项形如 { city, spot, sounds, presetId }。
 */
export function buildRoute(stops, { dwellMs = DEFAULT_DWELL_MS } = {}) {
  const list = (Array.isArray(stops) ? stops : [])
    .filter(stop => stop && typeof stop.city === 'string' && stop.city.trim())
    .map(stop => ({
      city: stop.city.trim(),
      spot: typeof stop.spot === 'string' ? stop.spot : '',
      presetId: typeof stop.presetId === 'string' ? stop.presetId : '',
      sounds: normalizeSounds(stop.sounds),
      dwellMs: clampDwell(stop.dwellMs ?? dwellMs)
    }))
  return list.map((stop, index) => ({
    ...stop,
    index,
    distanceFromPrevious: index === 0 ? null : soundDistance(list[index - 1].sounds, stop.sounds),
    shifts: index === 0 ? [] : biggestShifts(list[index - 1].sounds, stop.sounds)
  }))
}

export function clampDwell(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return DEFAULT_DWELL_MS
  return Math.min(MAX_DWELL_MS, Math.max(MIN_DWELL_MS, Math.round(number)))
}

/** 整条路线的总时长（毫秒），用于显示「这次听觉旅行要多久」。 */
export function routeDuration(route) {
  return (Array.isArray(route) ? route : []).reduce((sum, stop) => sum + clampDwell(stop.dwellMs), 0)
}

/**
 * 路线摘要：适合作为一行文字展示，不夸大实际意义。
 */
export function summarizeRoute(route) {
  const stops = Array.isArray(route) ? route : []
  if (!stops.length) return { cities: 0, totalMs: 0, averageDistance: 0, peak: null, text: '还没有选择城市' }
  const distances = stops.slice(1).map(stop => stop.distanceFromPrevious || 0)
  const averageDistance = distances.length
    ? Math.round((distances.reduce((sum, value) => sum + value, 0) / distances.length) * 100) / 100
    : 0
  let peak = null
  for (const stop of stops.slice(1)) {
    if (!peak || (stop.distanceFromPrevious || 0) > (peak.distanceFromPrevious || 0)) peak = stop
  }
  const cities = stops.map(stop => stop.city).join(' → ')
  const text = distances.length
    ? `${cities}，共 ${stops.length} 站，声景平均落差 ${averageDistance}`
    : `${cities}，共 ${stops.length} 站`
  return { cities: stops.length, totalMs: routeDuration(stops), averageDistance, peak, text }
}

/**
 * 一步推进：给定当前站序号与已播放时长，算出此刻应处于哪一站、剩余多久。
 * 播放器按固定节拍调用它，因此这段逻辑可以脱离音频单独验证。
 */
export function resolveProgress(route, elapsedMs) {
  const stops = Array.isArray(route) ? route : []
  if (!stops.length) return { index: -1, stop: null, remainingMs: 0, finished: true }
  let remaining = Math.max(0, Number(elapsedMs) || 0)
  for (let index = 0; index < stops.length; index++) {
    const dwell = clampDwell(stops[index].dwellMs)
    if (remaining < dwell) {
      return { index, stop: stops[index], remainingMs: dwell - remaining, finished: false }
    }
    remaining -= dwell
  }
  return { index: stops.length - 1, stop: stops[stops.length - 1], remainingMs: 0, finished: true }
}

/**
 * 预先算好每一站的起止时间。播放时按这些时间点推进，避免每帧重复累加。
 */
export function timeline(route) {
  const stops = Array.isArray(route) ? route : []
  let cursor = 0
  return stops.map((stop, index) => {
    const dwellMs = clampDwell(stop.dwellMs)
    const entry = { index, startMs: cursor, endMs: cursor + dwellMs, dwellMs }
    cursor += dwellMs
    return entry
  })
}

/**
 * 按时间轴查出当前站点。返回 { index, entry, progress }，
 * progress 为该站内的完成比例（0..1）；超出末端时 finished 为 true。
 */
export function positionAt(timelineEntries, elapsedMs) {
  const entries = Array.isArray(timelineEntries) ? timelineEntries : []
  if (!entries.length) return { index: -1, entry: null, progress: 0, finished: true }
  const at = Math.max(0, Number(elapsedMs) || 0)
  for (const entry of entries) {
    if (at < entry.endMs) {
      const progress = entry.dwellMs > 0 ? (at - entry.startMs) / entry.dwellMs : 1
      return { index: entry.index, entry, progress: Math.min(1, Math.max(0, progress)), finished: false }
    }
  }
  const last = entries[entries.length - 1]
  return { index: last.index, entry: last, progress: 1, finished: true }
}
