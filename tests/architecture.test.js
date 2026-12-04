/**
 * 架构约束的自动化校验。
 *
 * 与 eslint.config.js 共用 scripts/arch-rules.mjs：同一份规则既做"行级"拦截（ESLint），
 * 也做"目录级"体检（本测试）。ESLint 只能看单条 import，本测试补齐结构性问题：
 * 域目录不全、游离文件、跨域直连、旧结构膨胀等。
 *
 * 只读文件系统与规则表，不加载任何业务代码。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClassifier } from '../scripts/arch-glob.mjs'
import {
  DOMAIN_NAMES,
  DOMAIN_PUBLIC_ENTRY,
  DOMAIN_LAYOUT,
  FILE_CATEGORIES,
  ALL_CATEGORIES
} from '../scripts/arch-rules.mjs'
import {
  SERVER_DOMAIN_NAMES,
  SERVER_DOMAIN_LAYOUT,
  SERVER_FILE_CATEGORIES,
  SERVER_ALL_CATEGORIES,
  SERVER_ENTRY_FILE
} from '../scripts/arch-rules-server.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src')

/** 递归列出 src 下的源码文件（相对 src 的 POSIX 路径）。 */
async function listSourceFiles(dir = SRC, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...(await listSourceFiles(path.join(dir, entry.name), relative)))
      continue
    }
    if (!/\.(js|mjs|vue|css|json)$/.test(entry.name) && !entry.name.endsWith('.local.js') && !entry.name.endsWith('.local.vue')) continue
    if (/\.local\.(js|vue)$/.test(entry.name)) continue
    files.push(relative)
  }
  return files
}

/** 递归列出 src 下的全部文件（判断 import 目标是否存在时要用，包含资产与非源码）。 */
async function listAllFiles(dir = SRC, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) files.push(...(await listAllFiles(path.join(dir, entry.name), relative)))
    else files.push(relative)
  }
  return files
}

const classify = createClassifier(FILE_CATEGORIES)

/** 收集单个文件中的静态 import/export-from 目标（`import x from '...'`、`import '...'`、`export ... from '...'`）。 */
function importSpecifiers(text) {
  const specs = []
  const patterns = [
    /(?:^|[\s;])import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g,
    /(?:^|[\s;])export\s+(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/g,
    /import\(\s*['"]([^'"]+)['"]\s*\)/g
  ]
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) specs.push(match[1])
  }
  return specs
}

/** 把相对 import 还原成 src 相对路径；非相对（第三方包、~icons 等）返回 null。 */
function resolveSpecifier(relativeFile, spec) {
  if (!spec.startsWith('.')) return null
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relativeFile), spec))
  return resolved
}

const FILES = await listSourceFiles()
const ALL_FILES = new Set(await listAllFiles())
const FILE_SET = new Set(FILES)

test('规则表自身一致：每个文件类别都在 ALL_CATEGORIES 中登记', () => {
  const declared = [...new Set(FILE_CATEGORIES.map(([, category]) => category))]
  for (const category of declared) {
    assert.ok(ALL_CATEGORIES.includes(category), `文件类别 "${category}" 未在 ALL_CATEGORIES 中登记`)
  }
  assert.equal(declared.length, ALL_CATEGORIES.length, 'ALL_CATEGORIES 存在没有任何文件命中的僵尸类别')
})

test('src 下每个源码文件都能归入某一层（不允许游离文件）', () => {
  const orphans = FILES.filter(file => classify(file) === null)
  assert.deepEqual(orphans, [], `以下文件没有架构类别，请在 scripts/arch-rules.mjs 的 FILE_CATEGORIES 中登记：\n${orphans.join('\n')}`)
})

test('src/domains 下的目录与 DOMAIN_NAMES 一一对应', async () => {
  const entries = await readdir(path.join(SRC, 'domains'), { withFileTypes: true })
  const onDisk = entries.filter(entry => entry.isDirectory() && !entry.name.startsWith('_')).map(entry => entry.name).sort()
  assert.deepEqual(onDisk, [...DOMAIN_NAMES].sort(), '目录与 DOMAIN_NAMES 不一致：新增域要同时登记，删除域要同时移除')
})

test('每个业务域都有 index.js 公开出口与必需目录结构', async () => {
  for (const domain of DOMAIN_NAMES) {
    const domainDir = path.join(SRC, 'domains', domain)
    const entries = await readdir(domainDir, { withFileTypes: true })
    const names = entries.map(entry => entry.name)
    for (const required of DOMAIN_LAYOUT.required) {
      assert.ok(names.includes(required), `域 ${domain} 缺少必需文件 ${required}`)
    }
    for (const name of names) {
      const isOptionalDir = DOMAIN_LAYOUT.optional.includes(name)
      const isFile = /\.(js|vue|md)$/.test(name)
      assert.ok(isOptionalDir || isFile, `域 ${domain} 出现未登记的条目 ${name}，请在 DOMAIN_LAYOUT.optional 中登记或移出域目录`)
    }
    assert.ok(names.includes(DOMAIN_PUBLIC_ENTRY), `域 ${domain} 的公开出口必须是 ${DOMAIN_PUBLIC_ENTRY}`)
  }
})

test('业务域之间只能经对方 index.js 引用，且不允许直接 import 域内实现文件', async () => {
  const violations = []
  for (const file of FILES.filter(item => item.startsWith('domains/'))) {
    const [, ownerDomain] = file.split('/')
    const text = await readFile(path.join(SRC, file), 'utf8')
    for (const spec of importSpecifiers(text)) {
      const target = resolveSpecifier(file, spec)
      if (!target || !target.startsWith('domains/')) continue
      const targetDomain = target.split('/')[1]
      if (targetDomain === ownerDomain) continue
      if (target !== `domains/${targetDomain}/index.js`) {
        violations.push(`${file} → ${spec}（跨域引用必须指向 domains/${targetDomain}/index.js）`)
      }
    }
  }
  assert.deepEqual(violations, [], violations.join('\n'))
})

test('旧结构（views/components）不得被业务域反向依赖', async () => {
  const violations = []
  for (const file of FILES.filter(item => classify(item) === 'domain' || classify(item) === 'domain-entry')) {
    const text = await readFile(path.join(SRC, file), 'utf8')
    for (const spec of importSpecifiers(text)) {
      const target = resolveSpecifier(file, spec)
      if (!target || !FILE_SET.has(target)) continue
      if (classify(target) === 'legacy') violations.push(`${file} → ${spec}`)
    }
  }
  assert.deepEqual(violations, [], `业务域引用了旧结构：\n${violations.join('\n')}`)
})

/* ---------- 域与测试的映射（约定式发现） ---------- */

/**
 * 约定：tests/domains/<域>/ 下的测试归属该域；tests/shared/、tests/legacy/ 同理。
 * 目录不存在时不报错，只在 tests/domains/<未知域>/ 出现时报错。
 * 这样新增域的测试不再需要改任何 npm 脚本。
 */
test('tests/domains 下的子目录必须对应已登记的域', async () => {
  const domainsTestDir = path.join(ROOT, 'tests', 'domains')
  let entries
  try {
    entries = await readdir(domainsTestDir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  const unknown = entries
    .filter(entry => entry.isDirectory() && !DOMAIN_NAMES.includes(entry.name))
    .map(entry => entry.name)
  assert.deepEqual(unknown, [], `tests/domains 下存在未登记域目录：${unknown.join(', ')}（先在 DOMAIN_NAMES 登记）`)
})

/* ---------- 后端（server/）分层 ---------- */
const SERVER_DIR = path.join(ROOT, 'server')
const SERVER_FILE_LIST = await (async function walkServer(dir = SERVER_DIR, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const found = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) found.push(...(await walkServer(path.join(dir, entry.name), relative)))
    else if (entry.name.endsWith('.js')) found.push(relative)
  }
  return found
})()
const SERVER_FILES = ['app.js', ...SERVER_FILE_LIST]
const SERVER_FILE_SET = new Set(SERVER_FILES)
const classifyServer = createClassifier(SERVER_FILE_CATEGORIES)

/** 把后端文件的 import 目标解析成 "server 相对路径" | "src 相对路径" | null（第三方/内置模块）。 */
function resolveServerSpecifier(relativeFile, spec) {
  // 后端文件位于 server/ 下两层以上，复用前端纯函数统一写成 `../../../src/utils/x.js`
  const SRC_PREFIX = '../../../src/'
  if (spec.startsWith(SRC_PREFIX)) return { scope: 'src', target: spec.slice(SRC_PREFIX.length) }
  if (spec.startsWith('.')) return { scope: 'server', target: path.posix.normalize(path.posix.join(path.posix.dirname(relativeFile), spec)) }
  return null
}

test('后端规则表：每个文件类别都在 SERVER_ALL_CATEGORIES 中登记', () => {
  const declared = [...new Set(SERVER_FILE_CATEGORIES.map(([, category]) => category))]
  for (const category of declared) {
    assert.ok(SERVER_ALL_CATEGORIES.includes(category), `后端文件类别 "${category}" 未登记`)
  }
  assert.equal(declared.length, SERVER_ALL_CATEGORIES.length, 'SERVER_ALL_CATEGORIES 存在没有任何文件命中的僵尸类别')
})

test('server/ 下每个文件都能归入某一层，且入口只做启动', async () => {
  const orphans = SERVER_FILES.filter(file => classifyServer(file) === null)
  assert.deepEqual(orphans, [], `以下后端文件没有架构类别：\n${orphans.join('\n')}`)

  const entry = await readFile(path.join(ROOT, SERVER_ENTRY_FILE), 'utf8')
  for (const forbidden of ['app.use(', 'app.get(', 'app.post(', 'express()']) {
    assert.ok(!entry.includes(forbidden), `server.js 只做启动，不应出现 ${forbidden}：组装逻辑放到 server/app.js`)
  }
})

test('server/domains 目录与 SERVER_DOMAIN_NAMES 一一对应，且每个域只导出工厂', async () => {
  const entries = await readdir(path.join(SERVER_DIR, 'domains'), { withFileTypes: true })
  const onDisk = entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
  assert.deepEqual(onDisk, [...SERVER_DOMAIN_NAMES].sort(), '后端域目录与 SERVER_DOMAIN_NAMES 不一致')

  for (const domain of SERVER_DOMAIN_NAMES) {
    const domainDir = path.join(SERVER_DIR, 'domains', domain)
    const names = (await readdir(domainDir, { withFileTypes: true })).map(entry => entry.name)
    for (const required of SERVER_DOMAIN_LAYOUT.required) {
      assert.ok(names.includes(required), `后端域 ${domain} 缺少必需文件 ${required}`)
    }
    const unexpected = names.filter(name => !SERVER_DOMAIN_LAYOUT.optional.includes(name) && !name.endsWith('.js') && !name.endsWith('.md'))
    assert.deepEqual(unexpected, [], `后端域 ${domain} 出现未登记条目：${unexpected.join(', ')}`)
  }
})

test('后端分层：域之间不直连、shared 不反向依赖、没人依赖 app.js', async () => {
  const violations = []
  for (const file of SERVER_FILES) {
    const from = classifyServer(file)
    if (!from || from === 'app') continue
    const text = await readFile(path.join(SERVER_DIR, file), 'utf8')
    for (const spec of importSpecifiers(text)) {
      const resolved = resolveServerSpecifier(file, spec)
      if (!resolved) continue
      if (resolved.scope === 'src') {
        // 后端只允许复用前端纯函数层（src/utils），不允许反向依赖视图/服务层。
        const srcFile = resolved.target
        if (classify(srcFile) !== 'shared') violations.push(`${file} → ${spec}（后端只能复用 src/utils 等纯函数层）`)
        continue
      }
      const to = classifyServer(resolved.target)
      if (!to) continue
      if (from === 'domain' || from === 'domain-entry') {
        const owner = file.split('/')[1]
        const targetOwner = resolved.target.split('/')[1]
        if (to === 'app') violations.push(`${file} → ${spec}（业务域不能依赖 server/app.js）`)
        else if ((to === 'domain' || to === 'domain-entry') && owner !== targetOwner) {
          violations.push(`${file} → ${spec}（后端跨域直连，请经 server/shared 或对方 index.js）`)
        }
      } else if (from === 'shared' && (to === 'domain' || to === 'domain-entry' || to === 'app')) {
        violations.push(`${file} → ${spec}（server/shared 不能依赖业务域或 app.js）`)
      }
    }
  }
  assert.deepEqual(violations, [], `后端分层违例：\n${violations.join('\n')}`)
})

test('后端 import 路径都指向真实存在的文件', async () => {
  const missing = []
  for (const file of SERVER_FILES) {
    const text = await readFile(path.join(SERVER_DIR, file), 'utf8')
    for (const spec of importSpecifiers(text)) {
      const resolved = resolveServerSpecifier(file, spec)
      if (!resolved) continue
      const pool = resolved.scope === 'server' ? SERVER_FILE_SET : ALL_FILES
      const target = resolved.target
      const candidates = /\.(js|mjs|json)$/.test(target) ? [target] : [target, `${target}.js`, `${target}/index.js`]
      if (!candidates.some(candidate => pool.has(candidate))) missing.push(`${file} → ${spec}`)
    }
  }
  assert.deepEqual(missing, [], `以下后端 import 指向不存在的文件：\n${missing.join('\n')}`)
})

test('import 路径都指向真实存在的文件（含显式扩展名）', async () => {
  const missing = []
  for (const file of FILES) {
    const text = await readFile(path.join(SRC, file), 'utf8')
    for (const spec of importSpecifiers(text)) {
      const target = resolveSpecifier(file, spec)
      if (!target) continue
      const candidates = /\.(js|mjs|vue|json|css)$/.test(target)
        ? [target]
        : [target, `${target}.js`, `${target}/index.js`, `${target}.vue`]
      if (!candidates.some(candidate => ALL_FILES.has(candidate))) missing.push(`${file} → ${spec}`)
    }
  }
  assert.deepEqual(missing, [], `以下 import 指向不存在的文件：\n${missing.join('\n')}`)
})
