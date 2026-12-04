/**
 * 浏览器会话的最小读取器。
 *
 * 这里只回答一个问题：当前登录会话的账号 ID 是什么。
 * 它读取的是 authService 写入 localStorage 的 `currentUser` / `isAuthenticated` 键，
 * 但不依赖 services 层——services 负责写入与校验账号，纯工具与 domain 代码只允许读会话。
 * 键名与结构发生变化时，只需同步修改本文件。
 */

/**
 * 读取当前会话中的账号 ID；未登录时返回空字符串。
 * 任何存储异常（隐私模式、容量不足、内容损坏）都按未登录处理，调用方自行决定是否抛错。
 */
export function readSessionUserId() {
  try {
    if (localStorage.getItem('isAuthenticated') !== 'true') return ''
    const session = JSON.parse(localStorage.getItem('currentUser'))
    return session && typeof session.id === 'string' ? session.id : ''
  } catch {
    return ''
  }
}
