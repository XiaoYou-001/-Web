// 多币种工具：币种目录、汇率校验与金额折算。
//
// 设计原则（与账本一致）：
// - 金额一律用整数「最小单位」计算。人民币 2 位小数，日元 0 位，两者混用时必须分别取整，
//   不能假装所有币种都是 100 进 1。
// - 汇率完全由用户手工填写并显式保存，不联网抓取、不读缓存、不写死一份“今天的汇率”。
//   没有汇率就明确报「缺少汇率」，绝不默默按 1 折算成同一个数。
// - 折算只用于显示与结算参考，原始记录的币种与金额永不改写。

/**
 * 币种目录。`minorUnits` 是该币种最小单位的小数位数：
 * JPY/KRW 没有小数位（存的是「円」本身），其余按 2 位。
 * `travel` 标记常用旅行币种，用于界面排序，不代表任何汇率有效性。
 */
export const CURRENCIES = [
  { code: 'CNY', label: '人民币', symbol: '¥', minorUnits: 2, travel: true },
  { code: 'HKD', label: '港币', symbol: 'HK$', minorUnits: 2, travel: true },
  { code: 'MOP', label: '澳门元', symbol: 'MOP$', minorUnits: 2, travel: true },
  { code: 'TWD', label: '新台币', symbol: 'NT$', minorUnits: 2, travel: true },
  { code: 'JPY', label: '日元', symbol: 'JP¥', minorUnits: 0, travel: true },
  { code: 'KRW', label: '韩元', symbol: '₩', minorUnits: 0, travel: true },
  { code: 'THB', label: '泰铢', symbol: '฿', minorUnits: 2, travel: true },
  { code: 'SGD', label: '新加坡元', symbol: 'S$', minorUnits: 2, travel: true },
  { code: 'MYR', label: '马来西亚林吉特', symbol: 'RM', minorUnits: 2, travel: true },
  { code: 'IDR', label: '印尼盾', symbol: 'Rp', minorUnits: 2, travel: false },
  { code: 'VND', label: '越南盾', symbol: '₫', minorUnits: 0, travel: false },
  { code: 'PHP', label: '菲律宾比索', symbol: '₱', minorUnits: 2, travel: false },
  { code: 'USD', label: '美元', symbol: 'US$', minorUnits: 2, travel: true },
  { code: 'EUR', label: '欧元', symbol: '€', minorUnits: 2, travel: true },
  { code: 'GBP', label: '英镑', symbol: '£', minorUnits: 2, travel: true },
  { code: 'AUD', label: '澳元', symbol: 'A$', minorUnits: 2, travel: true },
  { code: 'NZD', label: '新西兰元', symbol: 'NZ$', minorUnits: 2, travel: true },
  { code: 'CAD', label: '加拿大元', symbol: 'C$', minorUnits: 2, travel: false },
  { code: 'CHF', label: '瑞士法郎', symbol: 'CHF', minorUnits: 2, travel: false },
  { code: 'AED', label: '阿联酋迪拉姆', symbol: 'AED', minorUnits: 2, travel: false },
  { code: 'TRY', label: '土耳其里拉', symbol: '₺', minorUnits: 2, travel: false },
  { code: 'EGP', label: '埃及镑', symbol: 'E£', minorUnits: 2, travel: false },
  { code: 'RUB', label: '俄罗斯卢布', symbol: '₽', minorUnits: 2, travel: false },
  { code: 'ZAR', label: '南非兰特', symbol: 'R', minorUnits: 2, travel: false },
  { code: 'BRL', label: '巴西雷亚尔', symbol: 'R$', minorUnits: 2, travel: false },
  { code: 'INR', label: '印度卢比', symbol: '₹', minorUnits: 2, travel: false }
]

export const BASE_CURRENCY = 'CNY'
export const MAX_RATE = 100000

const BY_CODE = new Map(CURRENCIES.map(item => [item.code, item]))

export function isCurrencyCode(code) {
  return typeof code === 'string' && BY_CODE.has(code)
}

/** 取币种定义；无法识别的代码返回 null，调用方必须自己决定如何降级，不要静默替换成人民币。 */
export function currencyOf(code) {
  return BY_CODE.get(code) || null
}

export function currencyLabel(code) {
  const item = currencyOf(code)
  return item ? `${item.label}（${item.code}）` : String(code ?? '未知币种')
}

export function minorUnitsOf(code) {
  return currencyOf(code)?.minorUnits ?? 2
}

/** 金额输入框的步长与占位：日元这类 0 位小数币种不该提示用户填 .00。 */
export function amountPlaceholder(code) {
  return minorUnitsOf(code) === 0 ? '0' : '0.00'
}

/**
 * 把用户输入的金额文本转成该币种的最小单位整数。
 * 小数位超过该币种精度会直接报错，而不是悄悄四舍五入——
 * 例如日元只接受整数，避免把「1500.4 円」这种不存在的金额存进去。
 */
export function parseAmount(value, code) {
  const item = currencyOf(code)
  if (!item) throw new Error('请选择有效的币种')
  const text = typeof value === 'number' ? String(value) : String(value ?? '').trim()
  if (!text) throw new Error('请输入金额')
  const precision = item.minorUnits
  const pattern = precision === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${precision}})?$`)
  if (!pattern.test(text)) {
    throw new Error(precision === 0 ? '该币种金额需为整数' : `金额需为最多 ${precision} 位小数的非负数字`)
  }
  const [whole, fraction = ''] = text.split('.')
  const scale = 10 ** precision
  const units = Number(whole) * scale + Number((fraction + '0'.repeat(precision)).slice(0, precision) || 0)
  if (!Number.isSafeInteger(units)) throw new Error('金额过大')
  return units
}

/** 最小单位整数 → 带固定小数位的字符串，用于回填输入框。 */
export function formatAmount(units, code) {
  if (!Number.isSafeInteger(units)) throw new Error('金额需为整数')
  const precision = minorUnitsOf(code)
  if (precision === 0) return String(units)
  const sign = units < 0 ? '-' : ''
  const abs = Math.abs(units)
  return `${sign}${Math.floor(abs / 10 ** precision)}.${String(abs % 10 ** precision).padStart(precision, '0')}`
}

/** 带符号的展示文本，例如 ¥12.34、JP¥1500、₩8000。符号后紧跟数字，不带多余空格。 */
export function formatMoney(units, code) {
  const item = currencyOf(code)
  const symbol = item?.symbol ?? String(code ?? '')
  // 日元与人民币都用 ¥，单独用「JP¥」区分，避免两张账单混看时认错。
  const prefix = code === 'JPY' ? 'JP¥' : symbol
  return `${prefix}${formatAmount(units, code)}`
}

/**
 * 汇率：1 单位 `from` 币种 = rate 单位 `to` 币种。
 * 接受最多 6 位小数的正数；0、负数、非数字一律拒绝，避免除零与「免费」的错觉。
 */
export function parseRate(value) {
  const text = typeof value === 'number' ? String(value) : String(value ?? '').trim()
  if (!text) throw new Error('请输入汇率')
  if (!/^\d+(\.\d{1,6})?$/.test(text)) throw new Error('汇率需为最多 6 位小数的正数')
  const rate = Number(text)
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('汇率需大于 0')
  if (rate > MAX_RATE) throw new Error('汇率超出合理范围，请检查是否填错')
  return rate
}

/**
 * 把 `units` 单位的最小单位金额按汇率折算到目标币种的最小单位，四舍五入到整数。
 * 计算路径：最小单位 → 主单位 → 乘汇率 → 目标最小单位，全程避免浮点累加误差。
 */
export function convertAmount(units, fromCode, toCode, rate) {
  // 汇率最多 6 位小数：乘成整数再算，避免 0.29 * 100 这类浮点误差把结果推到别的整数上。
  const SCALE = 1e6
  if (!Number.isSafeInteger(units)) throw new Error('金额需为整数')
  const from = currencyOf(fromCode)
  const to = currencyOf(toCode)
  if (!from) throw new Error('请选择有效的原币种')
  if (!to) throw new Error('请选择有效的目标币种')
  if (from.code === to.code) return units
  const parsed = parseRate(rate)
  // 汇率是「1 单位原币 = rate 单位目标币」，先换到主单位再换到目标最小单位：
  // 例：1001 円 × 0.048 = 48.048 元 → 4805 分。
  const numerator = BigInt(units) * BigInt(Math.round(parsed * SCALE))
  const denominator = BigInt(10 ** from.minorUnits) * BigInt(SCALE) / BigInt(10 ** to.minorUnits)
  // 四舍五入（正数金额）：(2a + b) / 2b 后向下取整，等价于 round(a / b)。
  const rounded = (numerator * 2n + denominator) / (denominator * 2n)
  const result = Number(rounded)
  if (!Number.isSafeInteger(result)) throw new Error('折算结果过大')
  return result
}

/**
 * 汇率表：「X → CNY」形式的单向映射，值为汇率文本。
 * 账本只保存用户填过的条目，缺的那条就是缺，不做任何兜底猜测。
 */
export function createRateBook() {
  return {}
}

export function readRate(rateBook, code) {
  const raw = rateBook && typeof rateBook === 'object' ? rateBook[code] : undefined
  if (raw === undefined || raw === null || raw === '') return null
  try { return parseRate(raw) } catch { return null }
}

export function setRate(rateBook, code, value) {
  if (!isCurrencyCode(code)) throw new Error('请选择有效的币种')
  if (code === BASE_CURRENCY) throw new Error('基准币种不需要汇率')
  const book = rateBook && typeof rateBook === 'object' ? rateBook : {}
  if (value === '' || value === null || value === undefined) {
    delete book[code]
    return book
  }
  book[code] = String(parseRate(value))
  return book
}

/** 缺少哪些币种的汇率；空数组表示全部齐备。用于在界面上如实提示，而不是假装算得出来。 */
export function missingRates(rateBook, codes) {
  const unique = [...new Set(codes)].filter(code => isCurrencyCode(code) && code !== BASE_CURRENCY)
  return unique.filter(code => readRate(rateBook, code) === null)
}

/**
 * 把一条支出折算成基准币种。缺少汇率时返回 null 并给出原因，
 * 调用方必须把这一类金额排除在合计之外，并单独提示「N 笔缺少汇率」。
 */
export function toBaseAmount(units, code, rateBook, baseCode = BASE_CURRENCY) {
  if (!isCurrencyCode(code)) return { value: null, reason: `未知币种 ${code}` }
  if (code === baseCode) return { value: units, reason: '' }
  const rate = readRate(rateBook, code)
  if (rate === null) return { value: null, reason: `缺少 ${code} → ${baseCode} 汇率` }
  try {
    return { value: convertAmount(units, code, baseCode, rate), reason: '' }
  } catch (error) {
    return { value: null, reason: error.message }
  }
}
