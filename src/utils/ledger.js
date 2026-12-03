import { createId } from './id.js'
import { parseDateOnly, localDateString } from './date.js'
import {
  BASE_CURRENCY, isCurrencyCode, currencyOf, parseAmount, formatMoney, parseRate,
  readRate, convertAmount, toBaseAmount
} from './currency.js'

// 旅行账本：金额以各币种的最小单位整数计算（人民币 2 位、日元 0 位）。
// 每笔支出保留自己的币种原件；分账与结算统一折算到账本基准币种（人民币）。
// 汇率由用户手工填写：缺汇率的那一笔不会被算进合计，而是单独提示，绝不按 1 折算。
export const LEDGER_CURRENCY = BASE_CURRENCY
export const LEDGER_CATEGORIES = ['餐饮', '交通', '住宿', '门票', '购物', '其他']
export const SPLIT_MODES = ['even', 'custom']

// 人民币专用的两个旧接口保留原名（既有调用方和测试都依赖），其余币种走 parseAmount。
export function yuanToCents(value) {
  const text = typeof value === 'number' ? String(value) : String(value ?? '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new Error('金额需为最多两位小数的非负数字')
  const [whole, fraction = ''] = text.split('.')
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2))
  if (!Number.isSafeInteger(cents)) throw new Error('金额过大')
  return cents
}

export function centsToYuan(cents) {
  if (!Number.isSafeInteger(cents)) throw new Error('金额需为整数分')
  return (cents / 100).toFixed(2)
}

export function formatCents(cents) {
  return `¥${centsToYuan(cents)}`
}

/** 按币种把用户输入的金额文本转成该币种的最小单位整数。 */
export function amountToUnits(value, code = LEDGER_CURRENCY) {
  return parseAmount(value, code)
}

/** 按币种展示金额，例如 ¥12.34、JP¥1500。 */
export function formatAmount(units, code = LEDGER_CURRENCY) {
  return formatMoney(units, code)
}

/**
 * 界面用：把外币金额按手工汇率折算成基准币种的文本。
 * 缺汇率时返回 `{ text: '', reason }`，由界面原样提示，绝不返回一个「差不多」的数字。
 */
export function convertedText(expense, ledger) {
  const code = currencyOfExpense(expense, ledger)
  const base = baseCurrencyOf(ledger)
  if (code === base) return { text: '', reason: '' }
  const rate = readRate(ratesOf(ledger), code)
  if (rate === null) return { text: '', reason: `缺少 ${code} → ${base} 汇率` }
  if (!Number.isSafeInteger(expense?.amountCents)) return { text: '', reason: '金额数据异常' }
  try {
    return { text: formatMoney(convertAmount(expense.amountCents, code, base, rate), base), reason: '' }
  } catch (error) {
    return { text: '', reason: error.message }
  }
}

/**
 * 账本里实际使用的汇率表。`ensureLedger` 会把它补成对象，
 * 但只读路径（例如统计）也要能容忍缺失，因此统一走这个取值函数。
 */
export function ratesOf(ledger) {
  const rates = ledger?.rates
  return rates && typeof rates === 'object' && !Array.isArray(rates) ? rates : {}
}

/** 账本基准币种：历史数据没有 currency 字段时按人民币处理。 */
export function baseCurrencyOf(ledger) {
  return isCurrencyCode(ledger?.currency) ? ledger.currency : BASE_CURRENCY
}

export function createLedger() {
  return { version: 1, currency: LEDGER_CURRENCY, rates: {}, members: [], expenses: [], settlements: [], updatedAt: '' }
}

function validMemberId(ledger, id) {
  return ledger.members.some(member => member.id === id)
}

export function ensureLedger(route) {
  if (!route || typeof route !== 'object') throw new Error('旅行信息无效')
  const ledger = route.ledger
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) route.ledger = createLedger()
  // 旧账本没有 currency/rates 字段，视为人民币账本；已有合法币种就保留，不强行改回人民币。
  route.ledger.currency = baseCurrencyOf(route.ledger)
  // 旧账本没有 rates，或存成了数组/字符串这类脏数据时，统一补成空表。
  const rates = route.ledger.rates
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) route.ledger.rates = {}
  route.ledger.members = Array.isArray(route.ledger.members)
    ? route.ledger.members.filter(member => member && typeof member.id === 'string' && typeof member.name === 'string')
    : []
  route.ledger.expenses = Array.isArray(route.ledger.expenses) ? route.ledger.expenses : []
  route.ledger.settlements = Array.isArray(route.ledger.settlements) ? route.ledger.settlements : []
  return route.ledger
}

export function readLedger(route) {
  const ledger = route?.ledger
  return {
    currency: baseCurrencyOf(ledger),
    rates: ratesOf(ledger),
    members: Array.isArray(ledger?.members) ? ledger.members.filter(member => member && typeof member.id === 'string') : [],
    expenses: Array.isArray(ledger?.expenses) ? ledger.expenses.filter(expense => expense && typeof expense.id === 'string') : [],
    settlements: Array.isArray(ledger?.settlements) ? ledger.settlements.filter(item => item && typeof item.id === 'string') : []
  }
}

/** 支出的币种：旧记录没有 currency 字段，按当时唯一可能的基准币种理解。 */
export function currencyOfExpense(expense, ledger) {
  return isCurrencyCode(expense?.currency) ? expense.currency : baseCurrencyOf(ledger)
}

/**
 * 设置手工汇率：`code → 基准币种`。传入空值表示删除该条。
 * 只保存用户填过的条目；没有条目就是没有，导出的备份里也一眼能看出来。
 */
export function setLedgerRate(route, code, value) {
  const ledger = ensureLedger(route)
  const base = baseCurrencyOf(ledger)
  if (!isCurrencyCode(code)) throw new Error('请选择有效的币种')
  if (code === base) throw new Error('基准币种不需要汇率')
  if (value === '' || value === null || value === undefined) delete ledger.rates[code]
  else ledger.rates[code] = String(parseRate(value))
  ledger.updatedAt = new Date().toISOString()
  return ledger.rates
}

export function addLedgerMember(route, name) {
  const ledger = ensureLedger(route)
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ')
  if (!clean) throw new Error('请输入同行人名称')
  if (clean.length > 20) throw new Error('同行人名称需为20字以内')
  if (ledger.members.some(member => member.name === clean)) throw new Error('该同行人已存在')
  if (ledger.members.length >= 30) throw new Error('同行人最多 30 人')
  const member = { id: createId(), name: clean, createdAt: new Date().toISOString() }
  ledger.members.push(member)
  ledger.updatedAt = new Date().toISOString()
  return member
}

export function removeLedgerMember(route, id) {
  const ledger = ensureLedger(route)
  const member = ledger.members.find(item => item.id === id)
  if (!member) throw new Error('该同行人已不存在，请刷新后重试')
  if (ledger.expenses.some(expense => expense.payerId === id
    || (expense.shares && Object.hasOwn(expense.shares, id))
    || (Array.isArray(expense.participantIds) && expense.participantIds.includes(id)))) {
    throw new Error('该同行人已有支出记录，不能移除；可先删除相关支出')
  }
  if (ledger.settlements.some(item => item.fromId === id || item.toId === id)) {
    throw new Error('该同行人已有结算记录，不能移除；可先撤销结算')
  }
  ledger.members = ledger.members.filter(item => item.id !== id)
  ledger.updatedAt = new Date().toISOString()
}

// 余数规则：按成员添加顺序（其次按 id 升序）每人补 1 分，保证分摊合计等于支出金额。
// 传入 trip 的账本成员顺序时，余数给最先加入的同行人，与界面“按成员顺序分配”一致。
export function splitEven(totalCents, participantIds, memberOrder = []) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw new Error('支出金额无效')
  const ids = [...new Set(participantIds)]
  if (!ids.length) throw new Error('请选择至少一位分摊参与人')
  const base = Math.floor(totalCents / ids.length)
  const remainder = totalCents - base * ids.length
  const rank = new Map(memberOrder.map((id, index) => [id, index]))
  const order = [...ids].sort((a, b) => {
    const first = rank.has(a) ? rank.get(a) : Number.MAX_SAFE_INTEGER
    const second = rank.has(b) ? rank.get(b) : Number.MAX_SAFE_INTEGER
    if (first !== second) return first - second
    return String(a).localeCompare(String(b))
  })
  const shares = {}
  for (const id of ids) shares[id] = base
  for (let index = 0; index < remainder; index += 1) shares[order[index]] += 1
  return shares
}

function memberOrderOf(ledger) {
  return Array.isArray(ledger.members) ? ledger.members.map(member => member.id) : []
}

function validateShares(ledger, input) {
  const total = input.amountCents
  const code = input.currency || baseCurrencyOf(ledger)
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('支出金额需大于 0')
  if (!validMemberId(ledger, input.payerId)) throw new Error('请选择付款人')
  const participants = [...new Set(input.participantIds || [])]
  if (!participants.length) throw new Error('请选择至少一位分摊参与人')
  for (const id of participants) if (!validMemberId(ledger, id)) throw new Error('分摊参与人无效')
  if (input.splitMode === 'custom') {
    const provided = input.shares || {}
    const shares = {}
    let sum = 0
    for (const id of participants) {
      const value = provided[id]
      if (!Number.isSafeInteger(value) || value < 0) throw new Error(`自定义分摊金额需为非负整数（${currencyOf(code)?.label || code}的最小单位）`)
      shares[id] = value
      sum += value
    }
    if (sum !== total) throw new Error(`自定义分摊合计 ${formatMoney(sum, code)} 与支出金额 ${formatMoney(total, code)} 不一致`)
    return shares
  }
  if (input.splitMode !== undefined && input.splitMode !== 'even') throw new Error('分摊方式无效')
  return splitEven(total, participants, memberOrderOf(ledger))
}

/**
 * 校验并解析一笔支出的币种与金额。
 * 同时传入 amountCents 与 amount 时，两者必须指同一金额，避免界面与数据对不上却无人发现。
 */
function resolveAmount(ledger, input, fallbackUnits) {
  const code = input.currency === undefined ? baseCurrencyOf(ledger) : input.currency
  if (!isCurrencyCode(code)) throw new Error('请选择有效的币种')
  const explicit = Number.isSafeInteger(input.amountCents) ? input.amountCents : null
  const parsed = input.amount !== undefined && input.amount !== '' && input.amount !== null
    ? amountToUnits(input.amount, code)
    : null
  if (explicit !== null && parsed !== null && explicit !== parsed) {
    throw new Error('金额与币种不匹配，请重新填写')
  }
  const units = explicit ?? parsed ?? fallbackUnits
  if (!Number.isSafeInteger(units)) throw new Error('支出金额无效')
  return { currency: code, amountCents: units }
}

export function addLedgerExpense(route, input) {
  const ledger = ensureLedger(route)
  if (!input || typeof input !== 'object') throw new Error('支出信息无效')
  const title = String(input.title ?? '').trim()
  if (!title) throw new Error('请输入支出名称')
  if (title.length > 60) throw new Error('支出名称需为60字以内')
  const category = LEDGER_CATEGORIES.includes(input.category) ? input.category : '其他'
  const date = input.date || localDateString()
  parseDateOnly(date)
  const { currency, amountCents } = resolveAmount(ledger, input)
  const splitMode = input.splitMode === 'custom' ? 'custom' : 'even'
  if (input.sourceExpenseId && ledger.expenses.some(expense => expense.sourceExpenseId === input.sourceExpenseId)) {
    throw new Error('该实际支出已记入账本，未重复添加')
  }
  const shares = validateShares(ledger, { amountCents, payerId: input.payerId, participantIds: input.participantIds, splitMode, shares: input.shares, currency })
  const expense = {
    id: createId(),
    title,
    category,
    currency,
    amountCents,
    payerId: input.payerId,
    participantIds: [...new Set(input.participantIds)],
    splitMode,
    shares,
    note: typeof input.note === 'string' ? input.note.slice(0, 300) : '',
    date,
    sourceExpenseId: typeof input.sourceExpenseId === 'string' ? input.sourceExpenseId : '',
    createdAt: new Date().toISOString(),
    updatedAt: ''
  }
  ledger.expenses.push(expense)
  ledger.updatedAt = new Date().toISOString()
  return expense
}

export function findLedgerExpense(route, id) {
  return ensureLedger(route).expenses.find(expense => expense.id === id) || null
}

export function settlementCovering(ledger, expenseId) {
  return (ledger.settlements || []).find(item => Array.isArray(item.coveredExpenseIds) && item.coveredExpenseIds.includes(expenseId)) || null
}

export function updateLedgerExpense(route, id, patch = {}) {
  const ledger = ensureLedger(route)
  const expense = ledger.expenses.find(item => item.id === id)
  if (!expense) throw new Error('该支出已不存在，请刷新后重试')
  const settlement = settlementCovering(ledger, id)
  if (settlement) throw new Error('该支出已包含在结算记录中，请先撤销对应结算再修改')
  // 币种可以改，金额必须按新币种的精度重新解析，不能沿用旧币种的小数位。
  const patchCurrency = patch.currency === undefined ? undefined : patch.currency
  const targetCurrency = patchCurrency ?? currencyOfExpense(expense, ledger)
  if (!isCurrencyCode(targetCurrency)) throw new Error('请选择有效的币种')
  const { currency, amountCents } = resolveAmount(
    ledger,
    { currency: targetCurrency, amountCents: patch.amountCents, amount: patch.amount },
    expense.amountCents
  )
  // 换了币种却没给新金额，等于把旧数字当成新币种的金额，必须明确报错而不是默默改单位。
  if (patchCurrency !== undefined && patchCurrency !== currencyOfExpense(expense, ledger)
      && patch.amountCents === undefined && (patch.amount === undefined || patch.amount === '')) {
    throw new Error('更换币种时请重新填写金额')
  }
  const payerId = patch.payerId ?? expense.payerId
  const participantIds = patch.participantIds ?? expense.participantIds
  const splitMode = patch.splitMode ?? expense.splitMode
  const title = patch.title === undefined ? expense.title : String(patch.title).trim()
  if (!title) throw new Error('请输入支出名称')
  if (title.length > 60) throw new Error('支出名称需为60字以内')
  const date = patch.date ?? expense.date
  parseDateOnly(date)
  const category = patch.category === undefined ? expense.category : (LEDGER_CATEGORIES.includes(patch.category) ? patch.category : '其他')
  const shares = validateShares(ledger, { amountCents, payerId, participantIds, splitMode, shares: patch.shares ?? expense.shares, currency })
  Object.assign(expense, {
    title, category, currency, amountCents, payerId, participantIds: [...new Set(participantIds)], splitMode, shares,
    note: patch.note === undefined ? expense.note : String(patch.note).slice(0, 300),
    date, updatedAt: new Date().toISOString()
  })
  ledger.updatedAt = new Date().toISOString()
  return expense
}

export function removeLedgerExpense(route, id) {
  const ledger = ensureLedger(route)
  const expense = ledger.expenses.find(item => item.id === id)
  if (!expense) throw new Error('该支出已不存在，请刷新后重试')
  const settlement = settlementCovering(ledger, id)
  if (settlement) throw new Error('该支出已包含在结算记录中，请先撤销对应结算再删除')
  ledger.expenses = ledger.expenses.filter(item => item.id !== id)
  ledger.updatedAt = new Date().toISOString()
}

export function expenseShares(expense) {
  const shares = expense.shares && typeof expense.shares === 'object' ? expense.shares : {}
  const participants = Array.isArray(expense.participantIds) ? expense.participantIds : Object.keys(shares)
  const result = {}
  let sum = 0
  for (const id of participants) {
    const value = Number.isSafeInteger(shares[id]) ? shares[id] : 0
    result[id] = value
    sum += value
  }
  if (sum !== expense.amountCents) throw new Error('账本数据异常：分摊合计与支出金额不一致')
  return result
}

// 兼容直接传入账本对象；传入旅行时只读取 route.ledger，绝不要把旅行本身的旧版 expenses 当成账本。
function ledgerOf(input) {
  if (!input || typeof input !== 'object') return {}
  if (input.ledger && typeof input.ledger === 'object') return input.ledger
  if (Array.isArray(input.members) && !Array.isArray(input.routes)) return input
  return {}
}

/**
 * 把一笔支出的金额与分摊折算到基准币种。
 * 每个参与人的分摊单独折算后再相加，可能与「先合计再折算」差一两分；
 * 这里以「逐人折算」为准，并把这个差额显式报告出来，而不是假装没有。
 */
/**
 * 一笔支出在「基准币种」下的合计与每个人的应承担额。
 * - `total` 把整笔金额一次性折算，是官方口径（界面显示与结算判断都用它）。
 * - `shares` 为了让每个人的分摊加起来等于 total，按比例重新分配：
 *   先按四舍五入给出初始值，再把差额逐分补/扣到分摊最多的人身上，做到分毫不差。
 * - `missing` 为 true 时 total 与 shares 都是 null：缺汇率就明确算不出来，绝不按 1 折算。
 */
export function convertExpense(expense, ledger) {
  const base = baseCurrencyOf(ledger)
  const rates = ratesOf(ledger)
  const code = currencyOfExpense(expense, ledger)
  const shares = expenseShares(expense)
  if (code === base) {
    return { currency: code, base, total: expense.amountCents, shares, missing: false, reason: '', drift: 0 }
  }
  const converted = toBaseAmount(expense.amountCents, code, rates, base)
  if (converted.value === null) {
    return { currency: code, base, total: null, shares: null, missing: true, reason: converted.reason, drift: 0 }
  }
  const total = converted.value
  const entries = Object.entries(shares)
  const convertedShares = {}
  let assigned = 0
  for (const [id, units] of entries) {
    const one = toBaseAmount(units, code, rates, base)
    if (one.value === null) {
      return { currency: code, base, total: null, shares: null, missing: true, reason: one.reason, drift: 0 }
    }
    convertedShares[id] = one.value
    assigned += one.value
  }
  // 把逐人折算产生的差额补平，保证「各人分摊之和 = 整笔折算金额」。
  let delta = total - assigned
  const order = [...entries].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
  while (delta !== 0 && order.length) {
    let moved = false
    for (const [id] of order) {
      if (delta === 0) break
      const step = delta > 0 ? 1 : -1
      const next = convertedShares[id] + step
      if (next < 0) continue
      convertedShares[id] = next
      delta -= step
      moved = true
    }
    if (!moved) break
  }
  return { currency: code, base, total, shares: convertedShares, missing: false, reason: '', drift: total - assigned }
}

// paid / share / net：net 为正表示应收，为负表示应付。所有人的 net 合计为 0。
// 所有金额都已折算到账本基准币种；缺汇率的那一笔不计入合计，另存为 missing 列表。
export function ledgerBalances(input) {
  const ledger = ledgerOf(input)
  const base = baseCurrencyOf(ledger)
  const members = Array.isArray(ledger.members) ? ledger.members : []
  const expenses = Array.isArray(ledger.expenses) ? ledger.expenses : []
  const settlements = Array.isArray(ledger.settlements) ? ledger.settlements : []
  const totals = new Map(members.map(member => [member.id, { id: member.id, name: member.name, paid: 0, share: 0, transferred: 0, received: 0 }]))
  let expenseTotal = 0
  const missing = []
  const missingCodes = new Set()
  for (const expense of expenses) {
    const converted = convertExpense(expense, ledger)
    if (converted.missing) {
      // 缺汇率：这一笔完全不参与分账，单独报出来，避免用错误数字凑出一个「已结清」。
      missing.push({ id: expense.id, title: expense.title, currency: converted.currency, amountCents: expense.amountCents, reason: converted.reason })
      missingCodes.add(converted.currency)
      continue
    }
    expenseTotal += converted.total
    const payer = totals.get(expense.payerId)
    if (payer) payer.paid += converted.total
    for (const [id, units] of Object.entries(converted.shares)) {
      const entry = totals.get(id)
      if (entry) entry.share += units
    }
  }
  for (const settlement of settlements) {
    const from = totals.get(settlement.fromId)
    const to = totals.get(settlement.toId)
    if (from) from.transferred += settlement.amountCents
    if (to) to.received += settlement.amountCents
  }
  const rows = [...totals.values()].map(row => {
    const net = row.paid - row.share
    return { ...row, net, remaining: net + row.transferred - row.received }
  })
  const remainingSum = rows.reduce((sum, row) => sum + row.remaining, 0)
  return {
    base,
    rows,
    expenseTotal,
    missing,
    missingCodes: [...missingCodes],
    complete: missing.length === 0,
    settlementTotal: settlements.reduce((sum, item) => sum + item.amountCents, 0),
    settled: missing.length === 0 && remainingSum === 0 && rows.every(row => row.remaining === 0),
    remainingSum
  }
}

// 建议转账：贪心配对，结果确定；仅用于建议，不代表真实支付。
export function suggestedTransfers(balances) {
  const debtors = balances.rows.filter(row => row.remaining < 0).map(row => ({ id: row.id, name: row.name, amount: -row.remaining })).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))
  const creditors = balances.rows.filter(row => row.remaining > 0).map(row => ({ id: row.id, name: row.name, amount: row.remaining })).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))
  const transfers = []
  let debtorIndex = 0, creditorIndex = 0
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex], creditor = creditors[creditorIndex]
    const amount = Math.min(debtor.amount, creditor.amount)
    if (amount > 0) transfers.push({ fromId: debtor.id, fromName: debtor.name, toId: creditor.id, toName: creditor.name, amountCents: amount })
    debtor.amount -= amount
    creditor.amount -= amount
    if (debtor.amount === 0) debtorIndex += 1
    if (creditor.amount === 0) creditorIndex += 1
  }
  return transfers
}

// 结算记录只表示“在应用内登记了一次转账”，不表示实际付款已完成。
// 只有同时满足“方向一致（收款人垫付）”“金额已覆盖该方向全部未结算垫付”时，
// 才把这些支出标记为已结算并锁定编辑；部分转账不会锁住任何支出。
// 外币支出按基准币种的折算值判断是否被覆盖；缺汇率的支出无法判断，一律不锁定。
export function recordSettlement(route, input) {
  const ledger = ensureLedger(route)
  const base = baseCurrencyOf(ledger)
  if (!input || typeof input !== 'object') throw new Error('结算信息无效')
  if (!validMemberId(ledger, input.fromId) || !validMemberId(ledger, input.toId)) throw new Error('请选择结算双方')
  if (input.fromId === input.toId) throw new Error('结算双方不能是同一个人')
  const amountCents = Number.isSafeInteger(input.amountCents) ? input.amountCents : yuanToCents(input.amount)
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('结算金额需大于 0')
  const settled = ledger.expenses
    .filter(expense => !settlementCovering(ledger, expense.id))
    .filter(expense => expense.payerId === input.toId
      && expense.shares && (expense.shares[input.fromId] || 0) > 0)
  const convertedOwed = settled.map(expense => ({
    expense,
    owed: (convertExpense(expense, ledger).shares || {})[input.fromId]
  })).filter(item => Number.isSafeInteger(item.owed) && item.owed > 0)
  const owed = convertedOwed.reduce((sum, item) => sum + item.owed, 0)
  const coveredExpenseIds = owed > 0 && amountCents >= owed
    ? convertedOwed.map(item => item.expense.id)
    : []
  const settlement = {
    id: createId(),
    fromId: input.fromId,
    toId: input.toId,
    currency: base,
    amountCents,
    coveredExpenseIds,
    note: typeof input.note === 'string' ? input.note.slice(0, 200) : '',
    date: input.date || localDateString(),
    createdAt: new Date().toISOString()
  }
  parseDateOnly(settlement.date)
  ledger.settlements.push(settlement)
  ledger.updatedAt = new Date().toISOString()
  return settlement
}

export function revokeSettlement(route, id) {
  const ledger = ensureLedger(route)
  const index = ledger.settlements.findIndex(item => item.id === id)
  if (index === -1) throw new Error('该结算记录已不存在，请刷新后重试')
  ledger.settlements.splice(index, 1)
  ledger.updatedAt = new Date().toISOString()
}

export function reconcileExpenseIds(expenses = []) {
  let changed = false
  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') continue
    if (typeof expense.id !== 'string' || !expense.id) { expense.id = createId(); changed = true }
  }
  return changed
}

// 早期版本把“实际支出”的数组下标当作 sourceExpenseId：删除前面的记录后会错位，
// 可能导致同一笔真实支出被重复入账。这里给实际支出补稳定 id，并迁移旧下标。
export function migrateExpenseSources(route) {
  if (!route || typeof route !== 'object') return false
  const expenses = Array.isArray(route.expenses) ? route.expenses : []
  let changed = reconcileExpenseIds(expenses)
  const ledger = route.ledger
  if (ledger && Array.isArray(ledger.expenses)) {
    for (const expense of ledger.expenses) {
      if (!expense || typeof expense.sourceExpenseId !== 'string' || !/^\d+$/.test(expense.sourceExpenseId)) continue
      const target = expenses[Number(expense.sourceExpenseId)]
      if (target && typeof target.id === 'string' && target.id) {
        expense.sourceExpenseId = target.id
        changed = true
      }
    }
  }
  if (changed && ledger && typeof ledger === 'object') ledger.updatedAt = new Date().toISOString()
  return changed
}

/**
 * 账本摘要。`totalCents` 只汇总基准币种的支出，
 * 其余币种按币种分别列出（`byCurrency`），绝不把日元和人民币直接相加成一个数。
 */
export function ledgerSummary(route) {
  const ledger = readLedger(route)
  const base = ledger.currency
  const noSourceIds = new Set(ledger.expenses.map(expense => expense.sourceExpenseId).filter(Boolean))
  const byCurrency = new Map()
  for (const expense of ledger.expenses) {
    if (!Number.isSafeInteger(expense.amountCents)) continue
    const code = currencyOfExpense(expense, ledger)
    byCurrency.set(code, (byCurrency.get(code) || 0) + expense.amountCents)
  }
  return {
    base,
    members: ledger.members.length,
    expenseCount: ledger.expenses.length,
    totalCents: byCurrency.get(base) || 0,
    byCurrency: [...byCurrency.entries()]
      .sort((a, b) => (a[0] === base ? -1 : b[0] === base ? 1 : b[1] - a[1] || a[0].localeCompare(b[0])))
      .map(([code, units]) => ({ code, amountCents: units })),
    settlementCount: ledger.settlements.length,
    hasLedger: ledger.expenses.length > 0,
    noSourceIds
  }
}
