// Feature browser verification: 声音地图（多城声景串联播放、站点过渡、暂停/继续、存为足迹）
// 零素材：两站之间的差别由参数推演，音频全部实时合成，因此这里验证「串联与推进真的接通」。
import { launch, sleep } from './cdp.mjs'
import { BASE, OUT, registerAndLogin } from './helpers.mjs'

const stamp = String(Date.now()).slice(-8)
const phone = '136' + stamp
const results = []
const ok = (name, extra = '') => { results.push({ name, pass: true, extra }); console.log('PASS', name, extra) }
const bad = (name, extra = '') => { results.push({ name, pass: false, extra }); console.log('FAIL', name, extra) }

const page = await launch({ port: 9232 })
const runtimeErrors = []
page.on('Runtime.exceptionThrown', p => {
  const details = p.exceptionDetails || {}
  runtimeErrors.push({ text: details.text || '', description: details.exception?.description || '', url: details.url || '' })
})

const bodyText = () => page.evaluate('document.body.innerText')
const feedbackText = () => page.evaluate("([...document.querySelectorAll('.feedback-notice')].map(n => n.innerText).join(' | '))")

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

async function pickCity(city) {
  const result = await page.evaluate(`(() => {
    const chip = [...document.querySelectorAll('.chip')].find(el => (el.innerText || '').includes(${JSON.stringify(city)}))
    if (!chip) return 'MISSING'
    chip.scrollIntoView({ block: 'center' })
    chip.click()
    return 'OK'
  })()`)
  if (result !== 'OK') throw new Error(`pickCity(${city}): ${result}`)
  await sleep(150)
}

const stopCount = () => page.evaluate("document.querySelectorAll('.stop').length")
const stopCities = () => page.evaluate("[...document.querySelectorAll('.stop .stop-title strong')].map(el => el.innerText)")
const currentCity = () => page.evaluate("(document.querySelector('.stop.current .stop-title strong') || {}).innerText || ''")

try {
  // ---- 1. 进入声音地图 ----
  await registerAndLogin(page, { phone })
  await page.goto(BASE + '/soundscape/route')
  await page.waitFor("!!document.querySelector('.sound-route')", { timeout: 10000 })
  await sleep(400)

  const title = await page.evaluate('document.title')
  if (title.includes('声音地图')) ok('页面标题正确', title); else bad('页面标题正确', title)

  const empty = await bodyText()
  if (empty.includes('还没选城市')) ok('未选城市时给出引导文案'); else bad('未选城市时给出引导文案')

  const chipCount = await page.evaluate("document.querySelectorAll('.chip').length")
  if (chipCount >= 3) ok('列出可选城市', String(chipCount)); else bad('列出可选城市', String(chipCount))

  // ---- 2. 从声景页有入口 ----
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(300)
  const layoutBefore = await page.evaluate("document.querySelectorAll('.layout > *').length")
  const hasLink = await page.evaluate("!!document.querySelector('.route-link')")
  const layoutAfter = await page.evaluate("document.querySelectorAll('.layout > *').length")
  if (hasLink && layoutBefore === layoutAfter) ok('声景页有「去声音地图」入口且不影响原有栏数', `cols=${layoutBefore}`)
  else bad('声景页有「去声音地图」入口且不影响原有栏数', JSON.stringify({ hasLink, layoutBefore, layoutAfter }))

  await page.evaluate("document.querySelector('.route-link').click()")
  await page.waitFor("!!document.querySelector('.sound-route')", { timeout: 10000 })
  await sleep(400)

  // ---- 3. 选城市并按顺序编号 ----
  await pickCity('北京')
  await pickCity('杭州')
  await pickCity('张家界')
  const stops = await stopCount()
  const cities = await stopCities()
  if (stops === 3 && cities.join(',') === '北京,杭州,张家界') ok('按选择顺序生成路线站点', cities.join(' → '))
  else bad('按选择顺序生成路线站点', JSON.stringify({ stops, cities }))

  const numbers = await page.evaluate("[...document.querySelectorAll('.chip.active .chip-order')].map(el => el.innerText)")
  if (numbers.join('') === '123') ok('城市卡片标出加入顺序', numbers.join('')); else bad('城市卡片标出加入顺序', numbers.join(''))

  // ---- 4. 相邻两站给出声学差别 ----
  const shiftBlocks = await page.evaluate("document.querySelectorAll('.stop .shifts').length")
  const firstText = await page.evaluate("(document.querySelectorAll('.stop')[0].querySelector('.shift-start') || {}).innerText || ''")
  const secondShiftText = await page.evaluate("(document.querySelectorAll('.stop')[1].querySelector('.shifts') || {}).innerText || ''")
  if (shiftBlocks === 2 && firstText.startsWith('起点') && !firstText.includes('与上一站的差别')) ok('首站给起点描述，不虚构「上一站」', JSON.stringify(firstText.slice(0, 40)))
  else bad('首站给起点描述，不虚构「上一站」', JSON.stringify({ shiftBlocks, firstText: firstText.slice(0, 40) }))
  if (secondShiftText.includes('与上一站的差别') && secondShiftText.includes('水声')) ok('差别条目指出具体声学维度', JSON.stringify(secondShiftText.slice(0, 60)))
  else bad('差别条目指出具体声学维度', secondShiftText.slice(0, 80))

  const summaryText = await page.evaluate("document.querySelector('.summary strong').innerText")
  if (summaryText.includes('北京 → 杭州 → 张家界') && summaryText.includes('3 站')) ok('路线摘要给出城市与站数', summaryText)
  else bad('路线摘要给出城市与站数', summaryText)

  // ---- 5. 调整停留时间 ----
  await page.evaluate(`(() => {
    const select = document.querySelector('.dwell select')
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
    setter.call(select, '6000')
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await sleep(200)
  const dwellValue = await page.evaluate("Number(document.querySelector('.dwell select').value)")
  if (dwellValue === 6000) ok('可调整每站停留时间', String(dwellValue)); else bad('可调整每站停留时间', String(dwellValue))

  // ---- 6. 播放整条路线并自动推进 ----
  await clickButton('.page-header-extra button', '播放整条路线')
  await sleep(1200)
  const playingCity = await currentCity()
  const progressWidth = await page.evaluate("(() => { const el = document.querySelector('.stop.current .progress-fill'); return el ? el.style.width : 'NONE' })()")
  if (playingCity === '北京') ok('播放从第一站开始并高亮该站', playingCity); else bad('播放从第一站开始并高亮该站', playingCity)
  if (progressWidth !== 'NONE' && progressWidth !== '') ok('播放中显示站内进度', progressWidth); else bad('播放中显示站内进度', progressWidth)

  const nowText1 = await page.evaluate("(document.querySelector('.now-playing') || {}).innerText || ''")
  if (nowText1.includes('北京') && nowText1.includes('什刹海')) ok('播放条说明当前城市与地点', JSON.stringify(nowText1.slice(0, 50)))
  else bad('播放条说明当前城市与地点', nowText1.slice(0, 80))

  // 停留 6 秒，等它自动切到第二站
  await sleep(7000)
  const advancedCity = await currentCity()
  if (advancedCity === '杭州') ok('到站后自动过渡到下一站', advancedCity); else bad('到站后自动过渡到下一站', advancedCity)
  const nowText2 = await page.evaluate("(document.querySelector('.now-playing') || {}).innerText || ''")
  if (nowText2.includes('杭州') && nowText2 !== nowText1) ok('过渡后播放条同步更新', JSON.stringify(nowText2.slice(0, 50)))
  else bad('过渡后播放条同步更新', nowText2.slice(0, 80))

  // ---- 7. 播放中锁定路线编辑 ----
  const chipDisabled = await page.evaluate("(() => { const c = document.querySelector('.chip'); c.click(); return document.querySelectorAll('.stop').length })()")
  if (chipDisabled === 3) ok('播放中不会误改路线'); else bad('播放中不会误改路线', String(chipDisabled))

  // ---- 8. 暂停与继续 ----
  await clickButton('.page-header-extra button', '暂停')
  await sleep(600)
  const pausedCity = await currentCity()
  const pauseLabel = await page.evaluate("[...document.querySelectorAll('.page-header-extra button')].map(b => b.innerText.trim()).join('|')")
  if (pauseLabel.includes('继续旅行')) ok('暂停后出现继续按钮', pauseLabel); else bad('暂停后出现继续按钮', pauseLabel)
  const pausedText = await page.evaluate("(document.querySelector('.now-playing') || {}).innerText || ''")
  if (pausedText === '已暂停') ok('暂停状态可见'); else bad('暂停状态可见', pausedText)

  await sleep(1500)
  const stillPausedCity = await currentCity()
  if (stillPausedCity === pausedCity) ok('暂停期间不继续推进', `${pausedCity} → ${stillPausedCity}`)
  else bad('暂停期间不继续推进', `${pausedCity} → ${stillPausedCity}`)

  await clickButton('.page-header-extra button', '继续旅行')
  await sleep(7000)
  const resumedCity = await currentCity()
  if (resumedCity === '张家界') ok('继续后接着推进到下一站', resumedCity); else bad('继续后接着推进到下一站', resumedCity)

  // ---- 9. 结束播放 ----
  await clickButton('.page-header-extra button', '结束')
  await sleep(400)
  const afterStop = await page.evaluate("document.querySelectorAll('.stop.current').length")
  // 页头另有全局「退出」按钮，这里只断言声音地图自己的操作区。
  const headerButtons = await page.evaluate("[...document.querySelectorAll('.sound-route .page-header-extra button')].map(b => b.innerText.trim()).filter(Boolean).join('|')")
  if (afterStop === 0 && headerButtons === '播放整条路线') ok('结束后回到未播放状态', headerButtons)
  else bad('结束后回到未播放状态', JSON.stringify({ afterStop, headerButtons }))
  // ---- 10. 单独听一站 ----
  await page.evaluate("document.querySelectorAll('.listen')[2].click()")
  await sleep(900)
  const singleCity = await currentCity()
  if (singleCity === '张家界') ok('可以单独试听某一站', singleCity); else bad('可以单独试听某一站', singleCity)
  await clickButton('.page-header-extra button', '结束')
  await sleep(300)

  // ---- 11. 上下移动与移除 ----
  await page.evaluate("document.querySelectorAll('.stop')[2].querySelector('.link-btn[aria-label=\"上移\"]').click()")
  await sleep(200)
  const reordered = (await stopCities()).join(',')
  if (reordered === '北京,张家界,杭州') ok('可调整站点顺序', reordered); else bad('可调整站点顺序', reordered)

  await page.evaluate("document.querySelectorAll('.stop')[1].querySelector('.link-btn.danger').click()")
  await sleep(200)
  const afterRemove = (await stopCities()).join(',')
  if (afterRemove === '北京,杭州') ok('可移除站点', afterRemove); else bad('可移除站点', afterRemove)

  // ---- 12. 存为足迹 ----
  await clickButton('.picker-actions button', '把这条路线存为足迹')
  await sleep(500)
  const saveNotice = await feedbackText()
  const storedKeys = await page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('soundprint:v1:')).length")
  const storedPrint = await page.evaluate(`(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('soundprint:v1:'))
    if (!key) return null
    const data = JSON.parse(localStorage.getItem(key))
    return data.prints && data.prints[0] ? { city: data.prints[0].city, spot: data.prints[0].spot, note: data.prints[0].note } : null
  })()`)
  if (saveNotice.includes('足迹') && storedKeys === 1 && storedPrint && storedPrint.city.includes('北京 → 杭州')) {
    ok('路线可存为声音足迹并写入独立存储键', JSON.stringify(storedPrint))
  } else bad('路线可存为声音足迹并写入独立存储键', JSON.stringify({ saveNotice, storedKeys, storedPrint }))

  // ---- 13. 刷新后路线状态重置、足迹仍在 ----
  await page.goto(BASE + '/soundscape')
  await page.waitFor("!!document.querySelector('.soundscape')", { timeout: 10000 })
  await sleep(500)
  const soundscapePrints = await page.evaluate("document.querySelectorAll('.print-card').length")
  if (soundscapePrints === 1) ok('声音足迹在声景页照样可见', String(soundscapePrints))
  else bad('声音足迹在声景页照样可见', String(soundscapePrints))

  // 足迹卡片在声景页展示，因此在这里检查它是否被标注为声音地图路线。
  const cardText = await page.evaluate("(document.querySelector('.print-card') || {}).innerText || ''")
  if (cardText.includes('声音地图 · 2 站') && cardText.includes('北京 → 杭州')) ok('足迹卡片标注为声音地图路线', JSON.stringify(cardText.slice(0, 90)))
  else bad('足迹卡片标注为声音地图路线', cardText.slice(0, 120))

  // ---- 14. 手机宽度无横向溢出 ----
  await page.goto(BASE + '/soundscape/route')
  await page.waitFor("!!document.querySelector('.sound-route')", { timeout: 10000 })
  await sleep(300)
  await pickCity('拉萨')
  await pickCity('厦门')
  await page.viewport(390, 844, { mobile: true })
  await sleep(400)
  const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
  if (overflow <= 1) ok('390px 声音地图无横向溢出', `overflow=${overflow}`); else bad('390px 声音地图无横向溢出', `overflow=${overflow}`)
  await page.screenshot(`${OUT}/sound-route-mobile.png`, { fullPage: true })

  await page.viewport(1440, 900)
  await sleep(300)
  await page.screenshot(`${OUT}/sound-route-desktop.png`)

  // ---- 15. 无脚本错误 ----
  const errors = await page.evaluate('(window.__e2eErrors || []).slice()').catch(() => [])
  const pageErrors = errors.filter(text => !/Failed to load resource|net::ERR/.test(text))
  if (pageErrors.length === 0) ok('页面无脚本错误'); else bad('页面无脚本错误', JSON.stringify(pageErrors))
  if (runtimeErrors.length === 0) ok('无未捕获异常'); else bad('无未捕获异常', JSON.stringify(runtimeErrors.slice(0, 4)))
} catch (error) {
  bad('harness 异常', error.message)
  await page.screenshot(`${OUT}/sound-route-failure.png`, { fullPage: true }).catch(() => {})
} finally {
  const failed = results.filter(r => !r.pass)
  console.log('\nSUMMARY')
  for (const row of results) console.log((row.pass ? 'PASS ' : 'FAIL ') + row.name + (row.extra ? ' :: ' + row.extra : ''))
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await page.close()
  process.exitCode = failed.length ? 1 : 0
}
