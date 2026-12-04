/**
 * 时序信笺的四组印戳把它们编码回「一段时刻」。
 *
 * 本模块是纯函数：输入一段印戳（信封背面抄下来的四行字），输出该印戳
 * 对应的时区、钟点、干支与明日/同日光景，供「逆向译码」卡片使用。
 *
 * 诚实边界：四组印戳记录了「当地钟面时刻」，但没有记录具体年份；
 * 因此回译显示的是「同一个节气与钟点的任意一年」，年份由读者自填。
 */
import { BRANCHES, WEEKDAYS, branchWindow, branchLabel, ankingOfMinute, timeOfDayLabel, instantInZone } from './timeCodes.js'

export const TIME_ZONES = [
  { id: 'Asia/Shanghai', label: '中国标准时间', city: '北京 / 上海', symbol: '辰' },
  { id: 'Asia/Tokyo', label: '日本标准时间', city: '东京', symbol: '卯' },
  { id: 'Asia/Seoul', label: '韩国标准时间', city: '首尔', symbol: '申' },
  { id: 'Asia/Bangkok', label: '中南半岛时间（UTC+7）', city: '曼谷', symbol: '午' },
  { id: 'Asia/Singapore', label: '新加坡时间', city: '新加坡', symbol: '寅' },
  { id: 'Asia/Dubai', label: '海湾时间', city: '迪拜', symbol: '酉' },
  { id: 'Europe/London', label: '英国时间（含夏令时）', city: '伦敦', symbol: '戌' },
  { id: 'Europe/Paris', label: '中欧时间（含夏令时）', city: '巴黎', symbol: '未' },
  { id: 'America/New_York', label: '美东时间（含夏令时）', city: '纽约', symbol: '亥' },
  { id: 'Australia/Sydney', label: '澳东时间（含夏令时）', city: '悉尼', symbol: '巳' }
]

const ZONE_IDS = new Set(TIME_ZONES.map(zone => zone.id))

export function findTimeZone(id) {
  return TIME_ZONES.find(zone => zone.id === id) || null
}

/** 当时区数据不可用时（极少数裁剪过的运行时），退回到 UTC 日期与钟点，不让页面崩掉。 */
export function safeInstantInZone(instant, timeZone) {
  const zone = ZONE_IDS.has(timeZone) ? timeZone : 'Asia/Shanghai'
  try {
    return { ...instantInZone(instant, zone), zone }
  } catch {
    return { ...fallbackInstant(instant), zone }
  }
}

function fallbackInstant(instant) {
  const date = instant instanceof Date ? instant : new Date(instant)
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: date.getUTCHours(), minute: date.getUTCMinutes(), minuteOfDay: date.getUTCHours() * 60 + date.getUTCMinutes() }
}

/** 解析一组印戳。字段可能来自用户抄写，因此宽松但严格：
 * 时区必须属于白名单，钟点必须落在 00:00–23:59。
 */
export function decodePostmark(input) {
  const zone = findTimeZone(typeof input?.zone === 'string' ? input.zone : '')
  const minuteOfDay = Number(input?.minuteOfDay)
  if (!zone) throw new Error('未知的时区编码')
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= 1440) throw new Error('日内分钟超出范围')
  const branch = BRANCHES[Math.floor(((minuteOfDay + 60) % 1440) / 120)]
  const weekdayIndex = WEEKDAYS.indexOf(input?.weekday)
  return {
    zone,
    minuteOfDay,
    branch,
    branchLabel: branchLabel(branch),
    branchWindow: branchWindow(branch),
    anking: ankingOfMinute(minuteOfDay),
    timeOfDay: timeOfDayLabel(minuteOfDay),
    weekday: weekdayIndex >= 0 ? WEEKDAYS[weekdayIndex] : '',
    clock: `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`
  }
}

/** 两个印戳之间的时差（分钟），用于「对方此刻比你早/晚多久」。 */
export function postmarkGap(a, b) {
  if (!a || !b) return null
  const diff = (b.minuteOfDay ?? 0) - (a.minuteOfDay ?? 0)
  const wrapped = ((diff + 720) % 1440 + 1440) % 1440 - 720
  return wrapped === -720 ? 720 : wrapped
}

/** 时差的中文写法，例如「早 1 小时 20 分」。 */
export function formatGap(minutes) {
  if (minutes === null || minutes === undefined) return ''
  if (minutes === 0) return '同一钟面'
  const abs = Math.abs(minutes)
  const hours = Math.floor(abs / 60)
  const rest = abs % 60
  const text = hours ? `${hours} 小时${rest ? ` ${rest} 分` : ''}` : `${rest} 分`
  return `${minutes > 0 ? '早' : '晚'} ${text}`
}
