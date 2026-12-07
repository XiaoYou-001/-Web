# 浏览器验收脚本（tests/e2e）

这些脚本用 Chrome DevTools Protocol 驱动真实 Chrome/Edge，验证行程工作台、同行协作和聊天室的关键交互。它们独立于 `npm test` 的单元和组件测试运行。

新增 `s18` 验证专用 AI 行程接口的页面契约：使用受控响应验证未知信息提示、估算说明、冲突反馈和错误后清空旧结果；不调用真实模型。运行 `npm run test:e2e -- --only=s18`。

## 前置条件

- Node.js 22 或更新版本（使用全局 `fetch` 与 `WebSocket`，无需安装 Puppeteer/Playwright）。
- 本机 Chrome 或 Edge。默认自动查找常见安装路径，找不到时设置 `CHROME_PATH`。
- 运行中的 Vite（`npm run dev`，默认 `http://127.0.0.1:5173`）。
- 运行中的 Node 后端（`npm run start:backend`，默认 `http://127.0.0.1:3001`）。
- 协作与聊天场景（s7、s8）还需要 Go 聊天服务与密钥：

```powershell
# 终端 1：后端，密钥仅通过进程环境变量传入
$env:COLLAB_DATA_DIR="D:\Project\-Web\logs\runtime\collab-e2e"
$env:CHAT_AUTH_SECRET="local-e2e-chat-secret-0123456789"
$env:CHAT_ADMIN_SECRET="local-e2e-admin-secret-0123456789"
$env:CHAT_INTERNAL_URL="http://127.0.0.1:8080"
node server.js

# 终端 2：Go 聊天服务（已安装 Go 时）
$env:CHAT_AUTH_SECRET="local-e2e-chat-secret-0123456789"
$env:CHAT_ADMIN_SECRET="local-e2e-admin-secret-0123456789"
$env:CHAT_HISTORY_DIR="D:\Project\-Web\logs\runtime\chat-history"
go run .   # 在 go-chat-server 目录；或运行已构建的可执行文件
```

`CHAT_AUTH_SECRET` 与 `CHAT_ADMIN_SECRET` 都至少 16 字节；两个服务必须使用相同值。未配置 `CHAT_ADMIN_SECRET` 时 s8 的移除成员即时断开用例无法通过。Go 服务默认只接受同源与本机来源；自定义前端地址时设置 `CHAT_ALLOWED_ORIGINS`（完整 `scheme://host[:port]`，逗号分隔）。Vite 需把 `/history` 代理到 Go 服务（仓库 `vite.config.js` 已配置），否则刷新/断线补收只能读到浏览器本机缓存。

本机通过系统代理访问外网时，Node 后端需同时满足两类外部请求：Open-Meteo 走代理，高德 Web 服务直连。可这样启动后端：

```powershell
$env:NODE_USE_ENV_PROXY="1"
$env:HTTPS_PROXY="http://127.0.0.1:7897"   # 改成实际代理地址
$env:HTTP_PROXY="http://127.0.0.1:7897"
$env:NO_PROXY="127.0.0.1,localhost,::1,amap.com"
$env:no_proxy=$env:NO_PROXY
node server.js
```

若 `restapi.amap.com` 被代理转发，本机会出现 TLS reset，后端返回 502，s4 报“地点查询失败”；若完全禁用代理，s6 的 Open-Meteo 请求可能超时。`NO_PROXY` 中的 `amap.com` 让高德直连，其余外网仍走代理。浏览器本身不需要该配置。

## 运行

```powershell
npm run test:e2e                  # 依次运行所有场景
npm run test:e2e -- --only=s7,s8  # 只运行协作与聊天
npm run test:e2e -- --only=s9,s10,s11,s12  # 延误与日历、备份恢复、问题定位、分享更新
npm run test:e2e -- --only=s15,s16,s17   # 城市声景、声音地图、声景分享卡（只需前端）
npm run test:e2e -- --list        # 列出场景
```

总入口会先探测前端、后端与协作配置，缺失时给出明确提示并退出（退出码 2）。每个场景内部使用独立浏览器配置目录和带时间戳的账号，互不干扰；单个场景超时 300 秒。

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `BASE_URL` | `http://127.0.0.1:5173` | Vite 地址 |
| `API_BASE_URL` | `http://127.0.0.1:3001` | 后端地址，仅用于前置探测 |
| `CHROME_PATH` | 自动查找 | Chrome/Edge 可执行文件 |
| `E2E_HEADED` | 空（无头） | 设为 `1` 显示浏览器窗口 |
| `E2E_PORT_OFFSET` | `0` | 调试端口偏移，避免与本机其他调试实例冲突 |
| `E2E_OUT` | `<仓库>/logs/e2e-out` | 截图与测试夹具输出目录 |

## 说明与限制

- 输出中的 `N/N passed` 是断言汇总；任一断言失败或脚本异常都会返回非零退出码。
- s1–s6 只依赖前端与后端；s6 会请求真实天气接口（后端 `/api/weather`，失败时脚本验证降级提示）；s4 会请求真实高德地点检索，需有效 Key、配额与上文代理配置。
- s3 在地图 READY 后会忽略高德底图瓦片产生的空 `Uncaught (in promise)`（无错误描述与堆栈），其他业务异常仍计为失败。
- s7 还会在两套独立浏览器会话中登记共享支出，覆盖付款确认响应丢失后重开、断网登记与联网重试。s13 使用手机视口和固定时钟检查今日行程、出发时间与待补记。s14 使用 `dist/` 自建临时静态站点，先执行 `npm run build`。
- s10 在两个隔离的浏览器中测试备份下载、恢复、同名旅行保护和继续编辑。s11 在手机布局中测试问题跳转与焦点。s12 用发布者和匿名收件人测试更新预览、同一链接刷新和撤销，后端需要设置 `TRAVEL_SHARES_DIR` 为独立测试目录。
- s9 使用已填写停留与交通分钟的行程，验证编辑器和出行模式的延误预览、预约冲突、确认与撤销、刷新草稿和保存，并实际下载预约日历核对时区和提醒。单独运行此场景只需要前端和浏览器。
- s15 验证城市声景：六个声学参数的滑块调整、切换城市预设、保存/重听/删除声音足迹、按账号隔离以及损坏数据保护。声景由 Web Audio 实时合成，不依赖任何音频文件，因此只检查合成链路是否接通与页面行为，不做听感判断；无头模式下的音频输出本身不参与断言。
- s16 验证声音地图：按选择顺序生成路线站点、首站与后续站的落差说明、路线摘要、停留时间调整、整条路线自动推进（真实等待 6 秒站距，验证到站后切到下一站）、暂停期间不推进、继续后接着走、结束回到初始态、单独试听某站、调序与移除站点、把路线存为声音足迹、390px 无横向溢出。同样不做听感判断。
- s17 验证声景分享卡：没有路线时入口不可用、生成后画布真的有内容（按像素抽样确认不是空白）、摘要说明站数与落差、下载的 PNG 确实写到磁盘且文件名含城市、整个过程不写入任何存储、剪贴板不可用时的降级提示、改动路线后自动重画、可以收起、清空路线时预览隐藏而重新选城后自动回来并随站点数变高、390px 无横向溢出。分享卡完全由 Canvas 矢量绘制，不含外部图片或字体，因此这里验证的是「生成链路真的出图」而不是听感或美术效果。导出目录放在系统临时目录，避免被 Vite 的文件监听器扫到临时文件而中断 dev server。
- s7/s8 使用两个独立浏览器配置目录模拟两位真实账号，覆盖加入、权限、移除、每日行程推送与写回、同一天不同活动自动合并、同一活动标题冲突的人工选择、真实消息收发、清空本机缓存后从 Go 服务端恢复历史、对页面派发 `offline`/`online` 事件后的断线补收、撤销后重连拒绝。离线事件只模拟浏览器网络状态变化，不等同于真实弱网或物理断网。
- 截图与临时夹具在 `logs/e2e-out/`（已被 `.gitignore` 忽略），不进入版本库。
- 这些脚本是本机验收工具，不是覆盖所有设备/浏览器的兼容性测试；两台物理设备与公网部署仍未验收。
