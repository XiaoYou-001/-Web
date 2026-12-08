# 第零经线（Meridion Zero）· UI/UX 全面审查报告

审查日期：2026-12-08　｜　方法：`ui-ux-pro-max` 规则库（10 大类 130 条 UX 准则 + 设计系统检索）+ 全量源码静态审查
审查范围：`src/` 全部 55 个 `.vue`、2 个全局样式表、`index.html`、`src/router/`
技术栈识别：Vue 3.5 SFC（Composition + Options 混用）、Pinia、Vue Router、Element Plus、reka-ui、FontAwesome、Lucide、Splide、ECharts、motion-v；无 TypeScript、无独立 UI 组件库封装层。
视觉方向（现状）：宣纸 `#f8f7f2` + 墨绿 `#245b49` + 金 `#b19363`，宋体标题 / 无衬线正文，1px 描边代替投影。

> 说明：审查本身不改源码；**第 1 批 P0 已于同日修复完成**，落地记录见文末第 5 节。每条发现都带文件与行号，便于逐项派单。

---

## 0. 总评

| 维度 | 评分 | 一句话结论 |
|---|---|---|
| 信息架构与导航 | 7 / 10 | 主导航 9 个入口偏多且语义重叠，移动端 5×2 宫格可接受；路由守卫与标题映射完整 |
| 视觉一致性 | 4 / 10 | 三层"覆写层"叠在三代实现之上，364 个硬编码色值、多套圆角/阴影/按钮体系共存 |
| 可访问性（WCAG 2.2 AA） | 4 / 10 | 焦点管理基础设施不错，但对比度、触控尺寸、自动关闭弹窗、阅读顺序等存在多处不达标 |
| 交互反馈 | 6 / 10 | 全局 toast + 确认框 + 草稿保护是亮点；但错误呈现分散、部分成功无反馈 |
| 响应式 | 5 / 10 | 大页面有断点，但 3 个大视图**没有任何 `@media`**；列表视图在手机上强制横向滚动 |
| 加载/空/错误状态 | 5 / 10 | 有统一空态类，但三处同时存在、文案口径不一，骨架屏缺失 |
| 动效 | 6 / 10 | 全局 reduced-motion 已处理；个别位移动效与 toast 出现方式未收敛 |
| 代码可维护性（界面层） | 3 / 10 | 单文件最长达 3105 行，样式覆盖链深达 4 层，改一处颜色要追 3 个文件 |

**总体印象**：产品语义与边界（"演示数据""不产生真实预订""费用待确认"）表达得非常克制专业，这是本项目最突出的优点。主要问题不在"好不好看"，而在**设计系统只完成了命名，没有完成收口**——token 定义了却大量被绕过，历史样式用"覆写层"层层叠加而非替换，导致视觉与交互在不同页面之间反复漂移。

---

## 1. 对应规则库的检查矩阵

| 优先级 | 类别 | 规则域 | 关键检查项 | 本项目结论 |
|---|---|---|---|---|
| 1 | 无障碍 | `ux` | 对比度 4.5:1、Alt、键盘、aria-label | ⚠️ 部分不达标（见 A 组） |
| 2 | 触控与交互 | `ux` | ≥44×44、间距 8px+、加载反馈 | ❌ 多处图标按钮 30–36px |
| 3 | 性能 | `ux` | WebP、懒加载、CLS<0.1 | ⚠️ 图片有占位色但普遍缺宽高 |
| 4 | 风格选择 | `style`/`product` | 风格一致、SVG 图标、不用 emoji | ❌ emoji 图标 21 处 |
| 5 | 布局与响应式 | `ux` | 移动优先、无横向滚动 | ⚠️ 列表视图 560px 横向滚动 |
| 6 | 排版与色彩 | `typography`/`color` | 正文 16px、语义 token | ❌ 435 条 ≤13px 字号；364 个 hex |
| 7 | 动效 | `ux`/`gsap` | 意图性、时长分层、reduced-motion | ✅ 全局已处理；细节 ⚠️ |
| 8 | 表单与反馈 | `ux` | 可见标签、就近错误、渐进披露 | ⚠️ 见 B 组 |
| 9 | 导航模式 | `ux` | 可预测返回、≤5 底栏、深链 | ⚠️ 9 入口；Esc 行为不一致 |
| 10 | 图表与数据 | `chart` | 图例、tooltip、不单靠颜色 | ⚠️ 进度条均有文字兜底 ✅ |

---

## 2. 发现清单

严重度：**P0 = 阻断/合规**，**P1 = 明显影响体验或一致性**，**P2 = 打磨项**。

### A. 无障碍（规则域 `ux` · Accessibility / Focus / Color）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| A1 | P0 | **弹窗可被点击遮罩误关，导致未保存内容丢失**。`ProfileView` 的隐私说明弹窗、`ItineraryShareView` 等用 `@click="showX = false"` 直接关闭 | [ProfileView.vue:597](src/views/ProfileView.vue#L597)〔`@click="showPrivacyModal = false"` 在 overlay 上〕；对照 [AttractionsView.vue:428](src/views/AttractionsView.vue#L428) 正确写法 `@click.self` |
| A2 | P1 | **页首标题区块的命名/结构各页不一致**：多数页面首块用 `<header class="…-heading">` 直接包 `<h1>`（可接受），但 `AttractionsView` 在 heading 之上又放了 `TravelContextBanner` + 存储错误 `<p role="alert">`，键盘焦点会先落到告警区再落到标题；`FoodView` 同样把告警置于标题前。建议把告警放进 `main` 顶部固定区域并保证 `scroll-padding-top` | [AttractionsView.vue:22-30](src/views/AttractionsView.vue#L22-L30)、[FoodView.vue:3-6](src/views/FoodView.vue#L3-L6) |
| A3 | P0 | **次要文字对比度不足**。`--text-muted #7d8b85` 于 `--paper #f8f7f2` 上仅约 **3.2:1**，被使用 **106 次**（空态说明、日期、辅助文案）；`#53655e` 于 `#fffef9` 约 6.0:1 合格 | [style.css:32](src/style.css#L32)；全站 `var(--text-muted)` 命中 254 行 |
| A4 | P1 | **12px 以下文字**用于正文级信息 | [HomeView.vue:129](src/views/HomeView.vue#L129) `eyebrow` 12px、[AttractionsView.vue:1398](src/views/AttractionsView.vue#L1398) `location` 14px→卡片内 12px `tag`；移动端导航标签 10.5px [AppHeader.vue:300](src/components/AppHeader.vue#L300) |
| A5 | P1 | **图标按钮无可见文字且尺寸 <44px**：`RoutesView` 的 6 个卡片操作、`ChatView` 的 `icon-btn-circle`、`AttractionsView` 的 `card-fav` 34×34 | [RoutesView.vue:115-130](src/views/RoutesView.vue#L115-L130)（仅 `title`）；[AttractionsView.vue:1429](src/views/AttractionsView.vue#L1429) `width:34px;height:34px` |
| A6 | P1 | **阅读顺序：`<h1>` 缺失或重复**。`PlanCompareView` 无 h1，首屏即 `h2`；`ItineraryShareView` 同时存在两个 `h1`（未找到态 + 正常态分支，虽互斥但读屏结构不稳）；`HomeView` 无 h1，h1 由画廊切片动态生成 | [PlanCompareView.vue:12](src/views/PlanCompareView.vue#L12)；[ItineraryShareView.vue:9,16](src/views/ItineraryShareView.vue#L9) |
| A7 | P2 | **禁用态两套规则打架**：全局 `button:disabled{opacity:.62;filter:saturate(.55)}`，`.paper-btn:disabled{opacity:.55}`，`.ui-control:disabled{opacity:.55}` | [style.css:172](src/style.css#L172)、[style.css:303](src/style.css#L303)、[style.css:312](src/style.css#L312) |
| A8 | P2 | **`X` 字符被当作图标**（应为 SVG 图标） | 多处：`<button … >×</button>` 见 [FeedbackHost.vue:8](src/components/FeedbackHost.vue#L8)、[PlanDialog.vue:30](src/components/home/PlanDialog.vue#L30)、[JournalView.vue:111](src/views/JournalView.vue#L111) |
| A9 | P2 | **真·emoji 当图标/装饰**：`📁💡❤️⚙️📜👋👨‍💼🤖🎉` | [ChatView.vue:32,61,120,134,198,300](src/views/ChatView.vue#L32)；[CustomerServiceView.vue:55,56,209,996](src/views/CustomerServiceView.vue#L55) |
| A10 | P1 | **`aria-live` 在聊天核心区缺失**：`ChatView` 消息区、`CustomerServiceView` 消息区均无 `role="log"`/`aria-live`，新消息不播报 | [ChatView.vue:203](src/views/ChatView.vue#L203) `.messages-container`；[CustomerServiceView.vue:230](src/views/CustomerServiceView.vue#L230) |
| A11 | P2 | **`AccountMenu` 用 `outline:none` 清掉 radix/reka 默认高亮焦点**，改用底色（尚可），但未补 `:focus-visible` 环 | [AccountMenu.vue:33](src/components/AccountMenu.vue#L33) |
| A12 | P2 | 输入框普遍 `outline:none`（26 处），依赖 border/box-shadow 变化；其中 [HotelsView.vue:2462](src/views/HotelsView.vue#L2462) 等后续覆写又补了环，存在"关→开"反复 | 全局 grep `outline: none` 命中 28 行 |

### B. 触控与交互（规则域 `ux` · Touch / Interaction）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| B1 | P0 | **手机端"列表视图"强制横向滚动**：`.list-header,.list-item{min-width:560px}`，370px 宽屏需左右拖 | [RoutesView.vue:2290-2301](src/views/RoutesView.vue#L2288-L2301) |
| B2 | P1 | **卡片整块可点，内部又有按钮**：`attraction-card @click` + 内部 `@click.stop` 按钮 → 触屏易误触；`route-card` 同构 | [AttractionsView.vue:262](src/views/AttractionsView.vue#L262)、[RoutesView.vue:65-70](src/views/RoutesView.vue#L65-L70) |
| B3 | P1 | **`role="button"` 手写键盘事件遗漏 `keyup` 或 `space`**：`empty-card` 有 enter/space，`upcoming-card` 有；`room-card` 用 `@keyup.space.prevent`（正确），但 `list-item` 的收藏图标用 `role=button`+`tabindex` 挂在 `<font-awesome-icon>` 上——语义元素错位 | [RoutesView.vue:165-169](src/views/RoutesView.vue#L165-L169) |
| B4 | P1 | **Esc 行为不一致**：模态框 A 组用 `@keydown.esc`，`RoutesView` 用 window 级监听，`FeedbackHost` 用 dialog 原生 `@cancel`，`TravelWorkbench` 表单无 Esc；用户在不同弹窗里按 Esc 得到不同结果 | 对比 [ProfileView.vue:355](src/views/ProfileView.vue#L355)、[RoutesView.vue:907-921](src/views/RoutesView.vue#L907-L921)、[FeedbackHost.vue:10](src/components/FeedbackHost.vue#L10) |
| B5 | P1 | **点击态缺失**：`.paper-btn` / `.ui-control` 只有 `:hover`，无 `:active` 反馈；全站 `:active` 命中极少 | [style.css:269-312](src/style.css#L269-L312) |
| B6 | P2 | **加载反馈时长没有分层**：全局 `notify` 非错误一律 5000ms，而 `feedback` 组件本身无 `aria-busy` 关联；`PublicShareView` 的 `role="status"` 与 toast 并存 | [feedbackService.js:24](src/services/feedbackService.js#L24)、[PublicShareView.vue:3](src/views/PublicShareView.vue#L3) |
| B7 | P2 | **hover 位移在移动端无意义**：`.attraction-card:hover{transform:translateY(-5px)}` 等在触屏上触发粘滞 | [AttractionsView.vue:1402-1412](src/views/AttractionsView.vue#L1402) |

### C. 视觉一致性 / 设计系统（规则域 `style` · Typography/Color）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| C1 | **P0** | **"宣纸覆写层"是补丁而非替换**。文件内注释自述"只做颜色/字体/层级收敛"，于是同一文件里先后出现蓝紫→墨绿、白卡→宣纸卡两套值，靠"文件末尾规则胜出"生效。后果：**任何新增组件都会默认继承旧值** | [style.css:315-535](src/style.css#L315-L535)；视图内同样： [AttractionsView.vue:2872-2960](src/views/AttractionsView.vue#L2872)、[RoutesView.vue:2860-3294](src/views/RoutesView.vue#L2860)、[RouteDetailView.vue:1625-1650](src/views/RouteDetailView.vue#L1625) |
| C2 | **P0** | **364 个硬编码 hex**，最高频 12 个实际就是 token 值（`#fffef9`×177、`#f1efe6`×141、`#245b49`×94…）——它们绕过 token，主题迁移必然漏改 | 全量正则统计见附录 |
| C3 | P0 | **遗留主色/渐变仍在生效**：`#ff4757`（价格）、`#36d1dc→#5b86e5`（"免费"徽章）、`#ff512f→#dd2476`（"热门"徽章）、`#17a2b8`、`#f093fb`、`rgba(67,97,238,…)`、`rgba(102,126,234,…)` | [AttractionsView.vue:1427-1460](src/views/AttractionsView.vue#L1427-L1460)、[AttractionsView.vue:1650-1660](src/views/AttractionsView.vue#L1650)、[HotelsView.vue:2162](src/views/HotelsView.vue#L2162) |
| C4 | P1 | **`FeedbackHost` 完全独立于设计体系**：白底、`#c5cfe1` 边、`#3550ce` 蓝、`#263650` 文字、蓝色 focus ring `#5b8af9`，是唯一没被"宣纸化"的全局组件 | [FeedbackHost.vue:47-63](src/components/FeedbackHost.vue#L47-L63) |
| C5 | P1 | **登录页与注册页是两套卡片**：登录=宣纸+金色上边；注册=`rgba(255,255,255,.96)`+模糊+`0 20px 60px` 黑影 | [LoginView.vue:376-389](src/views/LoginView.vue#L376-L389) vs [RegisterView.vue:163-172](src/views/RegisterView.vue#L163-L172) |
| C6 | P1 | **按钮体系 6 套并存**：`.btn.btn-primary`、`.paper-btn`、`.ui-control`、`.btn.btn-ghost`、`.smart-itinerary-btn`、`.plan`、`el-button`（Tickets 页整页 Element Plus） | 证据：`style.css:43` `.btn`、`style.css:269` `.paper-btn`、`style.css:309` `.ui-control`、`RoutesView.vue` `.smart-itinerary-btn` |
| C7 | P1 | **圆角 5 档**：`6/8/10/12/14/16/18/20/22/24/28/30/999` 混用（`--radius-sm/--radius/--radius-lg` 之外还散落 `border-radius:12px` 等） | 例：[AttractionsView.vue:1331](src/views/AttractionsView.vue#L1331) `12px`、`:1425` `20px`、`:1660` `999px` |
| C8 | P1 | **`--shadow-card:none` 形同虚设**：仍有 5 处直接引用它做 hover，另有大量 `box-shadow: 0 4px 12px rgba(0,0,0,.1)` 直写 | [style.css:44-45](src/style.css#L44)、`shadow-card` 被引用 18 次 |
| C9 | P2 | **`--ai-soft`、`--local-accent` 定义后 0 引用**；`--accent` 只 6 处 | 附录 token 用量表 |
| C10 | P2 | **三套图标库并存**：FontAwesome（主流）、Lucide（`~icons/lucide`，仅在 AppHeader/Home/TravelTools）、`@element-plus/icons-vue`（Tickets）、`★☆` 文本星（Profile 评价） | [ProfileView.vue:517,552](src/views/ProfileView.vue#L517) |
| C11 | P2 | **`TravelContextBanner` 单点蓝色**（`#ccddeb`/`#f1f7fc`/`#235da0`），是全站唯一残留蓝色卡片 | [TravelContextBanner.vue:15](src/components/TravelContextBanner.vue#L15) |

### D. 布局与响应式（规则域 `ux` · Responsive）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| D1 | P0 | **三个主视图没有任何 `@media`**：`ProfileView`（2579 行）、`HotelsView` 有 4 处但都在预订弹窗内、`CustomerServiceView`（1671 行）仅 2 处 | `grep @media` 统计：ProfileView 3、CustomerService 2、Tickets 2、Journal 1、PlanCompare 1 |
| D2 | P1 | **断点不统一**：`480/640/680/700/768/820` 六种，无统一 scale | 全量统计 |
| D3 | P1 | **主导航 9 项**，超出"底栏 ≤5 / 主导航 ≤7"的可扫描上限；且"发现/美食/我的旅行/手账/声景/信笺/聊天室/我的/旅行助手"语义层级混杂（工具与内容同级） | [AppHeader.vue:73-83](src/components/AppHeader.vue#L73-L83) |
| D4 | P1 | **首页顶栏与全局头是两套实现**：`HomeView` 自建 `.topbar`（含"退出"），`AppHeader` 另有一套 `nav`；首页路由 `meta.header` 未设 → 两套并存但视觉不同（圆角 30px 药丸 vs 描边方块） | [HomeView.vue:3-21](src/views/HomeView.vue#L3-L21) vs [AppHeader.vue:232-271](src/components/AppHeader.vue#L232-L271) |
| D5 | P2 | **容器宽度三档**：`1200px`（多数）、`1280px`（header）、`91%`（首页） | [AppHeader.vue:108](src/components/AppHeader.vue#L108)、[HomeView.vue:104](src/views/HomeView.vue#L104) |
| D6 | P2 | **`scrollBehavior` 对同路径返回 `false`**，筛选条件变化时不滚动（这是刻意的），但"从详情返回列表"依赖 `savedPosition`，而列表页筛选写进了 URL，可能位置错位 | [navigation.js:7-12](src/router/navigation.js#L7-L12) |

### E. 表单与反馈（规则域 `ux` · Forms / Feedback）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| E1 | P1 | **错误摘要缺失**：`LoginView`/`RegisterView` 校验失败只把焦点移到首个错误字段，无顶部可聚焦错误摘要（WCAG 建议 + 规则库 `Focusable Error Summary`） | [LoginView.vue:158-165](src/views/LoginView.vue#L158-L165)、[RegisterView.vue:95-101](src/views/RegisterView.vue#L95-L101) |
| E2 | P1 | **表单标签与输入框结构不规范**：`RoutesView` 创建弹窗中"人数/预算"用 `<label>` 包裹但无 `for`，且与"目的地"标签同处一行；`TravelWorkbench` 大量 `label` 嵌套 `select/input` 可接受，但"旅行状态"选择器无可见说明其影响 | [RoutesView.vue:355-370](src/views/RoutesView.vue#L355-L370)、[TravelWorkbench.vue:4](src/components/TravelWorkbench.vue#L4) |
| E3 | P1 | **成功反馈不一致**：`FoodView` 收藏仅翻转按钮文字、无 toast（`service` 有错误捕获但成功静默）；`JournalView` 保存有 `draftNotice`；`RoutesView` 保存走 `formDraftStatus`；三页三种"我保存成功了"的说法 | [FoodView.vue:218-231](src/views/FoodView.vue#L218-L231)、[JournalView.vue:30](src/views/JournalView.vue#L30)、[RoutesView.vue:328](src/views/RoutesView.vue#L328) |
| E4 | P1 | **错误三套呈现**：`.field-error`（FeedbackHost 定义）、`.form-error`、`.error-line`（FoodView 自定义）、`.error-message`（Profile） | [FeedbackHost.vue:65-67](src/components/FeedbackHost.vue#L65-L67)、[FoodView.vue:327](src/views/FoodView.vue#L327) |
| E5 | P2 | **必填/可选标识不统一**：`JournalView` 用 `required`，`FoodView` 用"可留空"文案，`RoutesView` 用占位符 | 全站 grep |
| E6 | P2 | **破坏性操作只靠颜色**：`删除` 按钮 `.danger{color:var(--danger)}` 且无图标时难以辨认（`RoutesView` 有 trash 图标 ✅，`FoodView` 的 `.danger` 纯文字 ❌） | [FoodView.vue:341](src/views/FoodView.vue#L341) |

### F. 空状态 / 加载 / 错误状态（规则域 `ux` · Feedback）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| F1 | P1 | **同一页出现多个"空/提示"块**：`FoodView` 同时有 `food-ideas`、`favorites-section`（虚线框）、`planned-section`（虚线框）三块空提示，口径不同（"还没有收藏""选择一次旅行"） | [FoodView.vue:57-131](src/views/FoodView.vue#L57-L131)、覆写 [FoodView.vue:362-379](src/views/FoodView.vue#L362) |
| F2 | P1 | **无骨架屏**：列表首屏（`AttractionsView`、`HotelsView`）直接出现，图片加载依赖 `AppImage` 占位底色，无尺寸预留 → CLS 风险 | `app-image` 多处未传 `width/height`（例 [AttractionsView.vue:355](src/views/AttractionsView.vue#L355)） |
| F3 | P2 | **`PublicShareView` 是"表格化裸奔"**：无页头、无排版 class、按钮直接 `padding:10px 16px`，且它的错误分支与空态分支在同一个 `<section>` 里堆叠 | [PublicShareView.vue:1-11,59-64](src/views/PublicShareView.vue#L1) |
| F4 | P2 | **`NotFoundView` 用满屏 100dvh 居中**，与站内其它页（粘性头+内容）断档，且无 `<AppHeader>` | [NotFoundView.vue:17](src/views/NotFoundView.vue#L17) |

### G. 动效（规则域 `ux`/`gsap`）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| G1 | ✅ | 全局 `prefers-reduced-motion` 已覆盖动画/过渡/滚动 | [style.css:256-266](src/style.css#L256-L266) |
| G2 | P2 | **时长不统一**：`0.18s / 0.2s / 0.25s / 0.28s / 0.3s / 0.5s / 0.6s` 混用，无 motion token | 统计见附录 |
| G3 | P2 | **页面切换 `fade-slide` + 组件级 `viewFade` + 卡片 hover 位移** 三层叠加，`mode="out-in"` 在慢设备上会闪白 | [App.vue:7-9](src/App.vue#L7-L9)、[AttractionsView.vue:1358](src/views/AttractionsView.vue#L1358) |
| G4 | P2 | **轮播 `speed:450` + `reducedMotion:{speed:0}`** 配置正确 ✅，但缩略条（`.strip`）点击无过渡 | [DestinationGallery.vue:19](src/components/home/DestinationGallery.vue#L19) |

### H. 导航与信息架构（规则域 `ux` · Navigation）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| H1 | P1 | **登录页无"返回"链路**：登录页隐藏了 `AppHeader`，只有卡片底部"返回首页"链接；微信登录 tab 切换直接触发网络请求，无 loading 骨架 | [LoginView.vue:106-108](src/views/LoginView.vue#L106-L108) |
| H2 | P1 | **`redirect` 回跳已做** ✅（`loginDestination` 防外链），但注册→登录只透传 redirect，登录成功后 `history` 里仍有 `/login`——浏览器后退会回到登录页 | [navigation.js:15-20](src/router/navigation.js#L15-L20) |
| H3 | P2 | **活跃态判定不全**：`isActive` 只处理 `routes ↔ route-detail`，未处理 `soundscape ↔ sound-route` | [AppHeader.vue:85](src/components/AppHeader.vue#L85) |
| H4 | P1 | **补充"救援"入口不足**：404 页在无登录态时仍给人"我的旅行"链接，点击被守卫弹到登录页，语义断裂 | [NotFoundView.vue:8](src/views/NotFoundView.vue#L8) |
| H5 | P2 | **栈深度导航过重**：`RouteDetailView` 底部 6 个动作（返回/复制/分享卡片/打印/分享/保存）不分主次，保存按钮不在视觉最右（"保存修改"确在最右 ✅ 但同为 btn-primary） | [RouteDetailView.vue:366-373](src/views/RouteDetailView.vue#L366-L373) |

### I. 图表与数据（规则域 `chart`）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| I1 | ✅ | 预算条形图均有 `bd-amount` 文字兜底，不单靠颜色 | [RouteDetailView.vue:305-315](src/views/RouteDetailView.vue#L305) |
| I2 | P2 | **行程顺序图用自绘 SVG + 渐变 + `#dde3f5` 网格**（残留蓝紫），且 `role="img"` 的 `aria-label` 是"行程行程顺序"重复词 | [RouteDetailView.vue:269-296](src/views/RouteDetailView.vue#L269-L296) |
| I3 | P2 | **地图 `PlaceLookup`/`JournalView` 足迹地图在失败时只给一行错误**，无重试按钮（Attractions 有重试 ✅） | [JournalView.vue:94](src/views/JournalView.vue#L94) |

### J. 性能与代码健康（界面层）

| # | 严重度 | 发现 | 证据 |
|---|---|---|---|
| J1 | P1 | **单文件 3105 / 3294 / 2879 / 2579 行**，模板+逻辑+样式混排且模板多数**无缩进**（`RoutesView` 整块顶格），可读性差 | `RoutesView.vue` 1–1400 行全部顶格 |
| J2 | P1 | **样式覆盖链**：`style.css` 覆写层 → 视图内历史块 → 视图内"宣纸覆写层"→ 视图内 `@media` → 视图尾追加规则，最多 5 层；改一个色要追 3 个文件 | 例：`AttractionsView` 的 `.btn-recommend` 在 L1380、L2879、L3088 三处定义 |
| J3 | P2 | **异步组件与图标导入分散**：`defineAsyncComponent` 在 8 个文件零散使用；`~icons` 与 `@fortawesome` 混用 | `AppHeader.vue`、`HomeView.vue`、`TravelTools.vue` 等 |
| J4 | ✅ | `scripts/check-bundle.mjs`、`tests/e2e` 已有溢出检测（`scrollWidth`），是很好的回归护栏 | [tests/e2e/route-optimization.mjs:39](tests/e2e/route-optimization.mjs#L39) |

---

## 3. 建议的修复路线（按投入产出排序）

### 第 1 批 · 一周内可完成（高 ROI，风险低）
1. **路由级 P0 修复**
   - A1：把 `ProfileView` / `ItineraryShareView` 等 overlay 上的 `@click` 改为 `@click.self`。
   - B1：`RoutesView` 列表视图在 `≤680px` 改为**卡片式行布局**（日期/天数/进度纵向堆叠），去掉 `min-width:560px`。
   - A3：`--text-muted` 提深到 `#6b7772`（`#f8f7f2` 上约 4.6:1），并全量替换 `#7d8b85`。
2. **统一反馈组件**
   - C4：`FeedbackHost` 改为消费 token（`--paper-card`/`--danger`/`--primary`），`feedback-dialog::backdrop` 用 `rgba(25,56,44,.52)`。
   - E1：两个账号页加 `<div role="alert" tabindex="-1">` 错误摘要，字段错误保留。
3. **触控尺寸**：全站图标按钮（`.card-fav`、`.icon-btn-circle`、`RoutesView` 卡片操作、`.close-btn`）统一 `min-width/height:44px`，并用 `.sr-only` 补文字（A5）。

### 第 2 批 · 一个月（系统性）
4. **设计系统收口（关键）**
   - 用脚本把 12 个高频 hex 替换为 token 变量（`#fffef9→var(--paper-card)`、`#f1efe6→var(--paper-sunken)`、`#245b49→var(--primary)`、`#1d322d→var(--text-main)`、`#53655e→var(--text-secondary)`、`#a32d2d→var(--danger)`、`#e2ded0→var(--border)`、`#19382c→var(--primary-3)`、`#f8f7f2→var(--paper)`、`#b19363→var(--gold)`、`#cfc8b6→var(--border-strong)`、`#a8651a→var(--warning)`）。
   - 删除各视图内**未被执行到的历史样式**（可用 `@layer` 或先跑一次覆盖率统计），去掉"覆写层"注释块。
   - 补齐 token：`--radius-xs:4px`、`--radius-pill:999px`、`--motion-fast:.18s`、`--motion-base:.24s`、`--shadow-none`。
5. **按钮/圆角/阴影/断点四张清单**：`btn`（solid/outline/ghost/danger）、radius(4/8/12/pill)、shadow(none/仅弹窗)、breakpoint(640/768/1024)。把 C6/C7/C8/D2 收敛到这四张表。
6. **三个无响应式视图补布局**（D1）：`ProfileView`（左右两栏→单栏）、`CustomerServiceView`（侧栏抽屉化）、`TicketsView`（Element Plus 表单栅格换 `label-position="top"`）。
7. **表单组件化**：`FormField.vue`（label+error+hint+aria 三件套），`EmptyState.vue`（承接 `.paper-empty`），`LoadingBlock.vue`（骨架+`aria-busy`）。

### 第 3 批 · 建议重构
8. **导航重排**（D3）：主导航收敛到 5 个一级（发现 / 我的旅行 / 手账 / 旅行助手 / 我的），把"美食/声景/信笺/聊天室"收进"更多"菜单或首页工具区；活跃态补 `soundscape ↔ sound-route`（H3）。
9. **`AppHeader` 与 `HomeView` 顶栏合并**，首页路由设 `meta.header=true` 或统一为"透明头 + 滚动态"。
10. **拆分巨型视图**：`RoutesView` 的创建弹窗、模板预览、AI 生成三块拆独立组件；`AttractionsView` 的详情弹窗（约 250 行）拆 `AttractionDetailDialog.vue`。
11. **emoji → 图标**（A9）：`ChatView`/`CustomerServiceView` 的装饰 emoji 换 Lucide；保留表情反应区（那是用户内容）。
12. **聊天可访问性**（A10）：消息容器加 `role="log" aria-live="polite" aria-relevant="additions"`。

---

## 4. 立即可复用的规则库条目（供后续对齐）

| 规则 | 出处 | 本项目对应 |
|---|---|---|
| Focus Not Obscured (Minimum) | `ux` Accessibility | 粘性头 62px 遮挡锚点 → 建议 `scroll-padding-top: 72px` |
| Touch Target Size（Web 24 CSS px + 例外，App 44pt/48dp） | `ux` Touch | A5 |
| Contextual Live Badge Updates | `ux` Accessibility | A10：不要给裸数字加 `aria-live`，要整句 |
| Focusable Error Summary | `ux` Forms | E1 |
| Empty States：message + action | `ux` Feedback | F1 |
| Content Jumping：`aspect-ratio` 预留 | `ux` Layout | F2 |
| No emoji as icons | checklist | A9 |
| Heading Hierarchy h1→h2 | `ux` Accessibility | A6 |
| Deep Linking：URL 反映状态 | `ux` Navigation | ✅ `useHotelSearch`/`useAttractionFilters` 已做 |

---

## 附录 A · 硬编码色值 Top 30

```
177 #fffef9   141 #f1efe6    95 #53655e    94 #245b49    93 #1d322d
 76 #204b3e    64 #a32d2d    54 #7d8b85    47 #e2ded0    42 #19382c
 30 #f8f7f2    24 #b19363    17 #cfc8b6    17 #a8651a    14 #fbf1ee
 12 #f8fafc    10 #e6c7c0     9 #397660     9 #e8d7ad     8 #ff4757
  8 #2f7a4f     7 #8a6a34     7 #555        6 #b42332     6 #17a2b8
  6 #cbd5e1     6 #fbfcfe     6 #bbb        5 #ffc107     5 #eef2f7
  5 #e2e8f0     5 #ccddeb     5 #f093fb     5 #65708c     5 #b42318
  5 #2e9b5a     5 #f6f7fb     5 #1f6f43     4 #ffd166     4 #fee2e2
合计 364 个不同色值，其中前 13 个应全部 token 化。
```

## 附录 B · 各视图 UI 体量与护栏

| 文件 | 行数 | `@media` | h1 | 样式块行数 |
|---|---:|---:|---:|---:|
| RoutesView | 3294 | 6 | 1 | 1847 |
| AttractionsView | 3105 | 4 | 1 | 2298 |
| HotelsView | 2879 | 4 | 1 | 2121 |
| ProfileView | 2579 | 3 | 1 | 1343 |
| CustomerServiceView | 1671 | 2 | 1 | 506 |
| RouteDetailView | 1656 | 3 | 1 | 586 |
| TicketsView | 1540 | 2 | 1 | 3（依赖 Element Plus） |
| ChatView | 1131 | 2 | 1 | 743 |
| JournalView | 511 | 1 | 1 | 67 |
| PlanCompareView | 364 | 1 | **0** | 52 |
| TimeMailView | 546 | — | — | — |
| SoundRouteView | 525 | — | — | — |
| FoodView | 379 | 1 | 1 | 85 |
| HomeView | 186 | 1 | **0**（动态 h1） | 86 |
| RegisterView | 241 | 0 | 1 | 125 |
| LoginView | 537 | 0 | 1 | 209 |

## 附录 C · Token 使用统计

| token | 引用次数 | 备注 |
|---|---:|---|
| `--primary` | 261 | ✅ |
| `--border` | 159 | ✅ |
| `--text-muted` | 106 | ⚠️ 对比度不足（A3） |
| `--paper-sunken` | 89 | ✅ |
| `--text-main` | 84 | ✅ |
| `--text-secondary` | 98 | ✅ |
| `--paper-card` | 77 | ✅ |
| `--primary-2` | 53 | 与 `--primary` 区分度低，建议合并 |
| `--border-strong` | 52 | ✅ |
| `--radius-sm` | 50 | ✅ |
| `--radius` | 43 | ✅ |
| `--text-on-primary` | 41 | ✅ |
| `--gold` | 30 | ✅ |
| `--gradient-primary` | 26 | 实际总是被塌陷为单色，可删 |
| `--ai-soft` / `--local-accent` | **0** | 死 token（C9） |
| `--accent` | 6 | 仅用于 focus ring |

---

## 5. 第 1 批（P0）落地记录 —— 2026-12-08

全部改动已合入工作区，`eslint` 通过、`node --test` 569/569 通过、`vite build` 通过；真实浏览器（CDP + Edge）在 375 / 414 / 768 / 1440 四个宽度复验 16/16 通过。

| 对应发现 | 修复内容 | 影响文件 |
|---|---|---|
| A1 | 11 个弹窗遮罩 `@click` → `@click.self`，点内容区不再误关（含未填写的昵称、手机号、密码、评价表单） | `ProfileView`×7、`HotelsView`×3、`JournalView`×1 |
| B1 | 列表视图在 `≤768px` 改为卡片式行布局：表头视觉隐藏（保留读屏可读），行内重排为「标题 / 日期·天数 / 进度 / 操作」，删除 `min-width:560px`，六个操作在 375px 内单行排布 | `RoutesView.vue` |
| A3 | `--text-muted` `#7d8b85`（3.3:1）→ `#61706a`，在三种纸面上均 ≥4.5:1；`--warning` `#a8651a`（4.3:1）→ `#8f5512`（5.6:1）；视图内 53 处硬编码 `#7d8b85` 全部改引用 token | `style.css` + 10 个视图 |
| C4 | `FeedbackHost` 改为消费 token：纸面底 / 墨绿主色 / `--danger` / `--warning` / `--success`，遮罩统一 `rgba(25,56,44,.52)`，关闭按钮 44px，字段错误改用纸面底 + 危险色左边线 | `FeedbackHost.vue` |
| A5 / B5 | 图标按钮补足 44px 触控目标：`RoutesView` 列表操作 34→44 并补 `aria-label`（原先只靠 `title`）、`AttractionsView` 卡片收藏 34→44、`ProfileView` 关闭键/提醒关闭、`CustomerServiceView` 关闭键 36→44、`JournalView` 关闭键、`ChatView` 工具键 40→42 | 6 个视图 |

**复验脚本记录**：`logs/ui-ux-p0-check/routes-list-375.png`（375px 列表视图实拍）。

**遗留（第 2、3 批，未在本批处理）**：
- `RoutesView` 卡片操作区仍有「编辑日程」与下方「基本信息」两个编辑入口语义重叠（H5 类）；本批只在窄屏保证单行可达，未改信息架构。
- `ChatView` 工具键暂为 42px（题头高度受限），后续随 `AppHeader` 合并一起统一到 44px。
- 附录 C 中 `--text-muted` 的对比度警告已解除；`--primary-2`、`--gradient-primary` 等冗余 token 仍待第 2 批清理。

## 6. 第 2 批「反馈 / ARIA 收口」落地记录 —— 2026-12-08（第二批）

范围：只做反馈与无障碍语义收口，不动布局和信息架构。`eslint` 通过、`node --test` 569/569 通过、`vite build` + `check-bundle` 四个预算项全部 PASS。

| 对应发现 | 修复内容 | 影响文件 |
|---|---|---|
| E1 | 登录/注册页新增**可聚焦错误摘要**：`role="alert" tabindex="-1"`，提交失败时焦点先落到摘要标题，条目是锚点链接，可直接跳回对应输入框；字段级错误与 `aria-describedby` 保持不变 | `LoginView.vue`、`RegisterView.vue` |
| A10 | 聊天区与客服会话区改为 **ARIA log**：`role="log"` + `aria-relevant="additions"` + `aria-label`。`ChatView` 在历史批量灌入期间（`historyLoaded=false`）自动把 `aria-live` 设为 `off`，灌入完成后再开为 `polite`，避免一次播报全部历史；`CustomerServiceView` 在 `isTyping`（流式/排队）期间同样设为 `off`，只播报最终完整答复 | `ChatView.vue`、`CustomerServiceView.vue` |
| A6 | 补齐页面级 `h1`：`HomeView` 的「我的行程」由 `h2` 提升为 `h1`（`planner-title`，样式与原 `h2` 同规则，视觉无变化）；`PlanCompareView` 在空态分支补 `h1`「行程方案对比」，原空态文案保留 `h2` | `HomeView.vue`、`PlanCompareView.vue` |
| E4 / C2 | `ProfileView` 的评价错误提示 `.error-message` 由硬编码 `#a32d2d` 改回 `var(--danger)`；字段/表单错误现已统一到 `FeedbackHost` 中定义的 `.field-error` / `.form-error` 两条全局规则 | `ProfileView.vue` |

**未在本批处理（仍归第 2/3 批）**：
- `FoodView` 的 `.error-line` 仍是本地别名，语义与 `.form-error` 重复，合并需连同模板一起改，留待表单组件化（`FormField.vue`）时一并收口。
- 错误摘要样式目前在 `LoginView`/`RegisterView` 各写一份（`scoped`），后续随 `FormField.vue` 抽成共享组件。
