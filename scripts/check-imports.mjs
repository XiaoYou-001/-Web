// 校验：找出 src / tests / server 中所有无法解析的相对 import。
//
// 关键实现要点（踩过的坑，别改回去）：
//   1. glob 会把目录本身也交给回调，目录当文件去 dirname 会算错基准路径，先跳过；
//   2. 注释里的 `import x from '...'` 示例要先剔除，否则会误报；
//   3. 全程只用「相对仓库根」的 posix 路径做段运算，绝不把绝对路径（含 D:\Project\-Web
//      这种以 `-` 开头的段）交给 path.resolve / path.join / path.normalize 合并 `..`：
//      实测会让层级掉一层，造成全量误报；
//   4. 段运算的起点必须是「文件所在目录」而不是文件名：直接对 glob 结果 slice 掉最后一段。
import { readFileSync, existsSync, statSync } from 'node:fs';
import { glob } from 'node:fs/promises';

const patterns = ['src/**/*.js', 'src/**/*.vue', 'tests/**/*.test.js', 'tests/**/*.mjs', 'server/**/*.js', 'server.js'];
const RESOLVABLE = new Set(['.js', '.mjs', '.vue', '.css', '.json']);
const RE = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;
const broken = [];

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** glob 给出的相对路径统一成 posix 形式（不做任何归一化）。 */
function toPosix(relativePath) {
  return relativePath.split('\\').join('/');
}

/** 按段回退 / 下钻，得到相对仓库根的 posix 路径。 */
function walk(fromDirPosix, spec) {
  const segments = fromDirPosix.split('/').filter(Boolean);
  for (const part of spec.split('/')) {
    if (part === '..') segments.pop();
    else if (part === '.' || part === '') continue;
    else segments.push(part);
  }
  return segments.join('/');
}

function resolves(spec, relativeFile) {
  if (!spec.startsWith('.')) return true; // 裸模块（express、~icons 等）不在本脚本的检查范围
  if (!existsSync(relativeFile) || statSync(relativeFile).isDirectory()) return true;
  const fromDir = toPosix(relativeFile).split('/').slice(0, -1).join('/');
  const base = walk(fromDir, spec);
  const tail = base.slice(base.lastIndexOf('/') + 1);
  const hasExtension = tail.includes('.') && RESOLVABLE.has(`.${tail.split('.').pop()}`);
  const candidates = hasExtension
    ? [base]
    : [base, `${base}.js`, `${base}.mjs`, `${base}.vue`, `${base}/index.js`];
  return candidates.some(candidate => existsSync(candidate));
}

for (const pattern of patterns) {
  for await (const file of glob(pattern)) {
    if (!existsSync(file) || statSync(file).isDirectory()) continue;
    const source = stripComments(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(RE)) {
      if (!resolves(match[1], file)) broken.push(`${toPosix(file)} -> ${match[1]}`);
    }
  }
}
broken.forEach(b => console.log('BROKEN', b));
console.log(broken.length, 'broken import(s)');
process.exitCode = broken.length > 0 ? 1 : 0;
