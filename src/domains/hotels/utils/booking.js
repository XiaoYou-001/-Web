/**
 * 预订与价格提醒的纯计算。
 *
 * 抽出来的理由：景点页与酒店页各自维护了一份"从存储里取订阅 → 立即检查 → 汇总结果"
 * 的重复实现，且预订金额计算藏在组件 setup 里无法单测。这里只保留**无副作用**的部分，
 * 读写 store 与提示 toast 仍留在各自的域内 composable。
 */

/**
 * 确定性哈希：同一个输入永远得到同一个值。
 * 用于生成"看起来随机、实际可复现"的房型余量与每日价格波动——
 * 测试与演示都不会因为随机数而抖动。
 */
export function stableHash(value) {
  let hash = 0
  const text = String(value ?? '')
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  return hash
}

/**
 * 房型余量（1~5 间）。演示数据，用确定性哈希保证同一房型每次都显示同样的余量。
 */
export function roomStock(hotel, roomName) {
  return (stableHash(`${hotel?.id}:${roomName}`) % 5) + 1
}

/** 两日相差的晚数；无效日期或离店不晚于入住时返回 0。 */
export function nightsBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0
  const diff = (new Date(checkOut) - new Date(checkIn)) / 86400000
  return diff > 0 ? Math.round(diff) : 0
}

/** 订阅目标价的默认值：按挂牌价的百分比取整到「角」，并收敛到 0 以上。 */
export function suggestedTargetPrice(price, ratio) {
  const value = Number(price) || 0
  return Math.max(0, Math.round(value * ratio) / 100)
}

/** 把目标价规整到两位小数；非法值返回 null，调用方据此拒绝保存。 */
export function normalizeTargetPrice(input) {
  const value = Number(input)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100) / 100
}

/**
 * 立即检查价格订阅后要展示的文案。
 * @param {Array<{notification?: {message?: string}}>} results 每轮检查返回的提醒
 * @returns {string[]} 至少一条，保证结果区不空
 */
export function summarizePriceCheck(results) {
  const list = Array.isArray(results) ? results : []
  if (list.length === 0) return ['本轮检查未触发降价提醒。']
  return list.map(item => item?.notification?.message || '价格已变化')
}

/** 某个订阅已触发的提醒条数。 */
export function countAlertsFor(alerts, subscription) {
  const list = Array.isArray(alerts) ? alerts : []
  return list.filter(alert => alert?.subscriptionId === subscription?.id).length
}
