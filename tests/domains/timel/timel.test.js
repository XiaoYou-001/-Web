import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ADDRESS_FIELDS, MAX_BODY, MAX_HORIZON_DAYS, LETTER_STATUS, DELIVERY_HOUR,
  printMark, openInstant, deliveryDayOf, buildLetter, normalizeDraft, serialOf,
  checkDeliveryDay, horizonOptions, letterState, sortLetters, groupLetters,
  coverLines, excerpt, isoDay
} from '../../../src/domains/timel/timel.js'
import {
  branchByMinute, branchWindow, ankingOfMinute, weekdayOfDate, ganzhiYear,
  timeOfDayLabel, formatOffset, dayFromNow
} from '../../../src/domains/timel/timeCodes.js'
import {
  TIME_ZONES, findTimeZone, decodePostmark, postmarkGap, formatGap, safeInstantInZone
} from '../../../src/domains/timel/postmark.js'

/** 上海当地某天的某个钟点，换算成对应的 UTC 时间戳。 */
const shanghai = (y, m, d, hh = 0, mm = 0) => Date.UTC(y, m - 1, d, hh, mm) - 8 * 3600000

test('a stamp records the local clock face of the chosen zone', () => {
  const mark = printMark(shanghai(2026, 8, 15, 13, 18), 'Asia/Shanghai')
  assert.equal(mark.civilDay, '2026-08-15')
  assert.equal(mark.clock, '13:18')
  assert.equal(mark.minuteOfDay, 13 * 60 + 18)
  assert.equal(mark.branch, '未')
  assert.equal(mark.branchWindow, '13:00–14:59')
  assert.equal(mark.branchStart, 13)
  assert.equal(mark.anking, 'ANK-200')
  assert.equal(mark.ankingNumber, 200)
  assert.equal(mark.weekday, '周六')
  assert.equal(mark.timeOfDay, '下午')
  assert.equal(mark.ganzhi, '丙午年')
  assert.equal(mark.animal, '马')
  assert.equal(mark.offset, 'UTC+08')

  // 同一个瞬间换一个时区，钟面跟着当地走
  const same = shanghai(2026, 8, 15, 13, 18)
  assert.equal(printMark(same, 'Asia/Tokyo').clock, '14:18')
  assert.equal(printMark(same, 'America/New_York').clock, '01:18')
  assert.equal(printMark(same, 'America/New_York').civilDay, '2026-08-15')
  assert.equal(printMark(same, 'America/New_York').offset, 'UTC-04', '夏令时')
  assert.equal(printMark(shanghai(2026, 12, 15, 13, 18), 'America/New_York').offset, 'UTC-05', '标准时')
  // 偏东的时区可能把同一瞬间印到第二天
  assert.equal(printMark(shanghai(2026, 8, 15, 23, 30), 'Australia/Sydney').civilDay, '2026-08-16')
})

test('an invalid timestamp is rejected instead of producing a broken envelope', () => {
  assert.throws(() => printMark(Number.NaN, 'Asia/Shanghai'), /时间戳无效/)
  assert.throws(() => printMark(undefined, 'Asia/Shanghai'), /时间戳无效/)
})

test('branch boundaries follow the traditional 23:00 split', () => {
  assert.equal(branchByMinute(23 * 60), '子')
  assert.equal(branchByMinute(23 * 60 + 59), '子')
  assert.equal(branchByMinute(0), '子')
  assert.equal(branchByMinute(59), '子')
  assert.equal(branchByMinute(60), '丑')
  assert.equal(branchByMinute(13 * 60), '未')
  assert.equal(branchByMinute(21 * 60), '亥')
  assert.equal(branchByMinute(1439), '子', '23:59 仍属子时')
  assert.equal(branchWindow('子'), '23:00–00:59')
  assert.equal(branchWindow('未'), '13:00–14:59')
  assert.equal(branchWindow('亥'), '21:00–22:59')
  assert.equal(branchWindow('甲'), '')
  assert.throws(() => branchByMinute(1440), RangeError)
  assert.throws(() => branchByMinute(-1), RangeError)
  assert.throws(() => branchByMinute(12.5), RangeError)
})

test('every branch is reachable and covers exactly two hours', () => {
  const seen = new Set()
  for (let minute = 0; minute < 1440; minute++) {
    const branch = branchByMinute(minute)
    seen.add(branch)
    const [start, end] = branchWindow(branch).split('–').map(clock => Number(clock.slice(0, 2)))
    const hour = Math.floor(minute / 60)
    const inWindow = start < end ? hour >= start && hour <= end : hour >= start || hour <= end
    assert.ok(inWindow, `${minute} 分钟落在 ${branch} 时（${branchWindow(branch)}）之外`)
  }
  assert.equal(seen.size, 12, '十二地支都会被用到')
})

test('the day serial advances one step every four minutes', () => {
  assert.equal(ankingOfMinute(0), 'ANK-001')
  assert.equal(ankingOfMinute(3), 'ANK-001')
  assert.equal(ankingOfMinute(4), 'ANK-002')
  assert.equal(ankingOfMinute(13 * 60 + 18), 'ANK-200')
  assert.equal(ankingOfMinute(1439), 'ANK-360')
  assert.throws(() => ankingOfMinute(1440), RangeError)
})

test('the sexagenary year switches at the start of spring', () => {
  assert.equal(ganzhiYear(2026, 7, 15).text, '丙午年')
  assert.equal(ganzhiYear(2026, 7, 15).animal, '马')
  assert.equal(ganzhiYear(2026, 1, 1).text, '乙巳年', '立春前的公历年初仍属上一年')
  assert.equal(ganzhiYear(2026, 1, 4).text, '丙午年')
  assert.equal(ganzhiYear(2025, 0, 1).text, '甲辰年')
})

test('weekdays and time-of-day wording match the civil calendar', () => {
  assert.equal(weekdayOfDate(Date.UTC(2026, 7, 15)), '周六')
  assert.equal(weekdayOfDate(Date.UTC(2026, 7, 17)), '周一')
  assert.equal(timeOfDayLabel(6 * 60), '清晨')
  assert.equal(timeOfDayLabel(12 * 60), '午后')
  assert.equal(timeOfDayLabel(18 * 60), '傍晚')
  assert.equal(timeOfDayLabel(2 * 60), '深夜')
  assert.equal(timeOfDayLabel(23 * 60), '深夜')
  assert.equal(formatOffset(480), 'UTC+08')
  assert.equal(formatOffset(-300), 'UTC-05')
  assert.equal(formatOffset(0), 'UTC+00')
  assert.equal(formatOffset(90), 'UTC+01:30')
})

test('a letter opens at local noon of its delivery day, in any zone', () => {
  const day = dayFromNow(30)
  assert.equal(deliveryDayOf(day), isoDay(day))
  const noon = day => day + DELIVERY_HOUR * 3600000
  // 上海正午 = UTC 04:00（日界线是 UTC 零点，所以就是当天 04:00）
  assert.equal(openInstant(day, 'Asia/Shanghai'), day + 4 * 3600000)
  // 纽约夏令时（-04:00）正午 = UTC 16:00；冬令时（-05:00）正午 = UTC 17:00
  const summer = Date.UTC(2026, 6, 20)
  const winter = Date.UTC(2026, 0, 20)
  assert.equal(openInstant(summer, 'America/New_York'), summer + 16 * 3600000)
  assert.equal(openInstant(winter, 'America/New_York'), winter + 17 * 3600000)
  // 伦敦夏令时正午 = UTC 11:00，标准时正午 = UTC 12:00
  assert.equal(openInstant(summer, 'Europe/London'), summer + 11 * 3600000)
  assert.equal(openInstant(winter, 'Europe/London'), winter + 12 * 3600000)
  // 悉尼夏令时正午 = UTC 01:00
  assert.equal(openInstant(Date.UTC(2027, 0, 2), 'Australia/Sydney'), Date.UTC(2027, 0, 2, 1))
  // 化验：按当地读数取回，正是 12:00
  for (const zone of TIME_ZONES.map(item => item.id)) {
    for (const stamp of [summer, winter, day]) {
      const local = safeInstantInZone(new Date(openInstant(stamp, zone)), zone)
      assert.equal(local.hour, DELIVERY_HOUR, `${zone} 的开启钟点应为 12 点`)
      assert.equal(local.minute, 0)
    }
  }
  assert.ok(noon(summer))
})

test('an envelope is sealed until its opening instant and readable afterwards', () => {
  const day = dayFromNow(3)
  const base = { dayUtc: day, zone: 'Asia/Shanghai', openedAt: null }
  const openAt = openInstant(day, 'Asia/Shanghai')

  const sealed = letterState(base, openAt - 1)
  assert.equal(sealed.status, 'sealed')
  assert.equal(sealed.label, LETTER_STATUS.sealed)
  assert.equal(sealed.openAt, openAt)
  assert.equal(sealed.dayUntil, 1)

  assert.equal(letterState(base, openAt).status, 'ready', '正好 12:00 起可拆')
  assert.equal(letterState(base, openAt + 86400000).status, 'ready', '开了的信永远可再读')
  assert.equal(letterState({ ...base, openedAt: 1 }, openAt).status, 'ready', '打开过不影响状态')
  assert.equal(letterState(null).status, 'sealed')
  assert.equal(letterState({ dayUtc: 1 }).status, 'sealed', '缺少时区的残缺记录不会被当成可读')
})

test('the inbox groups letters into sealed and ready buckets', () => {
  // 「现在」与 dayFromNow 共用同一基准，避免测试恰好跑到日界线时抖动
  const now = dayFromNow(0) + 9 * 3600000
  const make = (dayOffset, openedAt = null, id = `id-${dayOffset}-${openedAt ?? 'x'}`) => ({
    id, entryAt: now, dayUtc: dayFromNow(dayOffset), zone: 'Asia/Shanghai', openedAt
  })
  const buckets = groupLetters([make(9), make(2, now), make(0), make(-2), make(170, null, 'later')], now)
  assert.equal(buckets.sealed.length, 3, '第 9 天与第 170 天的信还在封存')
  assert.equal(buckets.ready.length, 2, '今天与过去的信都已可开启')
  assert.equal(buckets.total, 5)
  assert.equal(buckets.unread, 2, '两封已可开启的信还没读过')
  assert.ok(buckets.ready.every(letter => letter.id !== 'later'))
  assert.deepEqual(groupLetters(null, now), { sealed: [], ready: [], unread: 0, total: 0 })
})

test('letters are sorted newest first', () => {
  const sorted = sortLetters([
    { id: 'b', entryAt: 100 }, { id: 'a', entryAt: 300 }, { id: 'c', entryAt: 100 }
  ])
  assert.deepEqual(sorted.map(letter => letter.id), ['a', 'c', 'b'])
  assert.deepEqual(sortLetters(undefined), [])
})

test('drafts are trimmed, validated and capped', () => {
  const dayUtc = dayFromNow(7)
  const draft = normalizeDraft({
    zone: 'Asia/Shanghai', to: '  三年后的我 ', place: ' 大理 ', weather: '', scent: '茶香',
    body: '  今天雨刚停。  ', dayUtc
  })
  assert.equal(draft.address.to, '三年后的我')
  assert.equal(draft.address.place, '大理')
  assert.equal(draft.address.weather, '')
  assert.equal(draft.address.scent, '茶香')
  assert.equal(draft.body, '今天雨刚停。')
  assert.equal(draft.dayUtc, dayUtc)

  assert.throws(() => normalizeDraft({ ...draft, to: '  ' }), /寄给谁/)
  const keepTo = { zone: draft.zone, to: draft.address.to, dayUtc: draft.dayUtc }
  assert.throws(() => normalizeDraft({ ...keepTo, body: '   ' }), /信纸还是空的/)
  assert.throws(() => normalizeDraft({ ...keepTo, body: undefined }), /信纸还是空的/)
  assert.throws(() => normalizeDraft({ ...keepTo, body: '有字', zone: '' }), /投递时区/)
  assert.throws(() => normalizeDraft({ ...keepTo, body: '有字', dayUtc: '2026-09-01' }), /有效的投递日期/)
  assert.throws(() => normalizeDraft(null), /寄给谁/)

  const long = normalizeDraft({ ...draft, body: '信'.repeat(MAX_BODY + 50), to: '名'.repeat(80) })
  assert.equal(long.body.length, MAX_BODY)
  assert.equal(long.address.to.length, ADDRESS_FIELDS[0].max)
})

test('delivery days must be tomorrow or later, within one year', () => {
  assert.equal(checkDeliveryDay(dayFromNow(1)), dayFromNow(1))
  assert.equal(checkDeliveryDay(dayFromNow(MAX_HORIZON_DAYS)), dayFromNow(MAX_HORIZON_DAYS))
  assert.throws(() => checkDeliveryDay(dayFromNow(0)), /明天及以后/)
  assert.throws(() => checkDeliveryDay(dayFromNow(-1)), /明天及以后/)
  assert.throws(() => checkDeliveryDay(dayFromNow(MAX_HORIZON_DAYS + 1)), /最多只能寄到/)
  assert.throws(() => checkDeliveryDay(Number.NaN), /有效的投递日期/)
  assert.throws(() => checkDeliveryDay('2026-09-01'), /有效的投递日期/)

  const presets = horizonOptions()
  assert.deepEqual(presets.map(option => option.days), [1, 3, 7, 30, 100, 365])
  assert.equal(presets[0].label, '1 天后')
  assert.equal(presets[0].isoDay, isoDay(dayFromNow(1)))
  assert.ok(presets.every(option => checkDeliveryDay(option.dayUtc) === option.dayUtc))
})

test('serial numbers are readable and never empty', () => {
  assert.equal(serialOf(1), 'TM-001')
  assert.equal(serialOf(42), 'TM-042')
  assert.equal(serialOf(0), 'TM-001')
  assert.equal(serialOf(undefined), 'TM-001')
})

test('the envelope cover shows four address lines in order', () => {
  const lines = coverLines({ address: { to: '未来的我', place: '大理', weather: '雨刚停', scent: '茶香' } })
  assert.deepEqual(lines.map(line => line.key), ['to', 'place', 'weather', 'scent'])
  assert.deepEqual(lines.map(line => line.value), ['未来的我', '大理', '雨刚停', '茶香'])
  assert.deepEqual(coverLines(null).map(line => line.value), ['', '', '', ''])
})

test('the excerpt collapses whitespace and truncates long bodies', () => {
  assert.equal(excerpt('  今天\n\n 去看了湖 '), '今天 去看了湖')
  assert.equal(excerpt('一二三四五六', 4), '一二三四…')
  assert.equal(excerpt('一二三', 10), '一二三')
  assert.equal(excerpt(null), '')
  assert.equal(excerpt('字'.repeat(80)).length, 61)
})

test('a stored letter keeps its stamp and opening instant together', () => {
  const entryAt = shanghai(2026, 8, 15, 22, 30)
  const draft = normalizeDraft({
    zone: 'Asia/Shanghai', to: '明年的我', body: '秋天到了', dayUtc: dayFromNow(100)
  })
  const letter = buildLetter(draft, printMark(entryAt, draft.zone), 'id-1', 'TM-001', entryAt)
  assert.equal(letter.id, 'id-1')
  assert.equal(letter.serial, 'TM-001')
  assert.equal(letter.entryAt, entryAt)
  assert.equal(letter.openAt, openInstant(draft.dayUtc, draft.zone))
  assert.equal(letter.openedAt, null)
  assert.equal(letter.mark.clock, '22:30')
  assert.equal(letter.mark.branch, '亥')
  assert.deepEqual(letter.address, draft.address)
  // 印戳是快照：之后再改原始对象也不会影响已封存的信
  const source = printMark(entryAt, 'Asia/Shanghai')
  const snapshot = buildLetter(draft, source, 'id-2', 'TM-002', entryAt)
  source.clock = '99:99'
  assert.equal(snapshot.mark.clock, '22:30')
})

test('stamps decode back into a clock, a branch and a day serial', () => {
  const decoded = decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 13 * 60 + 20, weekday: '周四' })
  assert.equal(decoded.clock, '13:20')
  assert.equal(decoded.branch, '未')
  assert.equal(decoded.branchWindow, '13:00–14:59')
  assert.equal(decoded.branchLabel, '午后')
  assert.equal(decoded.anking, 'ANK-201')
  assert.equal(decoded.timeOfDay, '下午')
  assert.equal(decoded.weekday, '周四')
  assert.equal(decoded.zone.id, 'Asia/Shanghai')

  const unknownWeekday = decodePostmark({ zone: 'Asia/Tokyo', minuteOfDay: 0 })
  assert.equal(unknownWeekday.weekday, '')
  assert.equal(unknownWeekday.branch, '子')
  assert.equal(unknownWeekday.clock, '00:00')

  assert.throws(() => decodePostmark({ zone: 'Mars/Olympus', minuteOfDay: 0 }), /未知的时区/)
  assert.throws(() => decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 1440 }), /日内分钟超出范围/)
  assert.throws(() => decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 12.5 }), /日内分钟超出范围/)
  assert.throws(() => decodePostmark(null), /未知的时区/)
})

test('the gap between two stamps is readable and wraps around midnight', () => {
  const a = decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 8 * 60 })
  const b = decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 13 * 60 + 20 })
  assert.equal(postmarkGap(a, b), 320)
  assert.equal(formatGap(320), '早 5 小时 20 分')
  assert.equal(formatGap(60), '早 1 小时')
  assert.equal(formatGap(-35), '晚 35 分')
  assert.equal(formatGap(0), '同一钟面')
  assert.equal(formatGap(null), '')
  const late = decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 23 * 60 + 30 })
  const early = decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 30 })
  assert.equal(postmarkGap(late, early), 60, '跨过零点按最近的距离算')
  assert.equal(postmarkGap(early, late), -60, '反向同理')
  assert.equal(postmarkGap(null, early), null)
  assert.equal(postmarkGap(decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 0 }), decodePostmark({ zone: 'Asia/Shanghai', minuteOfDay: 720 })), 720)
})

test('the zone whitelist is small, unique and every entry really works', () => {
  assert.ok(TIME_ZONES.length >= 6)
  const ids = TIME_ZONES.map(zone => zone.id)
  assert.equal(new Set(ids).size, ids.length, '时区 ID 不得重复')
  for (const zone of TIME_ZONES) {
    assert.ok(zone.city && zone.label)
    const mark = printMark(Date.UTC(2026, 7, 15, 5, 18), zone.id)
    assert.match(mark.clock, /^\d{2}:\d{2}$/)
    assert.match(mark.offset, /^UTC[+-]\d{2}(:\d{2})?$/)
    assert.ok(mark.branch.length === 1)
  }
  assert.equal(findTimeZone('Asia/Shanghai').city, '北京 / 上海')
  assert.equal(findTimeZone('Asia/Nowhere'), null)
})

test('an unknown zone falls back instead of crashing the page', () => {
  const mark = printMark(Date.UTC(2026, 7, 15, 5, 18), 'Asia/Nowhere')
  assert.equal(mark.clock, '13:18', '未知时区按中国时间印，但保留请求的时区 id')
  assert.equal(mark.zone, 'Asia/Nowhere')
  assert.equal(safeInstantInZone(new Date(0), 'Asia/Nowhere').hour, 8)
})
