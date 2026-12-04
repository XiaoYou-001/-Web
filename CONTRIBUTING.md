# 开发约定（CONTRIBUTING.md）

配套 `ARCHITECTURE.md`。这里只写**动手时会用到的动作清单**。

## 0. 提交前必跑

```bash
npm run lint               # ESLint（含 boundaries 分层规则，必须 0 error）
npm test                   # 全部单元测试（含架构测试）
npm run build              # 构建 + 打包体积预算
node scripts/check-imports.mjs
```

四条全绿才提交。`npm run lint` 目前允许的 warning 只有 13 条历史遗留
（`no-unused-vars` 11 条、`vue/no-v-html` 2 条），新增 warning 请顺手修掉。

## 1. 我要加一个新功能页面

1. 判断它属于哪个业务域：
   - 已有域能覆盖 → 直接把页面放进 `src/domains/<域>/views/`
   - 确实是新业务 → 按第 2 步建域
2. 页面里只 import：
   - `src/shared/ui/*`（通用组件、PageHeader）
   - `src/utils/*`（纯函数）
   - `src/services/*`、`src/stores/*`、`src/composables/*`（应用服务）
   - **绝不能** import `src/views/*` 或 `src/components/*`（旧结构只能反过来调域）
3. 在 `src/router/index.js` 用懒加载注册：`() => import('../domains/<域>/views/XxxView.vue')`

> 注意：`src/views/` 下的旧页面在逐步迁移。**不要**往 `src/views/` 新增文件。

## 2. 我要加一个新业务域

```powershell
Copy-Item -Recurse src/domains/_template src/domains/<your-domain>
Remove-Item src/domains/<your-domain>/README.md
```

1. 在 `scripts/arch-rules.mjs` 的 `DOMAIN_NAMES` 增加域名（架构测试会校验一一对应）
2. 在 `src/domains/<域>/index.js` 导出对外能力
3. `npm test` —— 架构测试会检查：目录与清单一致、有 `index.js`、无跨域直连、import 都可达

检查清单：

- [ ] 域内代码不 import `src/views`、`src/components`、`src/router`
- [ ] 其它代码不 import `<域>/xxx.js` 内部文件，只 import `<域>/index.js`
- [ ] 域内 `utils/` 是纯函数（无 `localStorage`、无 `fetch`）
- [ ] 新增的路由页面用懒加载

## 3. 我要加一个后端接口

1. 判断归属：已有后端域能覆盖就加在 `server/domains/<域>/` 里；否则新建域并登记到
   `scripts/arch-rules-server.mjs` 的 `SERVER_DOMAIN_NAMES`
2. 域内一律导出**工厂函数**（`createXxxRouter({ ...依赖 })`），不要 export 单例 router
3. 在 `server/app.js` 的 `createApp()` 里挂一行 `app.use('/api/xxx', createXxxRouter({...}))`
4. **不要**在 `server.js` 里加任何路由或中间件（架构测试会检查）
5. 运行环境变量统一在 `server/shared/config/serverConfig.js` 解析，业务代码不直接读 `process.env`
   （`createApp` 会传入 `env`）
6. 后端可以复用 `src/utils/*` 的纯函数，写成 `../../../src/utils/x.js`；
   **不能**引用 `src/services`、`src/stores`、`src/views`

检查清单：

- [ ] 错误响应统一 `{ code, error }` JSON，不把上游原文/敏感诊断透给浏览器
- [ ] 涉及上游配额的接口必须限流（复用 `server/shared/rateLimit/rateLimiter.js`）
- [ ] 落盘目录可通过环境变量覆盖，默认值在 `.gitignore` 覆盖范围内

## 4. 我要改架构规则

只改规则文件，不要散落硬编码：

| 想做的事 | 改哪里 |
| --- | --- |
| 新增一层 / 调整某个文件所属层 | `scripts/arch-rules.mjs` → `FILE_CATEGORIES` |
| 新增/删除业务域 | `scripts/arch-rules.mjs` → `DOMAIN_NAMES` |
| 调整域允许的子目录 | `scripts/arch-rules.mjs` → `DOMAIN_LAYOUT` |
| 新增后端层/域 | `scripts/arch-rules-server.mjs` |
| 调整 ESLint 生效范围 | `eslint.config.js` |

改完必须 `npm test` + `npm run lint` 双通过。

## 5. 编码与文件操作注意

- 所有文本文件都是 **UTF-8**。**不要**用 PowerShell 的 `>` / `Set-Content` 写源码
  （Windows PowerShell 5.1 会写成 UTF-16LE 并破坏中文）。用编辑器或 Node 的
  `readFileSync/writeFileSync(p, s, 'utf8')`。
- 仓库 `core.autocrlf=true`，**不要**做全仓库换行符归一化，避免整文件 diff。
- 批量改 import 的脚本请写成 `.mjs` 一次性脚本并**在提交前删除**，
  否则会留下无人维护的迁移工具（`scripts/` 已被 ESLint 忽略，更不会被发现）。
- `deploy/*.local`、`*.local.js`、`*.local.vue` 是本地环境文件，不入库、不提交。

## 6. 测试放哪里

| 测试类型 | 位置 | 命名 |
| --- | --- | --- |
| 单元/集成（跨主题共用） | `tests/*.test.js` | 按主题命名 |
| 域内测试 | `tests/domains/<域>/*.test.js` | 目录名必须是已登记的域 |
| 架构 | `tests/architecture.test.js` | 唯一 |
| 端到端 | `tests/e2e/` | `run-all.mjs` |

`npm test` 运行 `tests/*.test.js` 与 `tests/domains/*/*.test.js`。新增域测试时：

- 目录名必须与 `scripts/arch-rules.mjs` 的 `DOMAIN_NAMES` 一致，否则架构测试直接失败；
- 从 `tests/domains/<域>/` 引 `src/` 要写三级回退 `'../../../src/...'`（该目录相对仓库根是
  三层），引测试辅助模块是两级 `'../../helpers/...'`（`tests/helpers/`）；
- 补一个 `npm run test:<域>` 脚本，例如 `"test:timel": "node --test tests/domains/timel/*.test.js"`。

改动 import 路径后跑一次 `npm run test:imports`（即 `node scripts/check-imports.mjs`），
它会列出所有解析不到文件的相对 import；CI 也把它当门禁。
