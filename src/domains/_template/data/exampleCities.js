/**
 * 域内静态数据示例（模板）。
 *
 * 演示数据与真实数据源分开：演示数据放 data/，
 * 需要网络请求的一律进 services/ 或本域的 api.js，不要在 data/ 里发生副作用。
 */
export const EXAMPLE_CITIES = Object.freeze([
  { id: 'beijing', name: '北京' },
  { id: 'shanghai', name: '上海' }
])
