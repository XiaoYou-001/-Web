/**
 * 架构边界单一定义源。
 *
 * eslint.config.js 与 tests/architecture.test.js 都从这里读取，
 * 避免"文档写一套、lint 查一套、测试验一套"的三方漂移。
 *
 * 分层模型（详见 ARCHITECTURE.md）：
 *
 *   entrypoint   src/main.js, src/App.vue, src/router/**       组装层
 *   shared-ui    src/shared/ui/**                              无业务语义的通用组件
 *   shared       src/utils/**, src/shared/config/**            纯函数与配置
 *   app          src/stores/**, src/composables/**, src/services/**   应用服务层
 *   domain       src/domains/<域>/**                           业务域，彼此隔离
 *   legacy-src   src/views/**, src/components/**, ...          迁移中的旧结构
 *
 * ⚠ eslint-plugin-boundaries v7 的踩坑记录（别改回去）：
 *   1. "boundaries/files" 的每条描述符都必须带 category，否则整条被静默忽略；
 *   2. 文件描述符模式必须写到文件名层级（`dir/**` 或精确文件名），`dir/` 命中不了文件；
 *   3. 目录级 element 描述符只给"文件夹"打标签，不能用来做单个文件的例外；
 *   4. 一条策略里 from 与 allow、from 与 disallow 不能同时出现，否则整条被判为
 *      "unrecognized selector shape" 并静默失效；
 *   5. element 选择器里 type 与 fileInternalPath 写在同一层列表，不要另起 file: {...}；
 *   6. 文件同时命中 element 与 file 描述时，两类选择器都会参与匹配。
 *
 * 因此本文件的策略**全部用文件类别（category）表达**：类别由 FILE_CATEGORIES 集中定义，
 * 调整某个文件的归属只需改这里一处，lint 与架构测试同时生效。
 */

/** 业务域清单。新增域必须同时在这里登记，架构测试会校验一一对应。 */
export const DOMAIN_NAMES = Object.freeze(['attractions', 'hotels', 'soundscape', 'timel']);

/**
 * 文件类别：(src 相对 glob, category)。
 * 顺序即优先级，先匹配先生效；未匹配到的文件不带 category。
 * 每个文件至少要命中一条，否则 boundaries 会把它当作 unknown 而跳过检查（架构测试会兜底校验）。
 */
export const FILE_CATEGORIES = [
  // 组装层
  ['main.js', 'entry'],
  ['App.vue', 'entry'],
  ['router/**', 'entry'],

  // 业务域：域的唯一公开出口单独成类，跨域引用只认它。
  ['domains/*/index.js', 'domain-entry'],
  ['domains/**', 'domain'],

  // 共享层
  ['shared/ui/**', 'shared-ui'],
  ['utils/**', 'shared'],
  ['shared/config/**', 'shared'],

  // 应用服务层
  ['stores/**', 'app'],
  ['composables/**', 'app'],
  ['services/**', 'app'],

  // 迁移中的旧结构
  ['{views,components,directives,offline,styles}/**', 'legacy'],
  ['style.css', 'legacy']
];

/** 所有文件类别（删除/新增类别时同步维护，架构测试会校验没有文件游离在外）。 */
export const ALL_CATEGORIES = Object.freeze([
  'entry',
  'domain-entry',
  'domain',
  'shared-ui',
  'shared',
  'app',
  'legacy'
]);

/** boundaries/files 描述符：由 FILE_CATEGORIES 生成，保证 lint 与测试同源。 */
export const FILE_ELEMENTS = FILE_CATEGORIES.map(([relative, category]) => ({
  pattern: `src/${relative}`,
  category
}));

/**
 * 目录级 element 描述（只有业务域需要"哪个域"这一维度）。
 * capture 用于给 element 命名字段，跨域规则靠它区分"自己 vs 别人"。
 */
export const ELEMENTS = [
  { type: 'domain', pattern: 'src/domains/*', capture: ['domain'] }
];

/** src/utils 中允许反向依赖 services/stores 的已知例外（技术债，见 ARCHITECTURE.md）。 */
export const SHARED_APP_EXCEPTIONS = Object.freeze([]);

/**
 * 依赖策略（flat 配置版 lint 与架构测试共用同一份数据）。
 * 语义是 last-match-wins：越靠后的策略优先级越高，兜底允许放最前，硬性禁止放最后。
 */
export const POLICIES = [
  // 1. 兜底允许：迁移尚未覆盖的区域不应被新规则打断。
  //    注意 `from: '*'` 的旧式选择器解析为 "[{element:[]},{file:[]}]"，与"任意"不等价，
  //    会把跨类别依赖判成"无策略允许"，所以这里显式列出所有 from 类别 × 目标类别。
  ...ALL_CATEGORIES.map((from) => ({
    from: { file: { categories: from } },
    allow: { to: { file: { categories: ALL_CATEGORIES } } }
  })),
  // 仅按 element 归类、没有文件类别的目标（例如目录里的 index.js 之外的文件）也一律放行。
  ...ALL_CATEGORIES.map((from) => ({
    from: { file: { categories: from } },
    allow: { to: { element: { type: '**' } } }
  })),

  // 2. 纯函数层不得反向依赖有状态的层。
  {
    from: { file: { categories: 'shared' } },
    disallow: { to: { file: { categories: ['app', 'domain', 'domain-entry', 'entry'] } } },
    message:
      'src/utils 与 src/shared/config 必须保持纯函数：不能依赖 services/stores/domains/views。副作用请下沉到 services，或改为参数注入。'
  },
  {
    from: { file: { categories: 'shared-ui' } },
    disallow: { to: { file: { categories: ['app', 'domain', 'domain-entry', 'entry', 'legacy'] } } },
    message:
      'src/shared/ui 是通用组件：不能依赖 services/stores/domains/views。业务逻辑请由调用方注入。'
  },

  // 2b. 业务域隔离。
  {
    from: { file: { categories: 'domain' } },
    disallow: { to: { file: { categories: ['legacy', 'entry'] } } },
    message:
      '业务域不应依赖 src/views、src/components 等旧结构与路由：域是更内层的单元，旧页面应反向调用域的 index.js。'
  },
  {
    from: { file: { categories: 'domain' }, element: { type: 'domain', capture: { domain: '$1' } } },
    disallow: { to: { element: { type: 'domain', capture: { domain: '!$1' } } } },
    message:
      '业务域之间禁止直接引用。共享逻辑上提到 src/utils、src/shared/ui 或 src/services；确实要复用别的域，只经对方 index.js 的公开出口。'
  }
];

/** 业务域的公开出口文件名（跨域引用唯一允许的入口）。 */
export const DOMAIN_PUBLIC_ENTRY = 'index.js';

/** 域内标准子目录契约。required 必须存在，optional 出现时语义固定。 */
export const DOMAIN_LAYOUT = Object.freeze({
  required: Object.freeze(['index.js']),
  optional: Object.freeze(['views', 'components', 'composables', 'utils', 'data', 'README.md'])
});
