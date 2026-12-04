# 架构说明（ARCHITECTURE.md）

本文件描述**可机器验证**的架构约定。所有规则都由代码强制，不是口头约定：

| 载体 | 作用 | 失败表现 |
| --- | --- | --- |
| `scripts/arch-rules.mjs` | 前端分层与依赖策略的**单一定义源** | — |
| `scripts/arch-rules-server.mjs` | 后端（`server/`）分层与依赖策略 | — |
| `eslint.config.js` + `boundaries` 插件 | 行级拦截：单条 `import` 越界即报错 | `npm run lint` 失败 |
| `tests/architecture.test.js` | 目录级复核：域清单、公开出口、跨域直连、import 可达性 | `npm test` 失败 |
| `scripts/check-imports.mjs` | 独立可达性守卫（不依赖 ESLint） | 退出码非 0 |
| `scripts/check-bundle.mjs` | 打包体积预算 | `npm run build` 失败 |

**改架构 = 改规则文件**。新增一层、调整某个文件的归属，只需修改 `FILE_CATEGORIES`
一行，lint 与测试会同时生效，避免"文档一套、检查一套"。

---

## 1. 整体分层

```
浏览器（Vue 3 SPA）                     Node 后端（Express 5）              Go 聊天网关
src/                                    server/                             go-chat-server/
├─ main.js / App.vue / router/  ───────► server.js（只做启动）
├─ domains/<域>/                        └─ app.js（只做组装）
├─ shared/config, shared/ui                ├─ domains/<域>/
├─ utils/                                  └─ shared/（认证/配置/错误/限流/SSE）
├─ stores, composables, services   ◄─── 复用 src/utils 纯函数
└─ views, components（迁移中的旧结构）
```

前端只通过 HTTP / WebSocket 与后后端通信；后端只允许复用 `src/utils` 里的**纯函数**
（日期、账本、共享行程校验），不允许反向依赖 `src/services`、`src/stores`、`src/views`。

---

## 2. 前端分层

| 类别 | 路径 | 职责 | 可以依赖 |
| --- | --- | --- | --- |
| `entry` | `src/main.js`、`src/App.vue`、`src/router/**` | 组装、路由表 | 所有层 |
| `domain` | `src/domains/<域>/**` | 业务域内部实现 | `shared`、`shared-ui`、`app`、本域 |
| `domain-entry` | `src/domains/<域>/index.js` | 域的公开出口 | 本域、外部公共层 |
| `shared-ui` | `src/shared/ui/**` | 无业务语义的通用组件 | `shared` |
| `shared` | `src/utils/**`、`src/shared/config/**` | 纯函数与配置 | 仅 `shared` |
| `app` | `src/stores/**`、`src/composables/**`、`src/services/**` | 应用服务层 | `shared`、`shared-ui`、`app` |
| `legacy` | `src/views/**`、`src/components/**`、`directives/`、`offline/`、`styles/` | 迁移中的旧结构 | 所有层（除域内部实现） |

硬性禁止（ESLint `boundaries/dependencies` 报错）：

1. `shared` → `app` / `domain` / `domain-entry` / `entry`
   （`src/utils` 与 `src/shared/config` 必须保持纯函数，副作用下沉到 `services`）
2. `shared-ui` → `app` / `domain` / `domain-entry` / `entry` / `legacy`
3. `domain` → `legacy` / `entry`
   （业务域是更内层的单元，旧页面应反向调用域的 `index.js`）
4. 跨域直连：`domains/a/**` → `domains/b/**`，唯一例外是 `domains/b/index.js`

> 已知事实：`src/utils/accountScope.js` 早期直接依赖 `services/authService.js`。
> 现已拆出 `src/utils/storageSession.js`（只读 `localStorage` 会话键），
> 让工具层重新变成纯读取，因此不再需要任何"提级例外"类别。

### 业务域目录契约

```
src/domains/<域>/
├─ index.js        必需 —— 唯一公开出口
├─ views/          路由级页面（router 懒加载）
├─ components/     域内组件
├─ composables/    域内组合式函数
├─ utils/          域内纯函数
├─ data/           静态/演示数据
├─ api.js          后端接口封装（可选）
├─ store.js        域内 Pinia store（可选）
└─ README.md       域说明（可选）
```

新建域的标准流程见 `src/domains/_template/README.md`，三步：复制模板 → 在
`DOMAIN_NAMES` 登记 → `npm test`。

当前已标准化的域：

| 域 | 公开出口 | 说明 |
| --- | --- | --- |
| `attractions` | `src/domains/attractions/index.js` | 景点目录、筛选/比较/价格提醒/加入行程（`AttractionsView` 的业务逻辑） |
| `hotels` | `src/domains/hotels/index.js` | 酒店目录、搜索筛选、预订与价格提醒（`HotelsView`、`ProfileView` 共用） |
| `soundscape` | `src/domains/soundscape/index.js` | 城市声景引擎、声音路线、声景分享卡、声音足迹（视图在 `views/`） |
| `_template` | — | 带 `_` 前缀，不参与域清单校验 |

### 页面装配（`create*Page`）

域内不只有纯函数：把「页面状态」装配成一个对象，是这个项目统一的写法。

```
src/domains/hotels/
├─ index.js                       唯一公开出口
├─ createHotelsPage.js            组合根：store + feedback + 服务 → 页面状态对象
├─ composables/
│  ├─ useHotelSearch.js           搜索/筛选/排序/分页（状态与规则）
│  ├─ useHotelBooking.js          预订状态机（房型、晚数、优惠、低价日历）
│  └─ priceAlertControls.js       价格提醒通用内核（纯函数 + 依赖注入）
├─ utils/booking.js               无副作用计算（哈希、余量、目标价、检查结果文案）
└─ data/                          演示数据
```

对应视图（`src/views/HotelsView.vue`）只剩三件事：**注册组件、调用组合根、渲染模板**。
拆解后的体积变化（同一份实现，只是把逻辑搬进域）：

| 视图 | 拆前 | 拆后 | `<script>` 变化 |
| --- | --- | --- | --- |
| `AttractionsView.vue` | 3768 行（script 936） | 2871 行（script 23） | −913 行（97.5%） |
| `HotelsView.vue` | 3691 行（script 846） | 2878 行（script 21） | −825 行（97.5%） |

剩下的行数全是模板与 `<style scoped>`。**为什么不按区块拆成子组件**：该组件用的是
`<style scoped>`（约 600 条规则），拆成子组件后所有选择器都得加 `:deep()`；
且测试用 `tests/helpers/vueView.js` 渲染真实 SFC，只把 `font-awesome-icon` 等少数组件打桩，
子组件会改变 DOM 结构、打断基于 class 的断言。结论：**逻辑下沉到域，模板与样式留原地**。

好处是可测：`tests/domains/<域>/` 直接调用域函数，不需要为了测一条规则去渲染整个页面。

跨域复用**不允许 import 对方的实现文件**：需要共享的内核写成「依赖注入的工厂」，
由视图把它传给两个域（例如 `createPriceAlertControls` 同时供 hotels 与 attractions 使用），
域之间保持零依赖。

---

## 3. 后端分层

| 类别 | 路径 | 职责 | 可以依赖 |
| --- | --- | --- | --- |
| `app` | `server/app.js` | 组装：中间件、错误处理、挂路由 | `shared`、各域工厂 |
| `domain` | `server/domains/<域>/**` | 路由工厂 + 域内实现 | `shared`、本域、`src/utils` |
| `shared` | `server/shared/**` | 基础设施：认证、配置、错误、限流、SSE | `shared`、`src/utils` |

硬性禁止：

1. `domain` → `server/app.js`（组装顺序只由 `app.js` 决定）
2. `domain/a/**` → `domain/b/**`（跨域直连；公共逻辑上提到 `server/shared`）
3. `shared` → `domain` / `app`
4. 后端 → `src/services`、`src/stores`、`src/views`（只允许 `src/utils` 纯函数）

当前后端域：`ai`（AI 客服转发）、`collaboration`（同行协商与账本）、`map`（高德代理）、
`shares`（行程分享）、`weather`（天气）。
`auth` 因为同时被协商与账号接口复用，归入 `server/shared/auth/`（基础设施而非业务域）。

### 入口只做启动

`server.js` 只有：加载 `.env` → `readServerConfig()` → `createApp()` → `listen()` → 打印提示。
架构测试会检查该文件不出现 `express()`、`app.use(`、`app.get(`、`app.post(`，
保证任何路由挂载都必须走 `server/app.js` 的工厂，测试可以直接 `createApp({ config })`。

---

## 4. 数据与状态边界

- 浏览器持久化键：`travel_data`（行程）、`soundprint:v1:<账号>`（声音足迹）、
  `users` / `currentUser` / `isAuthenticated`（本地演示账号）。**不要新增无前缀的键**。
- 账号隔离统一走 `src/utils/accountScope.js`（`requireAccount` / `readJson` / `writeJson`）。
- 后端持久化目录：协作数据默认 `logs/runtime/collaboration`（`COLLAB_DATA_DIR` 可覆盖），
  行程分享默认 `TRAVEL_SHARES_DIR`。两者都已在 `.gitignore` 中。

---

## 5. 在 CI 里跑什么

```bash
npm run lint        # ESLint（含 boundaries 分层规则），CI 用 --max-warnings 0：0 告警才能合入
npm run test:imports # 即 node scripts/check-imports.mjs：相对 import 可达性守卫
npm test            # 全部单元测试，含 tests/architecture.test.js 与 tests/domains/<域>/
npm run build       # 构建 + 打包预算
npm run test:e2e    # 浏览器端到端（需本机 5173 / 3001 / 8080 三个服务）
```

`tests/domains/<域>/*.test.js` 会按目录名映射到域，目录名不在 `DOMAIN_NAMES` 里就失败；
从该目录引 `src/` 要写 `'../../../src/...'`（三层回退），引测试辅助模块写 `'../../helpers/...'`。

CI 中的 lint 必须**可以失败**（不允许 `|| true`）：分层规则只有在能阻断合并时才有效。

### 已知坑：e2e 脚本顺序依赖

`tests/e2e/s6-weather.mjs` 用 `Network.setBlockedURLs` 模拟天气接口失败。CDP 的网络覆盖
是**按浏览器会话**生效的（会话在标签页之间共享），所以脚本关闭标签页并不等于解除拦截。
若不在 `finally` 里显式 `setBlockedURLs({ urls: [] })`，后续脚本的任何标签页都会继续丢失
天气请求 —— 表现为 s6 之后出现一整片与天气无关的断言失败。凡是改动网络状态的 e2e 脚本，
都必须在 `finally` 里复位（s7 的 `Fetch.disable` / 离线模拟同理）。
