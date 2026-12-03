import { parseDateOnly } from './date.js'

// 花费分析：把旅行费用记录汇总成「花在哪、哪天花多少、预算还剩多少」。
// 只使用用户自己录入的费用（route.expenses 的预计与实际），不推测实时价格。
// 金额统一换算成整数分后计算，避免浮点误差；未录入的费用计为「待确认」，绝不当成 0 元。

export const EXPENSE_CATEGORIES = ['住宿', '交通', '门票', '餐饮', '购物', '其他']
export const OTHER_CATEGORY = '其他'

// 费用记录的分类原本只是工作台下拉框里的自由文本，旧数据可能为空或不在清单内。
export function normalizeCategory(value) {
  const text = String(value ?? '').trim()
  if (!text) return OTHER_CATEGORY
  if (EXPENSE_CATEGORIES.includes(text)) return text
  // 「景点门票」这类包含关系在旧数据里很常见，归一到一个主类，避免图表里出现长尾类别。
  const matched = EXPENSE_CATEGORIES.find(category => text.includes(category))
  return matched || OTHER_CATEGORY
}

const centsOf = value => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number * 100) : null
}

const isBlank = value => value === null || value === undefined || value === ''

// 记录里的日期可能缺失或非法（旧草稿、跨页添加）。非法日期不进每日图表，但要单独计数，不静默当成今天。
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  try { parseDateOnly(value); return value } catch { return '' }
}

function readRecord(expense, index) {
  const estimateCents = isBlank(expense?.estimate) ? null : centsOf(expense.estimate)
  const actualCents = isBlank(expense?.actual) ? null : centsOf(expense.actual)
  return {
    index,
    key: typeof expense?.id === 'string' && expense.id ? expense.id : String(index),
    title: String(expense?.title ?? '').trim(),
    category: normalizeCategory(expense?.category),
    rawCategory: String(expense?.category ?? '').trim(),
    estimateCents: estimateCents !== null && estimateCents >= 0 ? estimateCents : null,
    actualCents: actualCents !== null && actualCents >= 0 ? actualCents : null,
    date: validDate(expense?.date),
    // 用餐计划（dining.js）会自动生成一条带 sourceMealId 的预计费用，单独标出来便于核对。
    fromMeal: Boolean(expense?.sourceMealId)
  }
}

/**
 * 汇总一次旅行的费用记录。
 *
 * @param {object} route 旅行对象，读取 route.expenses（预计/实际，单位元）
 * @returns {{
 *   records: Array<object>, categories: Array<object>, weeks: Array<object>,
 *   budget: object, totals: object, gaps: object
 * }}
 *   金额字段全部是整数分；`null` 一律表示「待确认」，不是 0。
 */
export function expenseStats(route) {
  const raw = Array.isArray(route?.expenses) ? route.expenses : []
  const records = raw.filter(expense => expense && typeof expense === 'object').map(readRecord)

  // —— 分类汇总：分别统计预计与实际，两种口径都保留，页面不会把预计当成实际。
  const categoryMap = new Map()
  for (const record of records) {
    const entry = categoryMap.get(record.category)
      || { category: record.category, estimateCents: 0, actualCents: 0, count: 0, pending: 0 }
    if (record.estimateCents === null && record.actualCents === null) entry.pending += 1
    else {
      entry.estimateCents += record.estimateCents ?? 0
      entry.actualCents += record.actualCents ?? 0
    }
    entry.count += 1
    categoryMap.set(record.category, entry)
  }
  const estimateTotal = [...categoryMap.values()].reduce((sum, entry) => sum + entry.estimateCents, 0)
  const actualTotal = [...categoryMap.values()].reduce((sum, entry) => sum + entry.actualCents, 0)
  const categories = [...categoryMap.values()]
    // 按金额排序，同金额按固定分类顺序，保证同样的数据每次渲染顺序一致。
    .sort((a, b) => (b.estimateCents + b.actualCents) - (a.estimateCents + a.actualCents)
      || EXPENSE_CATEGORIES.indexOf(a.category) - EXPENSE_CATEGORIES.indexOf(b.category))
    .map(entry => ({
      ...entry,
      share: estimateTotal > 0 ? entry.estimateCents / estimateTotal : 0
    }))

  // —— 每日汇总：只统计有合法日期的记录，并覆盖「旅行的每一天」，方便看出空档与集中花销。
  //    返回字段名为 weeks，实际是按天的明细（一天一行），不是周汇总。
  const dayMap = new Map()
  const tripStart = validDate(route?.startDate)
  const tripEnd = validDate(route?.endDate)
  if (tripStart && tripEnd && tripStart <= tripEnd) {
    let cursor = tripStart
    let guard = 0
    while (cursor <= tripEnd && guard < 400) {
      dayMap.set(cursor, { date: cursor, estimateCents: 0, actualCents: 0, count: 0 })
      cursor = shiftDay(cursor, 1)
      guard += 1
    }
  }
  let undated = 0
  for (const record of records) {
    if (!record.date) { undated += 1; continue }
    const entry = dayMap.get(record.date) || { date: record.date, estimateCents: 0, actualCents: 0, count: 0 }
    entry.estimateCents += record.estimateCents ?? 0
    entry.actualCents += record.actualCents ?? 0
    entry.count += 1
    dayMap.set(record.date, entry)
  }
  const weeks = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date))

  // —— 预算：上限来自 route.budget（元）。未填写不等于零预算，此时状态一律为 unknown。
  const budgetCents = isBlank(route?.budget) ? null : centsOf(route.budget)
  const limit = budgetCents !== null && budgetCents >= 0 ? budgetCents : null
  const budget = {
    limitCents: limit,
    estimateCents: estimateTotal,
    actualCents: actualTotal,
    // 预计与预算的差：负数表示预计已经超出预算。
    estimateRemainingCents: limit === null ? null : limit - estimateTotal,
    actualRemainingCents: limit === null ? null : limit - actualTotal,
    state: limit === null ? 'unknown' : estimateTotal > limit ? 'over' : 'ok',
    // 预计费用的使用率，超过 100% 时保留真实比例（例如 1.35），由页面决定如何展示。
    usedRatio: limit === null || limit === 0 ? null : estimateTotal / limit,
    // 还有多少条费用没有填预计金额：这些金额不在 usedRatio 里，实际可能更高。
    pendingEstimate: records.filter(record => record.estimateCents === null).length,
    pendingActual: records.filter(record => record.actualCents === null).length
  }

  // —— 数据缺口：页面用这些计数提示「这个分析还不完整」，而不是给出精确的假结论。
  const gaps = {
    empty: records.length === 0,
    pendingEstimate: budget.pendingEstimate,
    pendingActual: budget.pendingActual,
    // 既没有预计也没有实际，这条记录对金额分析没有任何贡献。
    pendingBoth: records.filter(record => record.estimateCents === null && record.actualCents === null).length,
    // 日期缺失或非法，无法计入「每日花销」，也不能默认归到今天。
    undated
  }

  return {
    records,
    categories,
    weeks,
    budget,
    totals: {
      count: records.length,
      estimateCents: estimateTotal,
      actualCents: actualTotal,
      // 有实际支出的记录数，用来说明「实际」这一列只覆盖了多少笔。
      actualCount: records.filter(record => record.actualCents !== null).length
    },
    gaps
  }
}

// 只处理 YYYY-MM-DD，按 UTC 平移日历日，避免夏令时让日期错位。
function shiftDay(date, offset) {
  const value = parseDateOnly(date)
  value.setUTCDate(value.getUTCDate() + offset)
  return value.toISOString().slice(0, 10)
}

// 页面渲染条形图用的纯比例：最贵的一项固定为 1，其余按比例缩放；
// 全部为 0 或没有数据时返回 0，避免除零产生 NaN 写进样式。
export function barRatio(cents, peakCents) {
  if (!Number.isFinite(cents) || !Number.isFinite(peakCents) || peakCents <= 0 || cents <= 0) return 0
  return Math.min(1, cents / peakCents)
}

export function peakCents(rows, field = 'estimateCents') {
  return (rows || []).reduce((max, row) => Math.max(max, Number(row?.[field]) || 0), 0)
}
