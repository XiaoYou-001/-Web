// Feature browser verification: 声音地图分享卡（本机生成 PNG、下载、复制、版面与降级）
// 分享卡完全由 Canvas 矢量绘制，不含外部图片或字体文件，因此这里验证的是「生成链路真的出图」。
import os from 'node:os'
import { launch, sleep } from './cdp.mjs'
import { BASE, OUT, registerAndLogin } from './helpers.mjs'

const stamp = String(Date.now()).slice(-8)
const phone = '137' + stamp
const results = []
const ok = (name, extra = '') => { results.push({ name, pass: true, extra }); console.log('PASS', name, extra) }
const bad = (name, extra = '') => { results.push({ name, pass: false, extra }); console.log('FAIL', name, extra) }

const page = await launch({ port: 9242 })
const runtimeErrors = []
page.on('Runtime.exceptionThrown', p => {
  const details = p.exceptionDetails || {}
  runtimeErrors.push({ text: details.text || '', description: details.exception?.description || '', url: details.url || '' })
})

// 下载目录单独隔离，且必须放在项目之外：
// 放在 logs/ 里会被 Vite 的文件监听器看到，.crdownload 临时文件会触发 EBUSY 把 dev server 弄崩。
const DOWNLOAD_DIR = `${os.tmpdir().replace(/\\/g, '/')}/zhihui-share-card-${stamp}`

async function clickText(selector, text) {
  const result = await page.evaluate(`(() => {
    const target = [...document.querySelectorAll(${JSON.stringify(selector)})].find(el => (el.innerText || '').includes(${JSON.stringify(text)}))
    if (!target) return 'MISSING'
    target.scrollIntoView({ block: 'center' })
    target.click()
    return target.disabled ? 'DISABLED' : 'OK'
  })()`)
  if (result !== 'OK') throw new Error(`clickText(${selector}, ${text}): ${result}`)
  return result
}

async function pickCity(city) {
  const result = await page.evaluate(`(() => {
    const chip = [...document.querySelectorAll('.chip')].find(el => (el.innerText || '').includes(${JSON.stringify(city)}))
    if (!chip) return 'MISSING'
    chip.click()
    return 'OK'
  })()`)
  if (result !== 'OK') throw new Error(`pickCity(${city}): ${result}`)
  await sleep(120)
}

const feedbackText = () => page.evaluate("([...document.querySelectorAll('.feedback-notice')].map(n => n.innerText).join(' | '))")

try {
  // ---- 1. 进入声音地图 ----
  await registerAndLogin(page, { phone })
  await page.goto(BASE + '/soundscape/route')
  await page.waitFor("!!document.querySelector('.sound-route')", { timeout: 10000 })
  await sleep(400)

  // 没选城市时不应出现分享卡入口可用
  const emptyState = await page.evaluate("(() => { const b = [...document.querySelectorAll('.picker-actions button')].find(el => el.innerText.includes('生成分享卡')); return b ? b.disabled : 'MISSING' })()")
  if (emptyState === true) ok('没有路线时分享卡按钮不可用'); else bad('没有路线时分享卡按钮不可用', String(emptyState))

  // ---- 2. 选四个城市并生成分享卡 ----
  for (const city of ['北京', '杭州', '张家界', '拉萨']) await pickCity(city)
  await clickText('.picker-actions button', '生成分享卡')
  await page.waitFor("(() => { const s = document.querySelector('.share'); if (!s || s.getAttribute('aria-busy') !== 'false') return false; const c = document.querySelector('.share-canvas'); return !!c && getComputedStyle(c).display !== 'none' && c.width > 0 })()", { timeout: 10000 })

  const canvasState = await page.evaluate(`(() => {
    const c = document.querySelector('.share-canvas')
    if (!c) return { present: false }
    return { present: true, width: c.width, height: c.height, visible: getComputedStyle(c).display !== 'none' }
  })()`)
  if (canvasState.present && canvasState.width > 0 && canvasState.height > 0) {
    ok('生成分享卡并渲染画布', `${canvasState.width}x${canvasState.height}`)
  } else bad('生成分享卡并渲染画布', JSON.stringify(canvasState))

  const shareNote = await page.evaluate("(document.querySelector('.share-note') || {}).innerText || ''")
  if (shareNote.includes('生成')) bad('生成过程中没有报错', shareNote); else ok('生成过程中没有报错')

  // ---- 3. 画布真的画了东西（不是一片空白） ----
  const inkStats = await page.evaluate(`(() => {
    const c = document.querySelector('.share-canvas')
    const ctx = c.getContext('2d')
    const data = ctx.getImageData(0, 0, c.width, c.height).data
    let nonBackground = 0, total = 0
    for (let i = 0; i < data.length; i += 4 * 37) {
      total++
      // 背景是接近 #f7f9ff 的浅色；明显偏离说明画了文字或条形
      const dr = Math.abs(data[i] - 247), dg = Math.abs(data[i + 1] - 249), db = Math.abs(data[i + 2] - 255)
      if (dr + dg + db > 60) nonBackground++
    }
    return { ratio: Number((nonBackground / total).toFixed(3)), total }
  })()`)
  if (inkStats.ratio > 0.02) ok('画布上有实际绘制内容', `非背景像素占比 ${inkStats.ratio}`)
  else bad('画布上有实际绘制内容', JSON.stringify(inkStats))

  // ---- 4. 摘要文字说明这张卡是什么 ----
  const summary = await page.evaluate("(document.querySelector('.share-summary') || {}).innerText || ''")
  if (summary.includes('北京') && summary.includes('4 站')) ok('分享卡摘要说明路线与站数', JSON.stringify(summary.slice(0, 60)))
  else bad('分享卡摘要说明路线与站数', summary.slice(0, 80))

  // ---- 5. 下载 PNG ----
  const before = await page.evaluate("Object.keys(localStorage).length")
  const fs = await import('node:fs')
  fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true })
  fs.mkdirSync(DOWNLOAD_DIR, { recursive: true })
  await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOAD_DIR.replace(/\//g, '\\') })
  await clickText('.share-side button', '保存为图片')
  await sleep(2200)
  const savedNotice = await feedbackText()
  if (savedNotice.includes('分享卡已保存')) ok('下载后有成功提示', JSON.stringify(savedNotice))
  else bad('下载后有成功提示', savedNotice)

  const files = fs.existsSync(DOWNLOAD_DIR) ? fs.readdirSync(DOWNLOAD_DIR).filter(name => name.endsWith('.png')) : []
  if (files.length === 1 && files[0].startsWith('声音地图_') && files[0].includes('北京')) {
    const size = fs.statSync(`${DOWNLOAD_DIR}/${files[0]}`).size
    if (size > 20000) ok('选中的 PNG 确实写到磁盘', `${files[0]} ${Math.round(size / 1024)} KiB`)
    else bad('选中的 PNG 确实写到磁盘', `文件过小 ${size} 字节`)
  } else bad('选中的 PNG 确实写到磁盘', JSON.stringify(files))

  const after = await page.evaluate("Object.keys(localStorage).length")
  if (after === before) ok('生成分享卡不写入任何存储', `${before} → ${after}`)
  else bad('生成分享卡不写入任何存储', `${before} → ${after}`)

  // ---- 6. 复制图片：不支持时给出明确提示而不是报错 ----
  const clipboardSupport = await page.evaluate("typeof ClipboardItem !== 'undefined' && !!(navigator.clipboard && navigator.clipboard.write)")
  await clickText('.share-side button', '复制图片')
  await sleep(800)
  const copyNotice = await feedbackText()
  if (!clipboardSupport) {
    if (copyNotice.includes('不支持复制图片')) ok('不支持剪贴板时给出提示', JSON.stringify(copyNotice))
    else bad('不支持剪贴板时给出提示', copyNotice)
  } else {
    // 无头环境下剪贴板权限多半被拒，两条路径都算合格，只要不是静默失败。
    const fine = copyNotice.includes('已复制到剪贴板') || copyNotice.includes('复制失败')
    if (fine) ok('剪贴板路径给出明确结果', JSON.stringify(copyNotice)); else bad('剪贴板路径给出明确结果', copyNotice)
  }

  // ---- 7. 改变路线后分享卡随之更新 ----
  await page.evaluate("document.querySelectorAll('.chip')[0].click()")
  await sleep(600)
  const summaryAfter = await page.evaluate("(document.querySelector('.share-summary') || {}).innerText || ''")
  if (summaryAfter !== summary && summaryAfter.includes('3 站')) ok('改动路线后分享卡自动更新', JSON.stringify(summaryAfter.slice(0, 50)))
  else bad('改动路线后分享卡自动更新', summaryAfter.slice(0, 80))

  // ---- 8. 收起分享卡 ----
  await clickText('.picker-actions button', '收起分享卡')
  await sleep(300)
  const collapsed = await page.evaluate("!!document.querySelector('.share')")
  if (!collapsed) ok('可以收起分享卡'); else bad('可以收起分享卡')

  // ---- 9. 六站满载：画布更高且仍完整 ----
  // 先把分享卡重新打开（上面刚验证过收起），此后「保持打开」指的是：
  // 中途清空再重选，不该让用户再点一次「生成分享卡」。
  await clickText('.picker-actions button', '生成分享卡')
  await page.waitFor("(() => { const s = document.querySelector('.share'); if (!s || s.getAttribute('aria-busy') !== 'false') return false; const c = document.querySelector('.share-canvas'); return !!c && c.width > 0 })()", { timeout: 10000 })
  await page.evaluate("[...document.querySelectorAll('.picker-actions button')].find(b => b.innerText.includes('清空')).click()")
  await sleep(200)
  const hiddenWhenEmpty = await page.evaluate("!!document.querySelector('.share-canvas')")
  if (!hiddenWhenEmpty) ok('清空路线后预览暂时隐藏'); else bad('清空路线后预览暂时隐藏')
  for (const city of ['北京', '杭州', '桂林', '张家界', '拉萨', '厦门']) await pickCity(city)
  // 分享卡是按路线重画的，等它真正画完（aria-busy 变 false 且画布可见）再取尺寸。
  await page.waitFor("(() => { const s = document.querySelector('.share'); if (!s || s.getAttribute('aria-busy') !== 'false') return false; const c = document.querySelector('.share-canvas'); return !!c && getComputedStyle(c).display !== 'none' && c.width > 0 })()", { timeout: 10000 })
  const sixState = await page.evaluate(`(() => {
    const c = document.querySelector('.share-canvas')
    return c ? { height: c.height, ratio: c.height / c.width } : null
  })()`)
  if (sixState && sixState.ratio > 1.35) ok('重新选城后分享卡自动回来且随内容变高', JSON.stringify(sixState))
  else bad('重新选城后分享卡自动回来且随内容变高', JSON.stringify(sixState))

  const sixDrawn = await page.evaluate(`(() => {
    const c = document.querySelector('.share-canvas')
    const ctx = c.getContext('2d')
    // 取最后一张站点卡片的区域，确认那里不是空白
    const data = ctx.getImageData(0, Math.floor(c.height - 260 * (c.height / 1448)), c.width, 40).data
    let nonBg = 0, total = 0
    for (let i = 0; i < data.length; i += 4 * 23) {
      total++
      if (Math.abs(data[i] - 247) + Math.abs(data[i + 1] - 249) + Math.abs(data[i + 2] - 255) > 60) nonBg++
    }
    return { ratio: Number((nonBg / total).toFixed(3)) }
  })()`)
  if (sixDrawn.ratio > 0.01) ok('六站时末站区域确有绘制', JSON.stringify(sixDrawn))
  else bad('六站时末站区域确有绘制', JSON.stringify(sixDrawn))

  // ---- 10. 手机宽度无横向溢出 ----
  await page.viewport(390, 844, { mobile: true })
  await sleep(400)
  const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
  if (overflow <= 1) ok('390px 分享卡区域无横向溢出', `overflow=${overflow}`); else bad('390px 分享卡区域无横向溢出', `overflow=${overflow}`)
  await page.screenshot(`${OUT}/share-card-mobile.png`, { fullPage: true })

  await page.viewport(1440, 1000)
  await sleep(300)
  await page.screenshot(`${OUT}/share-card-page.png`, { fullPage: true })

  // ---- 11. 无脚本错误 ----
  const errors = await page.evaluate('(window.__e2eErrors || []).slice()').catch(() => [])
  const pageErrors = errors.filter(text => !/Failed to load resource|net::ERR/.test(text))
  if (pageErrors.length === 0) ok('页面无脚本错误'); else bad('页面无脚本错误', JSON.stringify(pageErrors))
  if (runtimeErrors.length === 0) ok('无未捕获异常'); else bad('无未捕获异常', JSON.stringify(runtimeErrors.slice(0, 4)))
} catch (error) {
  bad('harness 异常', error.message)
  await page.screenshot(`${OUT}/share-card-failure.png`, { fullPage: true }).catch(() => {})
} finally {
  const failed = results.filter(r => !r.pass)
  console.log('\nSUMMARY')
  for (const row of results) console.log((row.pass ? 'PASS ' : 'FAIL ') + row.name + (row.extra ? ' :: ' + row.extra : ''))
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await page.close()
  process.exitCode = failed.length ? 1 : 0
}
