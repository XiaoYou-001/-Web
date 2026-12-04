/**
 * 后端（server/）架构规则单一定义源。
 *
 * 与前端 scripts/arch-rules.mjs 平行：同一个文件既被 scripts/check-arch-server.mjs 使用，
 * 也被 tests/architecture.test.js 使用，避免"文档一套、检查另一套"。
 *
 * 分层模型（详见 ARCHITECTURE.md）：
 *
 *   app        server/app.js                       组装层：挂中间件与路由，不含业务逻辑
 *   domain     server/domains/<域>/**              业务域：路由工厂 + 域内实现
 *   shared     server/shared/**                    基础设施：账号认证、配置、错误处理、限流、SSE
 *
 * 跨域复用只允许两种方向：domain → shared，以及 domain → src/utils 的纯函数。
 * 禁止 domain → domain（跨域直连）、shared → domain、任何层 → server/app.js。
 */

/** 后端业务域清单。新增域必须同时在这里登记。 */
export const SERVER_DOMAIN_NAMES = Object.freeze(['ai', 'collaboration', 'map', 'shares', 'weather']);

/** 后端文件类别：(server 相对 glob, category)，顺序即优先级。 */
export const SERVER_FILE_CATEGORIES = [
  ['app.js', 'app'],
  ['domains/*/index.js', 'domain-entry'],
  ['domains/**', 'domain'],
  ['shared/**', 'shared']
];

/** 所有后端文件类别。 */
export const SERVER_ALL_CATEGORIES = Object.freeze(['app', 'domain-entry', 'domain', 'shared']);

/** 后端域的标准子目录契约。 */
export const SERVER_DOMAIN_LAYOUT = Object.freeze({
  required: Object.freeze([]),
  optional: Object.freeze(['index.js', 'README.md', 'data', 'components'])
});

/** 后端入口文件：只有它允许监听端口与读取 .env。 */
export const SERVER_ENTRY_FILE = 'server.js';

/** 后端失败信息模板。 */
export const SERVER_POLICIES = [
  {
    from: 'app',
    allow: ['shared', 'domain', 'domain-entry'],
    message: 'server/app.js 只做组装：可以挂载 shared 与各业务域的工厂，但不要承载业务逻辑（放到 domains/ 里）。'
  },
  {
    from: 'domain-entry',
    allow: ['domain', 'shared'],
    disallow: ['domain'],
    message: '后端业务域之间禁止直接引用：抽出公共部分到 server/shared，或经对方 index.js 导出。'
  },
  {
    from: 'domain',
    allow: ['shared', 'domain', 'src-utils'],
    disallow: ['app'],
    message: '业务域不能反向依赖 server/app.js：组装顺序由 app.js 决定，域只导出工厂函数。'
  },
  {
    from: 'shared',
    allow: ['shared', 'src-utils'],
    message: 'server/shared 是基础设施层：不能依赖任何业务域或 server/app.js。'
  }
];
