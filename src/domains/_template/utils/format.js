/**
 * 域内纯函数示例（模板）。
 *
 * 存放位置约定：
 *   utils/      不含 DOM/网络访问的纯函数，最容易被测试覆盖
 *   data/       静态数据表（常量、演示数据）
 *   composables/ 组合式函数：可以依赖 stores/services，但仍只能本域使用
 *   components/ 只在本域复用的组件（跨域通用才上提到 src/shared/ui）
 *   views/      路由级页面组件，由 src/router 懒加载
 */

/**
 * 把城市名格式化成带后缀的标签。
 * @param {string} city
 * @returns {string}
 */
export function formatExampleLabel(city) {
  const name = typeof city === 'string' ? city.trim() : ''
  if (!name) return ''
  return `${name} · 城市声景`
}
