/**
 * 把 src 下的源码文件按 glob 归类，供 ESLint 插件配置与架构测试共用。
 *
 * 这里只做"分类"这一件事，不引入 ESLint 依赖，便于 Node 测试直接 import。
 * 支持的 glob 语法仅限本仓库用到的三种：`**`（跨目录）、`*`（同层任意段）、`{a,b}`（枚举）。
 */

/**
 * 把受限 glob 转成正则。
 *
 * 逐字符扫描：只有 `**`、`*`、`?` 会被翻译成正则片段，大括号枚举在扫描时展开成分组，
 * 其余字符一律做正则转义。这样既不会让 `{` 被当成量词，也避免了"先整体转义再还原"的两遍陷阱。
 */
export function globToRegExp(glob) {
  let source = ''
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]
    if (char === '*' && glob[index + 1] === '*') {
      // `**/` 连同样例中的斜杠一起吃掉，这样 `views/**` 与 `views/*` 都能匹配文件
      source += '.*'
      index += 1
      if (glob[index + 1] === '/') index += 1
    } else if (char === '*') {
      source += '[^/]*'
    } else if (char === '?') {
      source += '[^/]'
    } else if (char === '{') {
      const close = glob.indexOf('}', index + 1)
      if (close === -1) {
        source += '\\{'
        continue
      }
      const branches = glob
        .slice(index + 1, close)
        .split(',')
        .map((branch) => globToRegExp(branch).source.replace(/^\^|\$$/g, ''))
      source += `(${branches.join('|')})`
      index = close
    } else {
      source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`^${source}$`)
}

/**
 * 生成分类器。规则顺序即优先级，先匹配先生效。
 * @param {ReadonlyArray<readonly [string, string]>} categories (src 相对 glob, category) 列表
 * @returns {(relativePath: string) => string | null} 相对 src 的 POSIX 路径 → 类别；未命中返回 null
 */
export function createClassifier(categories) {
  const matchers = categories.map(([glob, category]) => ({ matcher: globToRegExp(glob), category, glob }))
  return (relativePath) => {
    for (const { matcher, category } of matchers) if (matcher.test(relativePath)) return category
    return null
  }
}
