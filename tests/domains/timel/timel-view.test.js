import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { createViewState, loadView, renderView } from '../../helpers/vueView.js'
import { mockFeedback } from '../../helpers/feedback.js'
import { loginUser, logout, registerUser } from '../../../src/services/authService.js'
import { readLetters, timelKey } from '../../../src/domains/timel/timelService.js'
import { openInstant, printMark } from '../../../src/domains/timel/timel.js'
import { dayFromNow, isoDay } from '../../../src/domains/timel/timeCodes.js'

const TimeMail = await loadView('TimeMailView')

let notices, storage, ownerId
const originalStorage = globalThis.localStorage

beforeEach(t => {
  storage = new Map()
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  }
  ownerId = registerUser('13800138000', 'test-pass').user.id
  loginUser('13800138000', 'test-pass')
  setActivePinia(createPinia())
  notices = []
  mockFeedback(t, notices)
})
afterEach(() => { globalThis.localStorage = originalStorage })

/** 填好一封可以直接投递的信。 */
function fillForm(state, overrides = {}) {
  Object.assign(state.form, {
    zone: 'Asia/Shanghai',
    to: '三年后的我',
    place: '大理古城',
    weather: '雨刚停',
    scent: '茶香',
    body: '今天在洱海边坐了很久，风把云推得很快。',
    dayUtc: dayFromNow(7),
    ...overrides
  })
}

test('the page starts with an empty inbox and a live stamp board', async () => {
  const state = await createViewState(TimeMail)
  assert.equal(state.buckets.value.total, 0)
  assert.equal(state.buckets.value.sealed.length, 0)
  assert.equal(state.nextSerial.value, 'TM-001')
  assert.match(state.mark.value.clock, /^\d{2}:\d{2}$/)
  assert.ok(state.mark.value.branch)
  assert.match(state.mark.value.anking, /^ANK-\d{3}$/)
  assert.equal(state.zoneInfo.value.id, 'Asia/Shanghai')
  assert.equal(state.activeLetter.value, null)
})

test('the page renders its three panels and the decoder', async () => {
  const state = await createViewState(TimeMail)
  const html = await renderView(TimeMail, state)
  assert.match(html, /时序信笺/)
  assert.match(html, /投递亭/)
  assert.match(html, /信封正面/)
  assert.match(html, /邮袋/)
  assert.match(html, /逆向译码/)
  assert.match(html, /投入时光邮筒/)
  // 邮编引用的是「此刻」的印戳，而不是写死的示例
  assert.ok(html.includes(state.mark.value.anking))
})

test('投递 without an addressee or a body is refused with a field error', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state, { to: '', body: '' })
  state.submit()
  assert.equal(state.formError.to, '请先填写「寄给谁」')
  assert.equal(state.formError.body, '信纸还是空的，写上几句话再投递')
  assert.equal(readLetters().letters.length, 0)
  assert.equal(notices.length, 0, '未通过校验时不应提示成功')
})

test('投递 on a delivery day before tomorrow is refused', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state, { dayUtc: dayFromNow(0) })
  state.submit()
  assert.match(state.formError.day, /明天及以后/)
  assert.equal(readLetters().letters.length, 0)
})

test('a valid letter is sealed, listed as future and keeps its stamp', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state)
  state.submit()

  assert.equal(state.formError.to, '')
  assert.equal(state.formError.body, '')
  assert.equal(state.formError.other, '')
  assert.ok(notices.some(message => message.includes('信封已封好')), '提示里说清了什么时候能拆')

  const stored = readLetters().letters
  assert.equal(stored.length, 1)
  assert.equal(stored[0].address.to, '三年后的我')
  assert.equal(stored[0].dayUtc, dayFromNow(7))
  assert.equal(stored[0].openAt, openInstant(dayFromNow(7), 'Asia/Shanghai'))

  assert.equal(state.buckets.value.sealed.length, 1)
  assert.equal(state.buckets.value.ready.length, 0)
  assert.equal(state.buckets.value.sealed.length, 1)
  assert.equal(state.buckets.value.sealed[0].id, stored[0].id)
  assert.equal(state.form.body, '', '投递后清空信纸，避免重复寄出同一封')
  assert.equal(state.form.to, '三年后的我', '地址保留，方便再写一封')
  assert.equal(state.nextSerial.value, 'TM-002')
})

test('the topic is kept on this device only and can be cleared', async () => {
  const state = await createViewState(TimeMail)
  state.fillTopic('写给三个月后的我')
  assert.equal(state.form.topic, '写给三个月后的我')
  state.rememberTopic('写给三个月后的我')
  assert.equal(storage.get('timel:last-topic'), '写给三个月后的我')

  const reopened = await createViewState(TimeMail)
  reopened.restoreTopic()
  assert.equal(reopened.form.topic, '写给三个月后的我')

  reopened.clearTopic()
  assert.equal(reopened.form.topic, '')
  assert.equal(storage.has('timel:last-topic'), false)
})

test('a sealed letter cannot be opened early but is readable on its day', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state)
  state.submit()
  const letter = state.letters.value[0]

  state.open(letter)
  assert.equal(state.activeLetter.value, null, '未到开启时刻不会翻出信纸')
  assert.ok(notices.some(message => /还没到开启的/.test(message)), '提示里给出开启日期')
  assert.equal(readLetters().letters[0].openedAt, null)

  // 把「现在」推到投递日中午之后，同一封信用真实逻辑就能打开
  const openAt = openInstant(letter.dayUtc, letter.zone)
  state.nowTick.value = openAt + 1000
  assert.equal(state.buckets.value.ready.length, 1)
  state.open(letter)
  assert.equal(state.activeLetter.value?.id, letter.id)
  assert.equal(state.activeState.value.status, 'ready')
  assert.ok(readLetters().letters[0].openedAt >= openAt, '首次拆开被记录下来')
})

test('an opened letter can be closed and removed', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state)
  state.submit()
  const letter = state.letters.value[0]
  state.nowTick.value = openInstant(letter.dayUtc, letter.zone) + 1000
  state.open(letter)
  assert.equal(state.activeLetter.value?.id, letter.id)

  state.closeView()
  assert.equal(state.activeLetter.value, null)
  assert.equal(state.letters.value.length, 1)

  state.remove(state.letters.value[0])
  assert.equal(state.letters.value.length, 0)
  assert.equal(readLetters().letters.length, 0)
  assert.ok(notices.some(message => message.includes('已删除')))
})

test('switching accounts swaps the inbox instead of mixing letters', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state)
  state.submit()
  assert.equal(state.letters.value.length, 1)

  logout()
  registerUser('13900139000', 'test-pass')
  loginUser('13900139000', 'test-pass')
  state.load()
  assert.equal(state.letters.value.length, 0, '另一个账号的邮袋是空的')
  assert.match(notices.at(-1) ?? '', /./, '反馈通道仍在工作')

  loginUser('13800138000', 'test-pass')
  state.load()
  assert.equal(state.letters.value.length, 1, '切回原账号后信件恢复')
})

test('a corrupted store is reported on the page and left untouched', async () => {
  storage.set(timelKey(ownerId), '{ 坏掉的数据')
  const state = await createViewState(TimeMail)
  assert.equal(state.letters.value.length, 0)
  assert.match(state.storageError.value, /无法读取/)
  assert.equal(storage.get(timelKey(ownerId)), '{ 坏掉的数据', '原始记录必须保留')
})

test('the decoder reads a copied postmark back into a clock and a branch', async () => {
  const state = await createViewState(TimeMail)
  state.decodeInput.clock = '13:20'
  state.decodeInput.zone = 'Asia/Shanghai'
  state.decodeInput.weekday = '周四'
  assert.equal(state.decoded.value.clock, '13:20')
  assert.equal(state.decoded.value.branch, '未')
  assert.equal(state.decoded.value.anking, 'ANK-201')
  assert.equal(state.decoded.value.weekday, '周四')

  state.decodeInput.clock = '25:00'
  assert.equal(state.decoded.value, null, '非法钟点不给结果')
  state.decodeInput.clock = 'abc'
  assert.equal(state.decoded.value, null)
  state.decodeInput.clock = '08:05'
  assert.equal(state.decoded.value.clock, '08:05')
})

test('the zone picker re-imprints the envelope in the chosen city', async () => {
  const state = await createViewState(TimeMail)
  const before = state.mark.value.clock
  const zone = ['Asia/Tokyo', 'Europe/London', 'America/New_York'].find(id => printMark(state.nowTick.value, id).clock !== before)
  state.selectZone(zone)
  assert.equal(state.form.zone, zone)
  assert.equal(state.zoneInfo.value.id, zone)
  assert.equal(state.mark.value.clock, printMark(state.nowTick.value, zone).clock)
})

test('delivery presets apply a day and clear the day error', async () => {
  const state = await createViewState(TimeMail)
  state.formError.day = '投递日必须在明天及以后'
  const option = state.presets.find(item => item.days === 30)
  state.applyPreset(option)
  assert.equal(state.form.dayUtc, option.dayUtc)
  assert.equal(state.formError.day, '')
  assert.ok(state.deliveryHint.value.includes(isoDay(option.dayUtc)))
  assert.ok(state.deliveryHint.value.includes('12:00'))
})

test('the cover preview mirrors the four address lines as they are typed', async () => {
  const state = await createViewState(TimeMail)
  fillForm(state, { place: '', weather: '雨刚停' })
  const lines = state.coverPreview.value
  assert.deepEqual(lines.map(line => line.key), ['to', 'place', 'weather', 'scent'])
  assert.equal(lines[0].value, '三年后的我')
  assert.equal(lines[1].value, '')
  assert.equal(lines[2].value, '雨刚停')
})
