/**
 * 时序信笺：把「时间」编码成可以被读出的印戳。
 *
 * 四组编码（干支纪年、地支时辰、日内序数、星期）既不依赖 Intl，
 * 也不依赖运行环境的本地时区；唯一需要时区的地方是「此刻在某地是几点」，
 * 由 `instantInZone` 与 `zoneOffsetMinutes` 用 UTC 时间戳现场计算。
 *
 * 目标日期一律使用 UTC 零点表示日界线，避免 DST 切换日的日期漂移。
 *
 * 除 `dayFromNow` 外，所有函数只依赖传入的时刻与明确给出的时区：
 * 不读本机时区，因此同一份数据在任何机器上算出同一组印戳。
 */

export const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥']
export const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']
export const ANIMALS = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪']
export const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const MINUTE_OF_DAY = 1440
/** 候选项「几天后」的间隔：页面用它生成可选投递日。 */
export const HORIZON_OFFSETS = [0, 1, 3, 7]

/** 时辰边界：子 23:00–00:59，丑 01:00–02:59 …，每个时辰 120 分钟。 */
export function branchByMinute(minuteOfDay) {
  assertMinute(minuteOfDay)
  const index = Math.floor(((minuteOfDay + 60) % MINUTE_OF_DAY) / 120) % BRANCHES.length
  return BRANCHES[index]
}

/** 时辰的钟点区间，如「晨 07:00–08:59」。 */
export function branchWindow(branch) {
  const index = BRANCHES.indexOf(branch)
  if (index < 0) return ''
  const start = (index * 2 + 23) % 24
  const pad = value => String(value).padStart(2, '0')
  return `${pad(start)}:00–${pad((start + 1) % 24)}:59`
}

/** 时辰的现代说法，用于信首一行说明。 */
export const BRANCH_LABELS = ['子夜', '凌晨', '清晨', '清晨', '上午', '上午', '正午', '午后', '午后', '傍晚', '入夜', '深夜']

export function branchLabel(branch) {
  const index = BRANCHES.indexOf(branch)
  return index < 0 ? '' : BRANCH_LABELS[index]
}

/** 每日序数戳：当天的第 N 个「四分钟」，00:00–23:59 共 360 格，形如 `ANK-217`。 */
export function ankingOfMinute(minuteOfDay) {
  assertMinute(minuteOfDay)
  return `ANK-${String(Math.floor(minuteOfDay / 4) + 1).padStart(3, '0')}`
}

/** 星期戳：周一为 WD-01。 */
export function weekdayOfDate(dayUtc) {
  return WEEKDAYS[(weekdayIndex(dayUtc)) % 7]
}

/** 任务窗戳：日期 + 星期，形如 `2026-12-03 · 周四`。 */
export function windowStamp(dayUtc) {
  return `${isoDay(dayUtc)} · ${weekdayOfDate(dayUtc)}`
}

/** 通俗的落款时段说法。 */
export function timeOfDayLabel(minuteOfDay) {
  assertMinute(minuteOfDay)
  const hour = Math.floor(minuteOfDay / 60)
  if (hour < 5) return '深夜'
  if (hour < 8) return '清晨'
  if (hour < 11) return '上午'
  if (hour < 13) return '午后'
  if (hour < 17) return '下午'
  if (hour < 19) return '傍晚'
  if (hour < 22) return '夜里'
  return '深夜'
}

/**
 * 干支纪年。以近似的立春（2 月 4 日）为年界，
 * 否则年初的信件会被算到上一年的干支上。
 */
export function ganzhiYear(year, monthIndex, day) {
  const gregorianYear = (monthIndex < 1 || (monthIndex === 1 && day < 4)) ? year - 1 : year
  const stem = STEMS[((gregorianYear - 4) % 10 + 10) % 10]
  const branch = BRANCHES[((gregorianYear - 4) % 12 + 12) % 12]
  return { stem, branch, text: `${stem}${branch}年`, animal: ANIMALS[((gregorianYear - 4) % 12 + 12) % 12] }
}

/** ISO 星期序号：周一为 0。 */
export function weekdayIndex(dayUtc) {
  return (new Date(dayUtc).getUTCDay() + 6) % 7
}

/**
 * 把日界线对齐到 UTC 零点的日期。非法输入返回 NaN，由调用方报错。
 */
export function toDayValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value / 86400000) * 86400000
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return NaN
  const [, y, m, d] = match.map(Number)
  const utc = Date.UTC(y, m - 1, d)
  if (isoDay(utc) !== value.trim()) return NaN
  return utc
}

export function isoDay(dayUtc) {
  return new Date(dayUtc).toISOString().slice(0, 10)
}

/** 今天（UTC 日界线）之后的第 offset 天。 */
export function dayFromNow(offsetDays = 0) {
  return Math.floor(Date.now() / 86400000) * 86400000 + offsetDays * 86400000
}

/**
 * 依白名单时区取「此刻在该时区的钟面时刻」。
 *
 * Intl 在本地返回该时区的年、月、日、时、分；再用 formatToParts 取 GMT 偏移，
 * 由 UTC 时间戳减去偏移即可反推一个可计算的 Date（其 UTC 读数就是当地读数）。
 * 这种方式不依赖进程的 TZ 环境变量，对夏令时也正确。
 */
export function instantInZone(instant, timeZone) {
  const date = instant instanceof Date ? instant : new Date(instant)
  if (Number.isNaN(date.getTime())) throw new RangeError('时间戳无效')
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(date)
  const pick = type => Number(parts.find(part => part.type === type)?.value)
  const year = pick('year')
  let hour = pick('hour')
  if (hour === 24) hour = 0
  return { year, month: pick('month'), day: pick('day'), hour, minute: pick('minute'), minuteOfDay: hour * 60 + pick('minute') }
}

/** 某时区在某一刻相对 UTC 的偏移分钟数（东正西负）。 */
export function zoneOffsetMinutes(instant, timeZone) {
  const date = instant instanceof Date ? instant : new Date(instant)
  const inZone = instantInZone(date, timeZone).minuteOfDay
  return inZone - (date.getUTCHours() * 60 + date.getUTCMinutes())
}

/** 偏移分钟数的可读写法，如 `UTC+08:00`。 */
export function formatOffset(offsetMinutes) {
  const value = Math.trunc(offsetMinutes)
  const sign = value < 0 ? '-' : '+'
  const abs = Math.abs(value)
  const hours = Math.floor(abs / 60)
  const minutes = abs % 60
  if (minutes === 0) return `UTC${sign}${String(hours).padStart(2, '0')}`
  return `UTC${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

export function assertMinute(minuteOfDay) {
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= MINUTE_OF_DAY) {
    throw new RangeError('日内分钟必须是 0 到 1439 的整数')
  }
}
