/**
 * 时序信笺：把一封信在「过去的某个时刻」投入，让它在「未来的某一天」被取出。
 *
 * 本模块只包含纯函数，不读写浏览器存储：
 *  - 校验并规范输入，拒绝空信纸、极长文本与无效日期；
 *  - 给定「投入时刻」与「投递日」，算出封面上的四组印戳；
 *  - 按时间窗把信封分成「已可开启 / 在途 / 未来待开启」。
 *
 * 所有比较都用 UTC 时间戳；「某地此刻」由 Intl 时区现算，
 * 因此同一份数据在任何机器、任何本地时区打开都得到同样的结果。
 * 一个刻意保留的诚实边界：印戳记录的是「当地钟面」，没有记年份，
 * 所以一封往年的信现在重开，日期会显示成今年的同一天（见 README 的说明）。
 */
import {
  toDayValue, isoDay, dayFromNow, branchByMinute, ankingOfMinute, weekdayOfDate,
  windowStamp, timeOfDayLabel, ganzhiYear, formatOffset, branchWindow, BRANCHES, HORIZON_OFFSETS
} from './timeCodes.js'
import { safeInstantInZone } from './postmark.js'

export const ADDRESS_FIELDS = [
  { key: 'to', label: '寄给谁', placeholder: '例如：三年后的我、还在路上的你', max: 40 },
  { key: 'place', label: '寄往哪里', placeholder: '例如：大理古城、下一站', max: 40 },
  { key: 'weather', label: '此刻的天色', placeholder: '例如：雨刚停，风从湖面过来', max: 40 },
  { key: 'scent', label: '空气里的气味或声音', placeholder: '例如：茶香、远处的汽笛', max: 40 }
]

export const MAX_BODY = 2000
/** 投递日最多可选到提交之后 365 天，避免出现「一百年后」这种存不进回忆的日期。 */
export const MAX_HORIZON_DAYS = 365
/** 信封开启的钟点：投递日当天当地 12:00。 */
export const DELIVERY_HOUR = 12

const ADDRESS_KEYS = ADDRESS_FIELDS.map(field => field.key)
const trim = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const pad = value => String(value).padStart(2, '0')

export const LETTER_STATUS = {
  ready: '已可开启',
  sealed: '未来待开启'
}

/** 一个时间戳在某时区的四组印戳，以及便于展示的派生描述。 */
export function printMark(timestamp, zone) {
  if (!Number.isFinite(timestamp)) throw new RangeError('时间戳无效')
  const local = safeInstantInZone(new Date(timestamp), zone)
  const branch = branchByMinute(local.minuteOfDay)
  const anking = ankingOfMinute(local.minuteOfDay)
  const day = dayValueOfLocal(local)
  const ganzhi = ganzhiYear(local.year, local.month - 1, local.day)
  return {
    zone,
    civilDay: isoDay(day),
    clock: `${pad(local.hour)}:${pad(local.minute)}`,
    minuteOfDay: local.minuteOfDay,
    branch,
    branchWindow: branchWindow(branch),
    branchStart: (BRANCHES.indexOf(branch) * 2 + 23) % 24,
    anking,
    ankingNumber: Number(anking.slice(4)),
    weekday: weekdayOfDate(day),
    timeOfDay: timeOfDayLabel(local.minuteOfDay),
    ganzhi: ganzhi.text,
    animal: ganzhi.animal,
    offset: formatOffset(zoneOffset(timestamp, zone))
  }
}

/** 投递日（UTC 零点日界线）对应的当地日期字符串。 */
export function deliveryDayOf(dayUtc) {
  return isoDay(dayUtc)
}

/** 一封信的封存记录（写入存储的那份数据）。 */
export function buildLetter(draft, mark, id, serial, entryAt) {
  return {
    id,
    serial,
    entryAt,
    dayUtc: draft.dayUtc,
    openAt: openInstant(draft.dayUtc, draft.zone),
    zone: draft.zone,
    address: draft.address,
    body: draft.body,
    mark: JSON.parse(JSON.stringify(mark)),
    openedAt: null
  }
}

/**
 * 投递日当地 12:00 的时间戳。取 12:00 而不是 00:00，
 * 是为了让「什么时候能读」不取决于用户先打开哪个设备；封面上写 `L / 12` 即指此意。
 */
export function openInstant(dayUtc, zone) {
  const utcNoon = dayUtc + 12 * 3600000
  const local = safeInstantInZone(new Date(utcNoon), zone)
  const localNoonAsUtc = Date.UTC(local.year, local.month - 1, local.day, DELIVERY_HOUR, 0)
  return localNoonAsUtc - zoneOffset(utcNoon, zone) * 60000
}

function dayValueOfLocal(local) {
  return Date.UTC(local.year, local.month - 1, local.day)
}

function zoneOffset(timestamp, zone) {
  const local = safeInstantInZone(new Date(timestamp), zone)
  const utc = new Date(timestamp)
  return local.minuteOfDay - (utc.getUTCHours() * 60 + utc.getUTCMinutes())
}

/**
 * 校验并规范化一封新信。
 * @param {{ zone?: string, to?: string, place?: string, weather?: string, scent?: string, body?: string, dayUtc?: number }} input
 */
export function normalizeDraft(input) {
  const source = input && typeof input === 'object' ? input : {}
  const address = Object.fromEntries(ADDRESS_KEYS.map(key => [key, trim(source[key], 40)]))
  if (!address.to) throw new Error('请先填写「寄给谁」')
  const body = trim(source.body, MAX_BODY)
  if (!body) throw new Error('信纸还是空的，写上几句话再投递')
  if (typeof source.zone !== 'string' || !source.zone) throw new Error('缺少投递时区')
  if (!Number.isInteger(source.dayUtc)) throw new Error('请选择有效的投递日期')
  return { zone: source.zone, address, body, dayUtc: source.dayUtc }
}

export function serialOf(counter) {
  return `TM-${String(Math.max(1, Math.trunc(counter || 1))).padStart(3, '0')}`
}

/** 可选投递日：后面第 1、8、31、100 天，以及最远 365 天。 */
export const HORIZON_PRESETS = [...HORIZON_OFFSETS.filter(offset => offset > 0), 30, 100, MAX_HORIZON_DAYS]

export function horizonOptions() {
  return HORIZON_PRESETS.map(days => {
    const dayUtc = dayFromNow(days)
    return { days, dayUtc, isoDay: isoDay(dayUtc), label: `${days} 天后` }
  })
}

export function checkDeliveryDay(dayUtc) {
  if (!Number.isInteger(dayUtc) || isoDay(dayUtc) === 'Invalid Date') throw new Error('请选择有效的投递日期')
  const today = dayFromNow(0)
  const limit = dayFromNow(MAX_HORIZON_DAYS)
  if (dayUtc <= today) throw new Error('投递日必须在明天及以后；想马上读到的信不必投入时光')
  if (dayUtc > limit) throw new Error(`最多只能寄到 ${isoDay(limit)}（${MAX_HORIZON_DAYS} 天内）`)
  return dayUtc
}

/**
 * 按当前时刻给一封信定状态。
 * 状态只由「开启时刻」和「现在」决定，与是否打开过无关；
 * 「打开过」是独立的 `openedAt`，用于区分「还没读过」和「读过了」。
 */
export function letterState(letter, now = Date.now()) {
  if (!letter || !Number.isInteger(letter.dayUtc) || typeof letter.zone !== 'string') {
    return { status: 'sealed', label: LETTER_STATUS.sealed, openAt: NaN, dayUntil: NaN }
  }
  const openAt = openInstant(letter.dayUtc, letter.zone)
  if (now < openAt) {
    return { status: 'sealed', label: LETTER_STATUS.sealed, openAt, dayUntil: Math.ceil((openAt - now) / 86400000) }
  }
  return { status: 'ready', label: LETTER_STATUS.ready, openAt, dayUntil: 0 }
}

/** 时间倒序：越新投出的信排在越前面。 */
export function sortLetters(letters) {
  return [...(Array.isArray(letters) ? letters : [])].sort((a, b) => {
    if (a.entryAt === b.entryAt) return String(b.id).localeCompare(String(a.id))
    return b.entryAt - a.entryAt
  })
}

/** 用于界面的分组：待开启、已可开启，以及未读计数。 */
export function groupLetters(letters, now = Date.now()) {
  const buckets = { sealed: [], ready: [] }
  for (const letter of sortLetters(letters)) buckets[letterState(letter, now).status].push(letter)
  const unread = buckets.ready.filter(letter => !letter.openedAt).length
  return { sealed: buckets.sealed, ready: buckets.ready, unread, total: buckets.sealed.length + buckets.ready.length }
}

/** 信封封面上按顺序打印的四行地址。 */
export function coverLines(letter) {
  const address = letter?.address && typeof letter.address === 'object' ? letter.address : {}
  return ADDRESS_FIELDS.map(field => ({ ...field, value: typeof address[field.key] === 'string' ? address[field.key] : '' }))
}

/** 正文摘录：折叠空白、截断，避免在信封列表里撑开版面。 */
export function excerpt(body, length = 60) {
  const flat = typeof body === 'string' ? body.replace(/\s+/g, ' ').trim() : ''
  return flat.length > length ? `${flat.slice(0, length)}…` : flat
}

export { windowStamp, toDayValue, isoDay }
