import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { loginUser, logout, registerUser } from '../../../src/services/authService.js'
import {
  readLetters, sendLetter, openLetter, removeLetter, summarizeLetters,
  timelKey, emptyLetters, MAX_LETTERS, TIMEL_PREFIX
} from '../../../src/domains/timel/timelService.js'
import { printMark, openInstant, isoDay } from '../../../src/domains/timel/timel.js'
import { dayFromNow } from '../../../src/domains/timel/timeCodes.js'

let storage, ownerA
const originalStorage = globalThis.localStorage

/** 一封可以直接投递的信；mark 用真实的印戳函数生成。 */
function draft(overrides = {}) {
  const entryAt = Date.now()
  return {
    zone: 'Asia/Shanghai',
    to: '三年后的我',
    place: '大理古城',
    weather: '雨刚停',
    scent: '茶香',
    body: '今天在洱海边坐了很久。',
    dayUtc: dayFromNow(7),
    entryAt,
    mark: printMark(entryAt, 'Asia/Shanghai'),
    ...overrides
  }
}

beforeEach(() => {
  storage = new Map()
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  }
  ownerA = registerUser('13800138000', 'test-pass').user.id
  loginUser('13800138000', 'test-pass')
})
afterEach(() => { globalThis.localStorage = originalStorage })

test('a letter is sealed into its own storage key and can be read back', () => {
  const saved = sendLetter(draft())
  assert.ok(saved.id)
  assert.equal(saved.serial, 'TM-001')
  assert.equal(saved.openedAt, null)
  assert.equal(saved.address.to, '三年后的我')
  assert.equal(saved.dayUtc, dayFromNow(7))
  assert.equal(saved.openAt, openInstant(dayFromNow(7), 'Asia/Shanghai'))
  assert.equal(saved.mark.anking.match(/^ANK-\d{3}$/)[0], saved.mark.anking)

  assert.ok(timelKey(ownerA).startsWith(TIMEL_PREFIX))
  assert.ok(storage.has(timelKey(ownerA)), '写入独立的 timel:v1 键')
  assert.deepEqual([...storage.keys()].filter(key => key.startsWith(TIMEL_PREFIX)), [timelKey(ownerA)], '只写自己的时序信笺键')
  assert.ok(![...storage.keys()].some(key => key.startsWith('travel_data') || key.startsWith('soundprint')), '不碰 travel_data / soundprint')

  const restored = readLetters()
  assert.equal(restored.version, 1)
  assert.equal(restored.ownerId, ownerA)
  assert.equal(restored.letters.length, 1)
  assert.equal(restored.letters[0].id, saved.id)
  assert.deepEqual(restored.letters[0].address, saved.address)
  assert.deepEqual(restored.letters[0].mark, saved.mark)
})

test('letters need a session and never leak across accounts', () => {
  sendLetter(draft())
  assert.equal(readLetters().letters.length, 1)

  logout()
  assert.deepEqual(readLetters(), emptyLetters(), '未登录时读到空邮袋，而不是别人的信')
  assert.throws(() => sendLetter(draft()), /请先登录后再/)

  registerUser('13900139000', 'test-pass')
  loginUser('13900139000', 'test-pass')
  assert.deepEqual(readLetters().letters, [], '另一个账号看不到别人的信')
  assert.throws(() => sendLetter(draft(), ownerA), /账号已切换/, '旧页面的写入会被拒绝')

  loginUser('13800138000', 'test-pass')
  assert.equal(readLetters().letters.length, 1, '切回原账号后信件还在')
})

test('a sealed letter refuses to open before its instant and opens exactly at noon', () => {
  const saved = sendLetter(draft())
  const openAt = saved.openAt
  assert.throws(() => openLetter(saved.id, openAt - 1), /还没到开启的/)
  assert.equal(readLetters().letters[0].openedAt, null, '被拒绝的开启不会留下痕迹')

  const opened = openLetter(saved.id, openAt)
  assert.equal(opened.openedAt, openAt)
  assert.equal(readLetters().letters[0].openedAt, openAt, '首次打开时间被记下来')

  const second = openLetter(saved.id, openAt + 60000)
  assert.equal(second.openedAt, openAt, '再读一遍不覆盖首次打开时间')
  assert.throws(() => openLetter('missing-id', openAt), /已不存在/)
})

test('removing a letter deletes only that one and reports missing ids', () => {
  const first = sendLetter(draft({ to: '第一封' }))
  const second = sendLetter(draft({ to: '第二封' }))
  assert.equal(removeLetter(first.id), true)
  const rest = readLetters().letters
  assert.equal(rest.length, 1)
  assert.equal(rest[0].id, second.id)
  assert.throws(() => removeLetter(first.id), /已不存在/)
})

test('stored letters are capped and keep the newest entries first', () => {
  sendLetter(draft({ to: '最早的一封' }))
  for (let i = 0; i < MAX_LETTERS + 3; i++) {
    sendLetter(draft({ to: `第 ${i} 封`, entryAt: Date.now() + i }))
  }
  const letters = readLetters().letters
  assert.equal(letters.length, MAX_LETTERS)
  assert.equal(letters[0].address.to, `第 ${MAX_LETTERS + 2} 封`)
  assert.ok(!letters.some(letter => letter.address.to === '最早的一封'), '超出上限的旧信会被淘汰')
})

test('invalid drafts are rejected without writing anything', () => {
  assert.throws(() => sendLetter(draft({ to: '   ' })), /寄给谁/)
  assert.throws(() => sendLetter(draft({ body: '' })), /信纸还是空的/)
  assert.throws(() => sendLetter(draft({ dayUtc: dayFromNow(0) })), /明天及以后/)
  assert.throws(() => sendLetter(draft({ dayUtc: dayFromNow(400) })), /最多只能寄到/)
  assert.throws(() => sendLetter(draft({ mark: null })), /印戳/)
  assert.throws(() => sendLetter(null), /寄给谁/)
  assert.equal(readLetters().letters.length, 0, '被拒绝的投递不会留下半封信')
})

test('corrupted storage is reported and never overwritten', () => {
  storage.set(timelKey(ownerA), '{ 不是 JSON')
  assert.throws(() => readLetters(), /无法读取/)
  assert.throws(() => sendLetter(draft()), /无法读取/)
  assert.equal(storage.get(timelKey(ownerA)), '{ 不是 JSON', '原始记录必须保留')

  storage.set(timelKey(ownerA), JSON.stringify({ version: 2, ownerId: ownerA, letters: [] }))
  assert.throws(() => readLetters(), /格式异常/)

  storage.set(timelKey(ownerA), JSON.stringify({ version: 1, ownerId: ownerA, letters: [{ id: 'x' }] }))
  assert.throws(() => readLetters(), /格式异常/, '残缺的信件不会被当成正常数据')
})

test('a write failure surfaces as an error instead of a false success', () => {
  globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError') }
  assert.throws(() => sendLetter(draft()), /保存时序信笺失败/)
})

test('summarize counts sealed and ready letters per account', () => {
  const now = dayFromNow(0) + 9 * 3600000
  const letters = [
    { dayUtc: dayFromNow(9), zone: 'Asia/Shanghai', openedAt: null },
    { dayUtc: dayFromNow(0), zone: 'Asia/Shanghai', openedAt: null },
    { dayUtc: dayFromNow(-1), zone: 'Asia/Shanghai', openedAt: now }
  ]
  assert.deepEqual(summarizeLetters(letters, now), { sealed: 1, ready: 2, unread: 1 })
  assert.deepEqual(summarizeLetters([], now), { sealed: 0, ready: 0, unread: 0 })
  assert.deepEqual(summarizeLetters(null, now), { sealed: 0, ready: 0, unread: 0 })
})

test('readLetters accepts the current account id explicitly', () => {
  sendLetter(draft())
  assert.equal(readLetters(ownerA).letters.length, 1)
  // 传了别人的账号 ID 时读到空邮袋，而不是报错或泄露数据
  assert.deepEqual(readLetters('someone-else'), emptyLetters())
  assert.throws(() => sendLetter(draft(), 'someone-else'), /账号已切换/)
  assert.ok(isoDay(dayFromNow(1)))
})
