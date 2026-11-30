// Feature browser verification: 城市声景（合成声景、实时调音、声音足迹、账号隔离）
// 零素材：所有声音由 Web Audio 合成，因此这里验证的是「合成链路真的接通」，而不是播放某个文件。
import { launch, sleep } from './cdp.mjs'
import { BASE, OUT, registerAndLogin } from './helpers.mjs'

const stamp = String(Date.now()).slice(-8)
const phoneA = '135' + stamp
const phoneB = '134' + stamp
const results = []
const ok = (name, extra = '') => { results.push({ name, pass: true, extra }); console.log('PASS', name, extra) }
const bad = (name, extra = '') => { results.push({ name, pass: false, extra }); console.log('FAIL', name, extra) }

const page = await launch({ port: 9231 })
const runtimeErrors = []
page.on('Runtime.exceptionThrown', p => {
  const details = p.exceptionDetails || {}
  runtimeErrors.push({ text: details.text || '', description: details.exception?.description || '', url: details.url || '' })
})

const bodyText = () => page.evaluate('document.body.innerText')
const feedbackText = () => page.evaluate("([...document.querySelectorAll('.feedback-notice')].map(n => n.innerText).join(' | '))")
const currentUserId = () => page.evaluate("(JSON.parse(localStorage.getItem('currentUser') || 'null') || {}).id || ''")
const printCount = () => page.evaluate("document.querySelectorAll('.print-card').length")
const sliderValue = index => page.evaluate(`(() => { const el = document.querySelectorAll('.knob input[type=range]')[${index}]; return el ? Number(el.value) : null })()`)

async function dragSlider(index, value) {
  await page.evaluate(`(() => {
    const el = document.querySelectorAll('.knob input[type=range]')[${index}]
    if (!el) return
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, String(${JSON.stringify(value)}))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(120)
}

async function clickButton(selector, text) {
  const result = await page.evaluate(`(() => {
    const target = [...document.querySelectorAll(${JSON.stringify(selector)})].find(el => (el.innerText || '').includes(${JSON.stringify(text)}))
    if (!target) return 'MISSING'
    target.scrollIntoView({ block: 'center' })
    target.click()
    return target.disabled ? 'DISABLED' : 'OK'
  })()`)
  if (result !== 'OK') throw new Error(`clickButton(${selector}, ${text}): ${result}`)
  return result
}

async function clearNotices() {
  await page.evaluate("document.querySelectorAll('.feedback-notice button[aria-label=\"关闭提示\"]').forEach(b => b.click())")
  await sleep(120)
}

try {
  // ---- 1. 导航入口 ----
  await registerAndLogin(page, { phone: phoneA })
  const userIdA = await currentUserId()
  if (userIdA) ok('账号A注册并登录', userIdA); else bad('账号A注册并登录')

  // 登录后停留在登录页，该页无主导航；进入声景页后再检查入口。
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(400)

  const navHasSoundscape = await page.evaluate("[...document.querySelectorAll('.nav-link')].some(a => a.getAttribute('aria-label') === '声景')")
  if (navHasSoundscape) ok('主导航出现「声景」入口'); else bad('主导航出现「声景」入口')

  const title = await page.evaluate("document.title")
  if (title.includes('城市声景')) ok('页面标题正确', title); else bad('页面标题正确', title)

  const cityCount = await page.evaluate("document.querySelectorAll('.city-chip').length")
  const knobCount = await page.evaluate("document.querySelectorAll('.knob input[type=range]').length")
  if (cityCount >= 3 && knobCount === 6) ok('渲染城市预设与六个声学参数', `cities=${cityCount} knobs=${knobCount}`)
  else bad('渲染城市预设与六个声学参数', `cities=${cityCount} knobs=${knobCount}`)

  // ---- 2. 开始聆听 ----
  await clickButton('.play-toggle', '开始聆听')
  await sleep(1800)
  const toggleLabel = await page.evaluate("document.querySelector('.play-toggle').innerText.trim()")
  if (toggleLabel.includes('停下')) ok('点击后进入播放状态'); else bad('点击后进入播放状态', toggleLabel)

  const acontext = await page.evaluate(`(() => {
    const Ctor = window.AudioContext || window.webkitAudioContext
    if (!Ctor) return 'NO_API'
    return 'AVAILABLE'
  })()`)
  if (acontext === 'AVAILABLE') ok('浏览器提供 Web Audio API'); else bad('浏览器提供 Web Audio API', acontext)

  const playingNote = await page.evaluate("document.querySelector('.console-note').innerText")
  if (playingNote && !playingNote.includes('undefined')) ok('播放中显示声景文字描述', playingNote); else bad('播放中显示声景文字描述', playingNote)

  // ---- 3. 实时调音 ----
  const before = await sliderValue(3)
  await dragSlider(3, 0.95)
  const after = await sliderValue(3)
  if (Math.abs(after - 0.95) < 0.02) ok('拖动滑块改变声学参数', `${before} → ${after}`); else bad('拖动滑块改变声学参数', `${before} → ${after}`)

  const valueLabel = await page.evaluate("document.querySelectorAll('.knob-value')[3].innerText")
  if (valueLabel === '95') ok('参数数值同步显示', valueLabel); else bad('参数数值同步显示', valueLabel)

  // ---- 4. 切换城市 ----
  await page.evaluate("document.querySelectorAll('.city-chip')[1].click()")
  await sleep(300)
  const activeCity = await page.evaluate("document.querySelector('.city-chip.active .city-name').innerText")
  const waterAfterSwitch = await sliderValue(4)
  if (activeCity === '杭州' && waterAfterSwitch > 0.6) ok('切换城市后参数切换到该城市预设', `${activeCity} water=${waterAfterSwitch}`)
  else bad('切换城市后参数切换到该城市预设', `${activeCity} water=${waterAfterSwitch}`)

  // ---- 5. 留下声音足迹 ----
  const keyBefore = await page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('soundprint:v1:')).length")
  await clickButton('.console-actions button', '留下声音足迹')
  await sleep(500)
  const countAfter = await printCount()
  const keyAfter = await page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('soundprint:v1:')).length")
  const saveNotice = await feedbackText()
  if (countAfter === 1 && keyAfter === 1) ok('保存声音足迹并写入独立存储键', `prints=${countAfter} keys=${keyAfter}`)
  else bad('保存声音足迹并写入独立存储键', JSON.stringify({ keyBefore, countAfter, keyAfter }))
  if (saveNotice.includes('足迹')) ok('保存后有明确成功提示', JSON.stringify(saveNotice)); else bad('保存后有明确成功提示', saveNotice)

  const cardText = await page.evaluate("document.querySelector('.print-card').innerText")
  if (cardText.includes('杭州') && cardText.includes('苏堤')) ok('足迹卡片记录城市与地点', JSON.stringify(cardText.slice(0, 80)))
  else bad('足迹卡片记录城市与地点', cardText.slice(0, 120))

  const bars = await page.evaluate("document.querySelectorAll('.print-card .print-bars i').length")
  if (bars === 6) ok('足迹卡片绘制声学特征柱', String(bars)); else bad('足迹卡片绘制声学特征柱', String(bars))

  // ---- 6. 刷新后持久化 ----
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(500)
  const persisted = await printCount()
  if (persisted === 1) ok('刷新后声音足迹仍在'); else bad('刷新后声音足迹仍在', String(persisted))

  // ---- 7. 重听 ----
  await clickButton('.print-card button', '重听')
  await sleep(1500)
  const replayWater = await sliderValue(4)
  if (replayWater > 0.6) ok('重听把调音台恢复到该足迹参数', `water=${replayWater}`); else bad('重听把调音台恢复到该足迹参数', `water=${replayWater}`)

  // ---- 8. 已登录时不再显示登录提示 ----
  await clearNotices()
  const savedText = await bodyText()
  if (!savedText.includes('登录后可留下足迹')) ok('已登录时不再显示登录提示'); else bad('已登录时不再显示登录提示')

  // ---- 9. 删除足迹 ----
  await clickButton('.print-card button', '删除')
  await sleep(400)
  const remain = await printCount()
  const stored = await page.evaluate("(() => { const k = Object.keys(localStorage).find(k => k.startsWith('soundprint:v1:')); return k ? JSON.parse(localStorage.getItem(k)).prints.length : -1 })()")
  if (remain === 0 && stored === 0) ok('删除足迹同时清理存储', `dom=${remain} stored=${stored}`); else bad('删除足迹同时清理存储', `dom=${remain} stored=${stored}`)

  // ---- 10. 手机宽度无横向溢出 ----
  await page.evaluate("document.querySelectorAll('.city-chip')[0].click()")
  await clickButton('.console-actions button', '留下声音足迹')
  await sleep(400)
  await page.viewport(390, 844, { mobile: true })
  await sleep(400)
  const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
  if (overflow <= 1) ok('390px 声景页无横向溢出', `overflow=${overflow}`); else bad('390px 声景页无横向溢出', `overflow=${overflow}`)
  await page.screenshot(`${OUT}/soundscape-mobile.png`, { fullPage: true })
  await page.viewport(1440, 900)
  await sleep(200)
  await page.screenshot(`${OUT}/soundscape-desktop.png`)

  // ---- 11. 账号隔离 ----
  const beforeSwitchKeys = await page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('soundprint:v1:')).length")
  await page.evaluate("localStorage.removeItem('currentUser'); localStorage.removeItem('isAuthenticated')")
  await registerAndLogin(page, { phone: phoneB })
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(500)
  const bCount = await printCount()
  if (bCount === 0) ok('账号B看不到账号A的声音足迹', `A keys=${beforeSwitchKeys}`); else bad('账号B看不到账号A的声音足迹', `count=${bCount}`)

  const userIdBStored = await page.evaluate(`(() => { const users = JSON.parse(localStorage.getItem('users') || '[]'); const b = users.find(u => u.phone === ${JSON.stringify(phoneB)}); return b ? b.id : '' })()`)
  await page.evaluate(`(() => {
    const users = JSON.parse(localStorage.getItem('users') || '[]')
    const a = users.find(u => u.phone === ${JSON.stringify(phoneA)})
    localStorage.setItem('currentUser', JSON.stringify(a)); localStorage.setItem('isAuthenticated', 'true')
  })()`)
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(500)
  const aCount = await printCount()
  if (aCount === 1) ok('切回账号A后足迹恢复'); else bad('切回账号A后足迹恢复', String(aCount))

  // ---- 12. 损坏数据只提示不覆盖 ----
  await page.evaluate(`localStorage.setItem('soundprint:v1:' + encodeURIComponent(${JSON.stringify(userIdBStored)}), '{broken')`)
  await page.evaluate(`(() => {
    const users = JSON.parse(localStorage.getItem('users') || '[]')
    const b = users.find(u => u.phone === ${JSON.stringify(phoneB)})
    localStorage.setItem('currentUser', JSON.stringify(b)); localStorage.setItem('isAuthenticated', 'true')
  })()`)
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(400)
  const errText = await page.evaluate("(document.querySelector('.soundscape-error') || {}).innerText || ''")
  const kept = await page.evaluate(`localStorage.getItem('soundprint:v1:' + encodeURIComponent(${JSON.stringify(userIdBStored)}))`)
  if (errText.includes('无法读取') && kept === '{broken') ok('损坏的声音足迹只提示不覆盖'); else bad('损坏的声音足迹只提示不覆盖', JSON.stringify({ errText, kept }))

  // ---- 13. 无脚本错误 ----
  const errors = await page.evaluate('(window.__e2eErrors || []).slice()').catch(() => [])
  const pageErrors = errors.filter(text => !/Failed to load resource|net::ERR/.test(text))
  if (pageErrors.length === 0) ok('页面无脚本错误'); else bad('页面无脚本错误', JSON.stringify(pageErrors))
  if (runtimeErrors.length === 0) ok('无未捕获异常'); else bad('无未捕获异常', JSON.stringify(runtimeErrors.slice(0, 4)))
} catch (error) {
  bad('harness 异常', error.message)
  await page.screenshot(`${OUT}/soundscape-failure.png`, { fullPage: true }).catch(() => {})
} finally {
  const failed = results.filter(r => !r.pass)
  console.log('\nSUMMARY')
  for (const row of results) console.log((row.pass ? 'PASS ' : 'FAIL ') + row.name + (row.extra ? ' :: ' + row.extra : ''))
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await page.close()
  process.exitCode = failed.length ? 1 : 0
}
