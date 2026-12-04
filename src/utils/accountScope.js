/**
 * 按账号隔离的浏览器存储作用域。
 *
 * 时序信笺、声音足迹等功能各自使用独立的存储键，但都需要同一套账号校验：
 * 登录才允许写入；读写时检查账号是否仍是当前账号，切换账号后旧页面不能覆盖新账号的数据。
 * 这里只抽出这段公共逻辑，既有的 travel_data / soundprint 键与结构保持不变。
 *
 * 依赖方向：本文件属于纯工具层，只读取会话，不依赖 services 层（见 ARCHITECTURE.md 分层约束）。
 */
import { readSessionUserId } from './storageSession.js'

/** 返回当前登录账号 ID；未登录或账号已切换时抛出明确的中文错误。 */
export function requireAccount(expectedOwnerId, action = '保存数据') {
  const currentId = readSessionUserId()
  if (!currentId) throw new Error(`请先登录后再${action}`)
  if (expectedOwnerId !== undefined && expectedOwnerId !== currentId) throw new Error('账号已切换，请重新打开页面后操作')
  return currentId
}

/** 账号未登录时返回空结果而不是抛错，供页面首次渲染使用。 */
export function currentAccountId() {
  return readSessionUserId()
}

/** 深拷贝，避免调用方持有存储中的同一个对象引用。 */
export function cloneValue(value) {
  return JSON.parse(JSON.stringify(value))
}

/**
 * 从 localStorage 读取 JSON。返回 undefined 表示键不存在。
 * 读取被拒、内容损坏时抛出带前缀的错误，原始文本始终保留。
 */
export function readJson(key, label) {
  let rawText
  try {
    rawText = localStorage.getItem(key)
  } catch {
    throw new Error(`无法读取${label}，请检查浏览器存储权限`)
  }
  if (rawText === null) return undefined
  try {
    return JSON.parse(rawText)
  } catch {
    throw new Error(`已保存的${label}无法读取，原始记录已保留，请勿清除浏览器数据`)
  }
}

export function writeJson(key, value, label) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    throw new Error(`保存${label}失败，请检查浏览器存储权限或剩余空间`)
  }
}
