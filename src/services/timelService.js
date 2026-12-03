/**
 * 时序信笺的本地存储。
 *
 * 使用独立的 `timel:v1:<账号ID>` 键，与 travel_data / soundprint 完全分开：
 * 不改变既有个人数据的版本、结构或迁移逻辑，也不会因为一处格式错误连带另一处。
 *
 * 每次写入前重新读取、重新校验，再整体写回，避免两个标签页各持一份旧副本互相覆盖；
 * 写入失败（配额、权限）会明确报错，绝不显示「已投递」。
 */
import { requireAccount, cloneValue, readJson, writeJson } from '../utils/accountScope.js'
import { createId } from '../utils/id.js'
import {
  normalizeDraft, checkDeliveryDay, serialOf, sortLetters, letterState, buildLetter, isoDay
} from '../utils/timel.js'

export const TIMEL_PREFIX = 'timel:v1:'
export const timelKey = ownerId => `${TIMEL_PREFIX}${encodeURIComponent(ownerId)}`
export const MAX_LETTERS = 120
const LABEL = '时序信笺'

const validAddress = value => value && typeof value === 'object' && !Array.isArray(value)
  && ['to', 'place', 'weather', 'scent'].every(key => typeof value[key] === 'string')

const validLetter = letter => letter && typeof letter === 'object' && !Array.isArray(letter)
  && typeof letter.id === 'string' && letter.id.length > 0
  && Number.isFinite(letter.entryAt) && Number.isFinite(letter.dayUtc)
  && Number.isFinite(letter.openAt)
  && typeof letter.zone === 'string' && letter.zone.length > 0
  && typeof letter.serial === 'string' && letter.serial.length > 0
  && typeof letter.body === 'string'
  && validAddress(letter.address)
  && letter.mark && typeof letter.mark === 'object' && typeof letter.mark.anking === 'string'
  && (letter.openedAt === null || Number.isFinite(letter.openedAt))

function validate(raw, ownerId) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || raw.ownerId !== ownerId || !Array.isArray(raw.letters)) {
    throw new Error('已保存的时序信笺格式异常，原始记录已保留，请勿清除浏览器数据')
  }
  if (!raw.letters.every(validLetter)) throw new Error('已保存的时序信笺格式异常，原始记录已保留，请勿清除浏览器数据')
}

export function emptyLetters(ownerId = '') {
  return { version: 1, ownerId, letters: [] }
}

/** 读取当前账号的信件；未登录时返回空数据而不是抛错，供页面首次渲染。 */
export function readLetters(expectedOwnerId) {
  let ownerId
  try {
    ownerId = requireAccount(expectedOwnerId, '查看时序信笺')
  } catch {
    return emptyLetters()
  }
  return readStored(ownerId)
}

/** 读某个账号已存的信件；不存在时返回空结构。格式不对会抛错并保留原文。 */
function readStored(ownerId) {
  const raw = readJson(timelKey(ownerId), LABEL)
  if (raw === undefined) return emptyLetters(ownerId)
  validate(raw, ownerId)
  return raw
}

function commit(ownerId, mutate) {
  const currentId = requireAccount(ownerId, '保存时序信笺')
  const data = readStored(currentId)
  const result = mutate(data)
  validate(data, currentId)
  // 写入前再核对一次账号：中途切换账号时旧页面不能覆盖新账号的数据。
  requireAccount(ownerId, '保存时序信笺')
  writeJson(timelKey(currentId), data, LABEL)
  return cloneValue(result)
}

/**
 * 投递一封新信。
 * @param {{ zone: string, to: string, place: string, weather: string, scent: string, body: string, dayUtc: number, entryAt?: number, mark: object }} input
 * @param {string} [expectedOwnerId]
 */
export function sendLetter(input, expectedOwnerId) {
  return commit(expectedOwnerId, data => {
    const draft = normalizeDraft(input)
    checkDeliveryDay(draft.dayUtc)
    if (!input || !input.mark || typeof input.mark !== 'object') {
      throw new Error('信件封面上缺少印戳信息')
    }
    const entryAt = Number.isFinite(input.entryAt) ? input.entryAt : Date.now()
    const letter = buildLetter(draft, input.mark, createId(), serialOf(data.letters.length + 1), entryAt)
    data.letters = sortLetters([...data.letters, letter]).slice(0, MAX_LETTERS)
    return letter
  })
}

/** 打开一封信。已过了开启时刻才允许打开；第一次打开会记录时间。 */
export function openLetter(id, now = Date.now(), expectedOwnerId) {
  return commit(expectedOwnerId, data => {
    const letter = data.letters.find(item => item.id === id)
    if (!letter) throw new Error('这封信已不存在，请刷新后重试')
    if (letterState(letter, now).status !== 'ready') throw new Error(`还没到开启的 ${isoDay(letter.dayUtc)} 12:00，先把这封信留在邮袋里`)
    if (!letter.openedAt) letter.openedAt = now
    return letter
  })
}

export function removeLetter(id, expectedOwnerId) {
  return commit(expectedOwnerId, data => {
    const before = data.letters.length
    data.letters = data.letters.filter(letter => letter.id !== id)
    if (data.letters.length === before) throw new Error('这封信已不存在，请刷新后重试')
    return true
  })
}

/** 按账号统计：待开启、已可开启（其中未读）。每封信只计算一次状态。 */
export function summarizeLetters(letters, now = Date.now()) {
  const counts = { sealed: 0, ready: 0, unread: 0 }
  for (const letter of Array.isArray(letters) ? letters : []) {
    const { status } = letterState(letter, now)
    counts[status] += 1
    if (status === 'ready' && !letter.openedAt) counts.unread += 1
  }
  return counts
}
