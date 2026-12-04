/**
 * 后端版 SSE 解析（与 src/services/sse.js 行为一致）。
 *
 * 前端那一份运行在浏览器里，后端复用它会导致 "server → src/services" 的反向依赖
 * （src/services 属于前端应用服务层，架构上不允许被后端引用）。
 * 因此这里维护一份等价实现，语义严格对齐，并由 tests/sse.test.js 对两者做同一批用例验证。
 */
export async function* readSSE(body) {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let match
    while ((match = /\r?\n\r?\n/.exec(buffer))) {
      const frame = buffer.slice(0, match.index)
      buffer = buffer.slice(match.index + match[0].length)
      const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /, '')).join('\n')
      if (data) yield data
    }
    if (buffer.length > 1048576) throw new SyntaxError('Oversized SSE frame')
  }
  buffer += decoder.decode()
  if (buffer.trim()) throw new SyntaxError('Incomplete SSE frame')
}
