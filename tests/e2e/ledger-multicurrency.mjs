// 多币种记账：外币录入、缺汇率提示、手工汇率、折算显示与换币种必须重填金额。
import { launch, sleep } from './cdp.mjs'
import { BASE, OUT, registerAndLogin, createTravel, openTravel, clickText } from './helpers.mjs'

const stamp = String(Date.now()).slice(-8)
const phone = '137' + stamp
const results = []
const ok = (name, extra = '') => { results.push({ name, pass: true, extra }); console.log('PASS', name, extra) }
const bad = (name, extra = '') => { results.push({ name, pass: false, extra }); console.log('FAIL', name, extra) }

const page = await launch({ port: 9226 })
const runtimeErrors = []
page.on('Runtime.exceptionThrown', p => runtimeErrors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text))

const ADD_FORM = '.ledger .expense-form:not(.edit-form)'

async function fillField(scopeSel, labelText, value) {
  const res = await page.evaluate(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSel)})
    if (!scope) return 'NO_SCOPE'
    const label = [...scope.querySelectorAll('label')].find(l => (l.textContent || '').trim().startsWith(${JSON.stringify(labelText)}))
    if (!label) return 'NO_LABEL:' + [...scope.querySelectorAll('label')].map(l => (l.textContent || '').trim().slice(0, 8)).join(',')
    const el = label.querySelector('input, select, textarea')
    if (!el) return 'NO_FIELD'
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : (el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype)
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return 'OK'
  })()`)
  if (res !== 'OK') throw new Error(`fillField(${labelText}): ${res}`)
}

async function selectByText(scopeSel, labelText, optionText) {
  const res = await page.evaluate(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSel)})
    if (!scope) return 'NO_SCOPE'
    const label = [...scope.querySelectorAll('label')].find(l => (l.textContent || '').trim().startsWith(${JSON.stringify(labelText)}))
    if (!label) return 'NO_LABEL'
    const sel = label.querySelector('select')
    if (!sel) return 'NO_SELECT'
    const option = [...sel.options].find(o => o.textContent.trim() === ${JSON.stringify(optionText)})
    if (!option) return 'NO_OPTION'
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, option.value)
    sel.dispatchEvent(new Event('input', { bubbles: true }))
    sel.dispatchEvent(new Event('change', { bubbles: true }))
    return sel.value
  })()`)
  if (String(res).startsWith('NO_')) throw new Error(`selectByText(${labelText}->${optionText}): ${res}`)
}

async function clearNotices() {
  await page.evaluate("document.querySelectorAll('.feedback-notice button[aria-label=\"关闭提示\"]').forEach(b => b.click())")
  await sleep(120)
}
const feedbackText = () => page.evaluate("([...document.querySelectorAll('.feedback-notice')].map(n => n.innerText).join(' | '))")
const ledgerText = () => page.evaluate("document.querySelector('.ledger').innerText")

async function addMember(name) {
  await page.fill('.ledger input[aria-label="同行人名称"]', name)
  await clickText(page, '.ledger .block form.row button', '添加同行人')
  await sleep(250)
}

async function addExpense({ title, currency, amount, payer, participants }) {
  await clearNotices()
  await fillField(ADD_FORM, '名称', title)
  await selectByText(ADD_FORM, '币种', currency)
  await sleep(150)
  await fillField(ADD_FORM, '金额', amount)
  if (payer) await selectByText(ADD_FORM, '付款人', payer)
  await page.evaluate(`(() => {
    const form = document.querySelector(${JSON.stringify(ADD_FORM)})
    for (const label of form.querySelectorAll('label.check')) {
      const name = label.textContent.trim().split('\\n')[0]
      const box = label.querySelector('input[type=checkbox]')
      const want = ${JSON.stringify(participants)}.includes(name)
      if (box.checked !== want) box.click()
    }
  })()`)
  await sleep(150)
  await page.evaluate(`document.querySelector(${JSON.stringify(ADD_FORM)}).querySelector('button[type=submit]').click()`)
  await sleep(400)
}

try {
  await registerAndLogin(page, { phone })
  const travelId = await createTravel(page, { title: '多币种账本', startDate: '2026-12-10', endDate: '2026-12-12', persons: 2, budget: 5000 })
  await openTravel(page, travelId)
  await page.waitFor("!!document.querySelector('.ledger summary')", { timeout: 8000 })
  await page.evaluate("document.querySelector('.ledger').open = true")
  await sleep(300)
  for (const name of ['小林', '小陈']) await addMember(name)
  ok('准备同行人')

  // 币种下拉默认是基准币种人民币，外币在下拉里可选。
  const defaultCurrency = await page.evaluate(`(() => {
    const label = [...document.querySelectorAll('${ADD_FORM} label')].find(l => l.textContent.trim().startsWith('币种'))
    const sel = label && label.querySelector('select')
    return sel ? sel.value + '|' + sel.options[0].textContent.trim() : 'NONE'
  })()`)
  if (defaultCurrency.startsWith('CNY|人民币')) ok('币种默认基准币种', defaultCurrency); else bad('币种默认基准币种', defaultCurrency)

  const amountPlaceholderCny = await page.evaluate(`(() => {
    const label = [...document.querySelectorAll('${ADD_FORM} label')].find(l => l.textContent.trim().startsWith('金额'))
    return label ? label.querySelector('input').getAttribute('placeholder') : 'NONE'
  })()`)
  if (amountPlaceholderCny === '0.00') ok('人民币金额提示两位小数', amountPlaceholderCny); else bad('人民币金额提示两位小数', amountPlaceholderCny)

  // 日元不接受小数：前端就要拦住，不悄悄四舍五入。
  await addExpense({ title: '不合法日元', currency: '日元（JPY）', amount: '1500.5', payer: '小林', participants: ['小林', '小陈'] })
  const yenDecimals = await feedbackText()
  if (yenDecimals.includes('该币种金额需为整数')) ok('日元拒绝小数金额', yenDecimals); else bad('日元拒绝小数金额', yenDecimals)

  const yenPlaceholder = await page.evaluate(`(() => {
    const label = [...document.querySelectorAll('${ADD_FORM} label')].find(l => l.textContent.trim().startsWith('金额'))
    return label ? label.querySelector('input').getAttribute('placeholder') + '|' + label.textContent.trim() : 'NONE'
  })()`)
  if (yenPlaceholder.startsWith('0|') && yenPlaceholder.includes('JPY')) ok('切换到日元后金额提示与单位同步', yenPlaceholder); else bad('切换到日元后金额提示与单位同步', yenPlaceholder)

  // 记入一笔日元支出：缺汇率时不计入合计，并明确提示。
  await addExpense({ title: '拉面', currency: '日元（JPY）', amount: '1500', payer: '小林', participants: ['小林', '小陈'] })
  const noRateText = await ledgerText()
  if (noRateText.includes('JP¥1500')) ok('外币金额按原币显示', 'JP¥1500'); else bad('外币金额按原币显示', noRateText.slice(0, 400))
  if (noRateText.includes('未计入余额：缺少 JPY → CNY 汇率')) ok('缺汇率时明确提示未计入', 'JPY'); else bad('缺汇率时明确提示未计入', noRateText.slice(0, 600))
  const summaryBefore = await page.evaluate("document.querySelector('.ledger summary').innerText")
  if (summaryBefore.includes('JP¥1500') && summaryBefore.includes('¥0.00') === false) ok('摘要按币种分别汇总', summaryBefore.replace(/\n/g, ' ')); else bad('摘要按币种分别汇总', summaryBefore)
  const ratesSummary = await page.evaluate("document.querySelector('.ledger details.rates summary').innerText")
  if (ratesSummary.includes('0 个币种')) ok('汇率面板初始为空', ratesSummary); else bad('汇率面板初始为空', ratesSummary)

  // 填汇率 0.048：折算显示出现，缺汇率提示消失。
  await page.evaluate("document.querySelector('.ledger details.rates').open = true")
  await sleep(200)
  await selectByText('.ledger details.rates', '外币', '日元（JPY）')
  await page.fill('.ledger details.rates input[inputmode="decimal"]', '0.048')
  await clickText(page, '.ledger details.rates button', '保存汇率')
  await sleep(400)
  const withRate = await ledgerText()
  if (withRate.includes('≈ ¥72.00（按手工汇率折算）')) ok('填汇率后显示折算金额', '≈ ¥72.00'); else bad('填汇率后显示折算金额', withRate.slice(0, 800))
  if (!withRate.includes('未计入余额')) ok('填汇率后缺汇率提示消失'); else bad('填汇率后缺汇率提示消失')
  const ratesSummary2 = await page.evaluate("document.querySelector('.ledger details.rates summary').innerText")
  if (ratesSummary2.includes('1 个币种')) ok('汇率面板记录条数', ratesSummary2); else bad('汇率面板记录条数', ratesSummary2)

  const summaryAfter = await page.evaluate("document.querySelector('.ledger summary').innerText")
  if (/共 1 笔/.test(summaryAfter) && summaryAfter.includes('JP¥1500')) ok('摘要仍按原币汇总', summaryAfter.replace(/\n/g, ' ')); else bad('摘要仍按原币汇总', summaryAfter)

  // 余额表按基准币种：1500 円折 72 元，两人均摊各 36 元。
  const balanceTable = await page.evaluate("document.querySelector('.ledger table').innerText")
  if (balanceTable.includes('¥72.00') && balanceTable.includes('应收 ¥36.00')) ok('余额表按人民币折算', balanceTable.replace(/\n/g, ' ').slice(0, 160)); else bad('余额表按人民币折算', balanceTable.slice(0, 200))

  // 基准币种不能设汇率。
  await clearNotices()
  const baseOptions = await page.evaluate(`(() => {
    const label = [...document.querySelectorAll('.ledger details.rates label')].find(l => l.textContent.trim().startsWith('外币'))
    return [...label.querySelector('select').options].map(o => o.value).join(',')
  })()`)
  if (!baseOptions.split(',').includes('CNY')) ok('汇率面板不提供基准币种', baseOptions.slice(0, 60)); else bad('汇率面板不提供基准币种', baseOptions)

  // 换币种不能被当成「同一笔数字换了个单位」：金额必须清空重填。
  await page.evaluate(`(() => {
    const li = [...document.querySelectorAll('.ledger .expenses li')].find(el => el.innerText.includes('拉面'))
    ;[...li.querySelectorAll('button')].find(b => b.innerText.trim() === '修改').click()
  })()`)
  await sleep(300)
  await clearNotices()
  const clearedAmount = await page.evaluate(`(() => {
    const form = document.querySelector('.ledger .edit-form')
    if (!form) return 'NO_FORM'
    const label = [...form.querySelectorAll('label')].find(l => l.textContent.trim().startsWith('金额'))
    return label ? label.querySelector('input').value : 'NO_LABEL'
  })()`)
  if (clearedAmount === '1500') ok('编辑表单回填原币金额', clearedAmount); else bad('编辑表单回填原币金额', clearedAmount)
  await selectByText('.ledger .edit-form', '币种', '人民币（CNY）')
  await sleep(250)
  const afterSwitch = await page.evaluate(`(() => {
    const form = document.querySelector('.ledger .edit-form')
    const label = [...form.querySelectorAll('label')].find(l => l.textContent.trim().startsWith('金额'))
    const hint = [...form.querySelectorAll('p.muted')].map(p => p.innerText).find(t => t.includes('重新填写金额')) || ''
    return label.querySelector('input').value + '|' + label.textContent.trim() + '|' + hint
  })()`)
  if (afterSwitch.startsWith('|') && afterSwitch.includes('金额（CNY）') && afterSwitch.includes('重新填写金额')) ok('换币种后清空金额并提示重填', afterSwitch); else bad('换币种后清空金额并提示重填', afterSwitch)

  // 不填金额直接保存：浏览器的必填校验会拦下，不会把旧数字当成新币种金额。
  await page.evaluate("document.querySelector('.ledger .edit-form').querySelector('button[type=submit]').click()")
  await sleep(400)
  const blockedByForm = await page.evaluate(`(() => {
    const form = document.querySelector('.ledger .edit-form')
    if (!form) return 'FORM_GONE'
    const label = [...form.querySelectorAll('label')].find(l => l.textContent.trim().startsWith('金额'))
    return label.querySelector('input').validity.valid ? 'VALID' : 'INVALID'
  })()`)
  const stillYen = await page.evaluate("(() => { const li = [...document.querySelectorAll('.ledger .expenses li')].find(el => el.innerText.includes('拉面')); return li ? li.innerText : 'GONE' })()")
  if (blockedByForm === 'INVALID' && stillYen.includes('JP¥1500')) ok('换币种未填金额被拦下，原数据未变'); else bad('换币种未填金额被拦下，原数据未变', `${blockedByForm} :: ${stillYen.replace(/\n/g, ' ')}`)

  // 补填金额后可以正常保存。
  await page.evaluate(`(() => {
    const form = document.querySelector('.ledger .edit-form')
    const label = [...form.querySelectorAll('label')].find(l => l.textContent.trim().startsWith('金额'))
    const el = label.querySelector('input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '120.00')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(150)
  await page.evaluate("document.querySelector('.ledger .edit-form').querySelector('button[type=submit]').click()")
  await sleep(400)
  const afterEdit = await ledgerText()
  if (afterEdit.includes('¥120.00') && !afterEdit.includes('拉面') === false) ok('换币种并重填金额后保存', afterEdit.includes('¥120.00') ? '¥120.00' : ''); else bad('换币种并重填金额后保存', afterEdit.slice(0, 300))

  // 保存到旅行数据：金额仍是各币种最小单位整数，汇率与币种字段一起落盘。
  await clickText(page, 'button', '保存修改')
  await sleep(1200)
  const stored = await page.evaluate(`(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('travel_data:v1:'))
    const data = JSON.parse(localStorage.getItem(key))
    const route = (data.routes || []).find(r => String(r.id) === ${JSON.stringify(travelId)})
    if (!route || !route.ledger) return null
    return {
      currency: route.ledger.currency,
      rates: route.ledger.rates,
      expenses: route.ledger.expenses.map(e => ({ currency: e.currency, amountCents: e.amountCents, shareSum: Object.values(e.shares).reduce((a, b) => a + b, 0) }))
    }
  })()`)
  const storedOk = stored && stored.currency === 'CNY' && stored.rates && stored.rates.JPY
    && stored.expenses.every(e => e.amountCents === e.shareSum)
  if (storedOk) ok('币种与汇率写入旅行数据', JSON.stringify(stored)); else bad('币种与汇率写入旅行数据', JSON.stringify(stored))

  // 刷新后外币数据仍在，汇率不丢。
  await page.goto(`${BASE}/routes/${travelId}`)
  await page.waitFor("!!document.querySelector('.ledger summary')", { timeout: 8000 })
  await page.evaluate("document.querySelector('.ledger').open = true")
  await sleep(300)
  const restored = await page.evaluate("document.querySelector('.ledger details.rates summary').innerText")
  if (restored.includes('1 个币种')) ok('刷新后手工汇率仍保留', restored); else bad('刷新后手工汇率仍保留', restored)

  await page.viewport(390, 844, { mobile: true })
  await sleep(300)
  const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
  if (overflow <= 1) ok('390px 多币种账本无横向溢出', `overflow=${overflow}`); else bad('390px 多币种账本有横向溢出', `overflow=${overflow}`)
  await page.screenshot(OUT + '/ledger-multicurrency-mobile.png', { fullPage: true })
  await page.viewport(1440, 900)
  await sleep(300)
  await page.screenshot(OUT + '/ledger-multicurrency-desktop.png', { fullPage: true })
} catch (error) {
  bad('场景执行异常', error.message)
} finally {
  const pageErrors = await page.evaluate('(window.__e2eErrors||[]).slice(0,8)').catch(() => [])
  console.log('\nPAGE ERRORS:', JSON.stringify([...runtimeErrors, ...pageErrors].filter(e => !/favicon|ResizeObserver|Vue Devtools|Download the Vue/i.test(String(e))).slice(0, 10), null, 2))
  const failed = results.filter(r => !r.pass)
  console.log('\nSUMMARY')
  for (const row of results) console.log((row.pass ? 'PASS ' : 'FAIL ') + row.name + (row.extra ? ' :: ' + row.extra : ''))
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await page.close()
  process.exitCode = failed.length ? 1 : 0
}
