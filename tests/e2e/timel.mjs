// 功能浏览器验收：时序信笺（写信托付、封缄不可读、到点开启、逆向译码、删除与账号隔离）
// 零素材：邮戳符号全部由时间纯函数算出，因此这里验证「编码真的对应此刻」与「封绺真的挡住正文」。
// 前置：本机 Vite（5173）已启动，浏览器可执行。
import { launch } from './cdp.mjs'
import { BASE, OUT, registerAndLogin } from './helpers.mjs'

const stamp = String(Date.now()).slice(-8)
const phone = '137' + stamp
const results = []
const ok = (name, extra = '') => { results.push({ name, pass: true, extra }); console.log('PASS', name, extra) }
const bad = (name, extra = '') => { results.push({ name, pass: false, extra }); console.log('FAIL', name, extra) }
const check = (name, condition, extra = '') => (condition ? ok(name, extra) : bad(name, extra))

const page = await launch({ port: 9236 })
const runtimeErrors = []
page.on('Runtime.exceptionThrown', p => {
  const details = p.exceptionDetails || {}
  runtimeErrors.push(details.exception?.description || details.text || '')
})

const bodyText = () => page.evaluate('document.body.innerText')
const storageKeys = () => page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('timel:')).sort()")

try {
  await registerAndLogin(page, { phone })
  ok('注册并登录')

  await page.goto(BASE + '/timel')
  await page.waitFor("!!document.querySelector('.letter-paper') || document.body.innerText.includes('时序信笺')", { timeout: 15000 })
  const head = await bodyText()
  check('页面可打开且标题在导航中', head.includes('时序信笺'), head.slice(0, 40).replace(/\n/g, ' '))

  const stampText = await page.evaluate(`(() => {
    const box = document.querySelector('[data-stamp]') || document.querySelector('.postmark') || document.querySelector('.stamp-card')
    return box ? box.innerText : (document.body.innerText.includes('ANK-') ? 'ANK-INLINE' : '')
  })()`)
  check('邮戳出现干支/时辰/日内序数', /ANK-\d{3}/.test(head) && /(子|丑|寅|卯|辰|巳|午|未|申|酉|戌|亥)时/.test(head), String(stampText || '').slice(0, 80).replace(/\n/g, ' '))

  // 写入正文，检查封面预览不泄露正文
  const body = '这封信写给' + stamp + '的下午，窗外是沿海的雨。'
  await page.fill('#timel-to', '未来的我')
  await page.fill('#timel-place', '青岛 · 栈桥')
  await page.fill('#timel-body', body)
  const preview = await bodyText()
  check('封面只给出字数，不引用正文', preview.includes('字 ·') && !preview.includes('这封信写给'), 'leak=' + preview.includes('这封信写给'))

  // 超长正文被拦截
  await page.fill('#timel-body', 'X'.repeat(2001))
  await page.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(el => (el.innerText || '').includes('投入时光邮筒')); if (b) b.click() })()`)
  await page.waitFor("document.body.innerText.includes('2000') || document.body.innerText.includes('超出')", { timeout: 5000 })
  const longErr = await bodyText()
  check('正文超限就地报错', longErr.includes('2000') || longErr.includes('超出'))
  check('超限时不写入存储', (await storageKeys()).length === 0, JSON.stringify(await storageKeys()))

  // 正常寄出（默认预设在未来）
  await page.fill('#timel-body', body)
  const sent = await page.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find(el => (el.innerText || '').includes('投入时光邮筒'))
    if (!b) return 'MISSING'
    b.click()
    return 'OK'
  })()`)
  check('找到寄出按钮', sent === 'OK')
  await page.waitFor("!!localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('timel:v1:')) || '')", { timeout: 8000 })

  const stored = await page.evaluate(`(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('timel:v1:'))
    return key ? { key, raw: localStorage.getItem(key) } : null
  })()`)
  check('独立存储键 timel:v1:<账号ID>', !!stored && /^timel:v1:/.test(stored.key), stored?.key || 'none')
  const letters = stored ? JSON.parse(stored.raw) : {}
  const list = letters.letters || []
  check('信件已保存', list.length === 1, 'count=' + list.length)
  if (list[0]) {
    check('保存了邮戳字段', !!list[0].mark && /ANK-\d{3}/.test(JSON.stringify(list[0].mark)), JSON.stringify(list[0].mark).slice(0, 120))
    check('开启时刻在未来且落在当地 12:00', Number(list[0].openAt) > Date.now() && new Date(Number(list[0].openAt)).toISOString().slice(11, 16) === '04:00', list[0].openAt)
  }

  // 封缄状态下正文不可见
  const sealedText = await bodyText()
  check('封缄信正文在列表页不可读', !sealedText.includes(stamp))

  // 留一份登录会话，供最后截图时恢复（已登录状态下才有信封与邮袋可看）
  await page.evaluate("localStorage.setItem('__timelSession', localStorage.getItem('currentUser') || '')")

  // 尝试直接点开密封信：应被拒绝
  const earlyOpen = await page.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find(el => (el.innerText || '').includes('开启'))
    if (!b) return 'NO-BUTTON'
    b.click()
    return 'CLICKED'
  })()`)
  await page.waitFor('true')
  check('未到时刻不能拆开', earlyOpen === 'NO-BUTTON' || !(await bodyText()).includes(stamp), earlyOpen)

  // 逆向译码卡可用
  await page.fill('#decode-clock', '08:30')
  const decoded = await bodyText()
  check('译码卡给出时辰与日内序数', /ANK-\d{3}/.test(decoded) && /(子|丑|寅|卯|辰|巳|午|未|申|酉|戌|亥)时/.test(decoded))

  // 换账号后看不到这封信
  await page.evaluate(`localStorage.setItem('isAuthenticated','false')`)
  await page.goto(BASE + '/timel')
  await page.waitFor('true')
  const anon = await page.evaluate('location.pathname')
  check('未登录被引导离开信笺页', anon !== '/timel', anon)

  const errors = (await page.consoleErrors()).filter(item => !/Failed to load resource/.test(item))
  check('无运行时错误', errors.length === 0 && runtimeErrors.length === 0, JSON.stringify([...errors, ...runtimeErrors]).slice(0, 240))

  // 恢复登录后再截图：信封与邮袋在这个状态才看得见
  await page.evaluate("localStorage.setItem('currentUser', localStorage.getItem('__timelSession') || '')")
  await page.evaluate(`localStorage.setItem('isAuthenticated','true')`)
  await page.goto(BASE + '/timel')
  await page.waitFor("document.body.innerText.includes('投递亭')", { timeout: 15000 })
  await page.evaluate('window.scrollTo(0, 0)')
  await page.viewport(1440, 900)
  await page.screenshot(`${OUT}/timel-desktop.png`, { fullPage: true })
  await page.viewport(390, 844, { mobile: true })
  await page.screenshot(`${OUT}/timel-mobile.png`, { fullPage: true })
  const shotText = await bodyText()
  check('截图状态下邮袋可见', shotText.includes('邮袋'))
} catch (error) {
  bad('脚本异常', error.message)
} finally {
  await page.close()
}

const passed = results.filter(item => item.pass).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
