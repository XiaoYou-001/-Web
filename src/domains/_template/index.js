/**
 * <域> 域公开出口（模板）。
 *
 * 新建业务域的标准动作（详见 ARCHITECTURE.md）：
 *   1. 复制 src/domains/_template 为 src/domains/<your-domain>
 *   2. 在 scripts/arch-rules.mjs 的 DOMAIN_NAMES 中登记域名
 *   3. 在本文件导出所有需要跨层使用的能力
 *   4. 运行 npm test：架构测试会校验域结构、跨域引用与 import 可达性
 *
 * 约定：域内的其它文件都属于内部实现，外部（视图、其它域、composables）
 * 只能 import 本文件。这样域内重构不会波及调用方。
 */

// 示例：把内部实现按"能力"而不是按"文件"导出
export { formatExampleLabel } from './utils/format.js'
export { EXAMPLE_CITIES } from './data/exampleCities.js'
