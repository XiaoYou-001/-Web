/**
 * 声音足迹：把「某天在某地听到的声景参数」记录下来。
 *
 * 数据按账号隔离，与既有个人数据使用同一套 localStorage 前缀与账号校验方式，
 * 但使用独立的键，不修改 travel_data 的结构与版本，因此不影响现有数据。
 */
import { getCurrentUser } from '../../services/authService.js'
import { normalizeSounds, describeSounds } from './soundscape.js'
import { createId } from '../../utils/id.js'

export const SOUNDPRINT_PREFIX = 'soundprint:v1:'
export const MAX_PRINTS = 200

export const soundprintKey = ownerId => `${SOUNDPRINT_PREFIX}${encodeURIComponent(ownerId)}`
const clone = value => JSON.parse(JSON.stringify(value))

function requireOwner(expectedOwnerId) {
  const currentId = getCurrentUser()?.id
  if (!currentId) throw new Error('请先登录后再保存声音足迹')
  if (expectedOwnerId !== undefined && expectedOwnerId !== currentId) throw new Error('账号已切换，请重新打开页面后操作')
  return currentId
}

const validPrint = print => print && typeof print === 'object'
  && typeof print.id === 'string' && print.id.length > 0
  && typeof print.city === 'string' && print.city.length > 0
  && typeof print.spot === 'string'
  && typeof print.capturedAt === 'string' && !Number.isNaN(new Date(print.capturedAt).getTime())
  && print.sounds && typeof print.sounds === 'object'

function validate(raw, ownerId) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || raw.ownerId !== ownerId || !Array.isArray(raw.prints)) {
    throw new Error('已保存的声音足迹格式异常，原始记录已保留，请勿清除浏览器数据')
  }
  if (!raw.prints.every(validPrint)) throw new Error('已保存的声音足迹格式异常，原始记录已保留，请勿清除浏览器数据')
}

export function emptySoundprints(ownerId = '') {
  return { version: 1, ownerId, prints: [] }
}

/** 读取当前账号的声音足迹；账号未登录时返回空数据而不是抛错。 */
export function readSoundprints(expectedOwnerId) {
  let ownerId
  try {
    ownerId = requireOwner(expectedOwnerId)
  } catch {
    return emptySoundprints()
  }
  let rawText
  try {
    rawText = localStorage.getItem(soundprintKey(ownerId))
  } catch {
    throw new Error('无法读取本地声音足迹，请检查浏览器存储权限')
  }
  if (rawText === null) return emptySoundprints(ownerId)
  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('已保存的声音足迹无法读取，原始记录已保留')
  }
  validate(parsed, ownerId)
  return parsed
}

/**
 * 捕获一条声音足迹。
 * @param {{ city:string, spot?:string, mood?:string, presetId?:string, sounds:object, note?:string }} input
 */
export function captureSoundprint(input, expectedOwnerId) {
  const ownerId = requireOwner(expectedOwnerId)
  if (!input || typeof input.city !== 'string' || !input.city.trim()) throw new Error('缺少城市名称，无法保存声音足迹')
  const data = readSoundprints(ownerId)
  const sounds = normalizeSounds(input.sounds)
  const print = {
    id: createId(),
    city: input.city.trim().slice(0, 40),
    spot: typeof input.spot === 'string' ? input.spot.trim().slice(0, 60) : '',
    presetId: typeof input.presetId === 'string' ? input.presetId : '',
    mood: typeof input.mood === 'string' ? input.mood.trim().slice(0, 80) : '',
    note: typeof input.note === 'string' ? input.note.trim().slice(0, 200) : '',
    sounds,
    description: describeSounds(sounds),
    capturedAt: new Date().toISOString()
  }
  data.prints.unshift(print)
  data.prints = data.prints.slice(0, MAX_PRINTS)
  requireOwner(ownerId)
  try {
    localStorage.setItem(soundprintKey(ownerId), JSON.stringify(data))
  } catch {
    throw new Error('保存声音足迹失败，请检查浏览器存储权限或剩余空间')
  }
  return clone(print)
}

export function removeSoundprint(id, expectedOwnerId) {
  const ownerId = requireOwner(expectedOwnerId)
  const data = readSoundprints(ownerId)
  const before = data.prints.length
  data.prints = data.prints.filter(print => print.id !== id)
  if (data.prints.length === before) throw new Error('该声音足迹已不存在')
  requireOwner(ownerId)
  try {
    localStorage.setItem(soundprintKey(ownerId), JSON.stringify(data))
  } catch {
    throw new Error('删除失败，请检查浏览器存储权限')
  }
  return true
}

/** 按城市聚合，返回「我听过哪些城市」。 */
export function groupByCity(prints) {
  const map = new Map()
  for (const print of Array.isArray(prints) ? prints : []) {
    const entry = map.get(print.city) || { city: print.city, count: 0, lastAt: '', spots: [] }
    entry.count += 1
    if (!entry.lastAt || print.capturedAt > entry.lastAt) entry.lastAt = print.capturedAt
    if (print.spot && !entry.spots.includes(print.spot) && entry.spots.length < 4) entry.spots.push(print.spot)
    map.set(print.city, entry)
  }
  return [...map.values()].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1))
}
