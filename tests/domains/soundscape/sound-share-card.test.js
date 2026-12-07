import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CARD_WIDTH,
  CARD_HEIGHT,
  CARD_MIN_HEIGHT,
  CARD_BRAND,
  cardFont,
  cardText,
  shareFileName,
  wrapText,
  layoutShareCard,
  stopBars,
  drawShareCard,
  renderShareCard
} from '../../../src/domains/soundscape/soundShareCard.js'
import { buildRoute } from '../../../src/domains/soundscape/soundRoute.js'

const hutong = { humidity: 0.4, wind: 0.2, crowd: 0.7, birds: 0.3, water: 0.1, bells: 0.1 }
const xihu = { humidity: 0.6, wind: 0.4, crowd: 0.3, birds: 0.8, water: 0.9, bells: 0.2 }

const route = () => buildRoute([
  { city: '北京', spot: '什刹海胡同', sounds: hutong, presetId: 'beijing-hutong' },
  { city: '杭州', spot: '西湖苏堤', sounds: xihu, presetId: 'hangzhou-xihu' }
], { dwellMs: 12000 })

test('cardFont 使用系统字体栈并带上字号与字重', () => {
  const font = cardFont(24, 700)
  assert.ok(font.startsWith('700 24px '))
  assert.ok(font.includes('PingFang SC'))
  assert.ok(font.includes('sans-serif'))
})

test('cardText 汇总城市链、站数与时长', () => {
  const text = cardText(route())
  assert.equal(text.title, '北京 → 杭州')
  assert.equal(text.stopCount, 2)
  assert.equal(text.duration, '24 秒')
  assert.ok(text.subtitle.includes('2 站'))
  assert.ok(text.subtitle.includes('落差'), text.subtitle)
  // 标题里已经有城市链，摘要再写一遍就是重复。
  assert.ok(!text.subtitle.includes('北京'), `摘要不该重复城市链：${text.subtitle}`)
  assert.ok(text.peak.includes('落差最大的一段'))
  assert.ok(text.footnote.includes('不是实地录音'), '页脚必须说明不是实地录音')
})

test('cardText 对空路线给出可读占位而不抛错', () => {
  const text = cardText([])
  assert.equal(text.title, '还没有选择城市')
  assert.equal(text.stopCount, 0)
  assert.equal(text.peak, '')
  assert.equal(cardText(undefined).stopCount, 0)
})

test('cardText 的时长在超过一分钟时给出分钟数', () => {
  const long = buildRoute([
    { city: '拉萨', sounds: hutong },
    { city: '厦门', sounds: xihu },
    { city: '桂林', sounds: hutong }
  ], { dwellMs: 30000 })
  const text = cardText(long)
  assert.ok(text.duration.includes('分'), text.duration)
  assert.ok(text.duration.includes('秒'), text.duration)
})

test('wrapText 按可用宽度折行且不丢字符', () => {
  const text = '北京 → 杭州，共 2 站，声景平均落差 0.46'
  const lines = wrapText(text, { maxWidth: 200, fontSize: 20 })
  assert.ok(lines.length > 1)
  assert.equal(lines.join(''), text)
  for (const line of lines) assert.ok(line.length > 0)
})

test('wrapText 对空输入与非法输入返回空数组', () => {
  assert.deepEqual(wrapText('', { maxWidth: 100, fontSize: 16 }), [])
  assert.deepEqual(wrapText(null, { maxWidth: 100, fontSize: 16 }), [])
})

test('wrapText 保留显式换行', () => {
  assert.deepEqual(wrapText('第一行\n第二行', { maxWidth: 9999, fontSize: 16 }), ['第一行', '第二行'])
})

test('layoutShareCard 给出自洽的纵向秩序', () => {
  const layout = layoutShareCard(route())
  assert.equal(layout.width, CARD_WIDTH)
  assert.ok(layout.height >= CARD_MIN_HEIGHT && layout.height <= CARD_HEIGHT + 400, `画布高度 ${layout.height} 不合理`)
  assert.ok(layout.title.top > 0)
  assert.ok(layout.subtitle.top > layout.title.top)
  assert.ok(layout.meta.top > layout.subtitle.top)
  assert.ok(layout.stops.top > layout.meta.top)
  assert.ok(layout.stops.bottom > layout.stops.top)
  assert.ok(layout.brand.top > layout.stops.bottom)
  assert.ok(layout.brand.top + layout.brand.fontSize < layout.height, '品牌行必须落在画布内')
  assert.ok(layout.footnote.top > layout.peak.top, '页脚不能压到落差说明')
  assert.ok(layout.footnote.top + layout.footnote.lines.length * layout.footnote.lineHeight < layout.height)
})
test('layoutShareCard 的站点区容纳下每一张站点卡片', () => {
  const many = buildRoute([
    { city: '北京', sounds: hutong }, { city: '杭州', sounds: xihu }, { city: '拉萨', sounds: hutong },
    { city: '厦门', sounds: xihu }, { city: '桂林', sounds: hutong }, { city: '张家界', sounds: xihu }
  ])
  const layout = layoutShareCard(many)
  const lastBottom = layout.stops.top + (many.length - 1) * (layout.stops.height + layout.stops.gap) + layout.stops.height
  assert.equal(lastBottom, layout.stops.bottom)
  assert.ok(layout.peak.top > layout.stops.bottom, '落差说明不能压到末站')
  assert.ok(layout.peak.top + layout.peak.fontSize < layout.footnote.top, '落差说明不能压到页脚')
  assert.ok(layout.stops.bottom < layout.footnote.top)
})
test('站点卡片内文字区与条形区不重叠', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const many = buildRoute(Array.from({ length: count }, (_, i) => ({ city: `城市${i}`, spot: '地点', sounds: hutong })))
    const { stops, pad } = layoutShareCard(many)
    // 城市名基线 40、地点基线 66；标签行必须在 66 之下，否则会压到地点文字。
    assert.ok(stops.labelTop >= 70, `${count} 站：标签行侵入地点文字`)
    assert.ok(stops.barTop >= stops.labelTop + stops.labelFontSize, `${count} 站：条形压在标签上`)
    assert.ok(stops.barHeight >= 8, `${count} 站：条形区太矮，看不出比例`)
    assert.ok(stops.barBottom <= stops.height, `${count} 站：条形超出卡片`)
    // 序号圆点在卡片左内边距 + 34 处，半径 16；条形区必须整块让过去。
    assert.ok(stops.barLeft >= pad + 50, `${count} 站：条形区压住序号圆点`)
    assert.ok(stops.barRight > stops.barLeft + 6 * 20, `${count} 站：条形区宽度不足以放下六个条形`)
  }
})

test('标题折成两行时摘要与站数信息整体下移', () => {
  const six = buildRoute(['北京', '杭州', '拉萨', '厦门', '桂林', '张家界'].map(city => ({ city, sounds: hutong })))
  const one = buildRoute([{ city: '北京', sounds: hutong }])
  const wide = layoutShareCard(six)
  const narrow = layoutShareCard(one)
  assert.equal(wide.title.lines.length, 2, '六站城市链应折成两行')
  const titleBottom = wide.title.top + wide.title.lines.length * wide.title.lineHeight
  assert.ok(wide.subtitle.top > titleBottom, '摘要压到了标题第二行')
  const subtitleBottom = wide.subtitle.top + wide.subtitle.lines.length * wide.subtitle.lineHeight
  assert.ok(wide.meta.top > subtitleBottom, '站数信息压到了摘要')
  assert.ok(wide.stops.top > wide.meta.top, '站点区压到了站数信息')
  // 单站时城市链只有一行，站点区应当更靠上。
  assert.ok(wide.stops.top > narrow.stops.top, `折行后站点区没有下移：${wide.stops.top} vs ${narrow.stops.top}`)
})

test('六站满载时每一张站点卡片都有可用的条形高度', () => {
  const six = buildRoute(['北京', '杭州', '拉萨', '厦门', '桂林', '张家界'].map(city => ({ city, sounds: hutong })))
  const { stops, peak, footnote, height } = layoutShareCard(six)
  assert.ok(stops.height >= 60, `六站时卡片高度只有 ${stops.height}`)
  assert.ok(stops.barHeight >= 10, `六站时条形只有 ${stops.barHeight} 高`)
  assert.ok(peak.top + peak.fontSize < footnote.top, '落差行压到页脚')
  assert.ok(footnote.top + 4 * footnote.lineHeight < height)
})

test('画布高度随站点数增长，内容始终落在画布内', () => {
  let previous = 0
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const many = buildRoute(Array.from({ length: count }, (_, i) => ({ city: `城市${i}`, spot: '地点', sounds: hutong })))
    const layout = layoutShareCard(many)
    assert.ok(layout.brand.top + layout.brand.fontSize < layout.height, `${count} 站：品牌行超出画布`)
    assert.ok(layout.footnote.top + layout.footnote.lines.length * layout.footnote.lineHeight <= layout.brand.top - 20, `${count} 站：页脚压到品牌`)
    assert.ok(layout.height >= CARD_MIN_HEIGHT, `${count} 站：画布不应比下限矮`)
    assert.ok(layout.height >= previous, `${count} 站：画布高度没有随站点数单调不减`)
    previous = layout.height
  }
  // 站点少时画布不该比内容高出太多，否则卡片下半截是空的。
  for (const count of [1, 2, 3, 4]) {
    const many = buildRoute(Array.from({ length: count }, (_, i) => ({ city: `城市${i}`, spot: '地点', sounds: hutong })))
    const layout = layoutShareCard(many)
    const slack = layout.height - (layout.brand.top + layout.brand.fontSize)
    assert.ok(slack <= 120, `${count} 站：品牌行下方空了 ${slack}px`)
  }
  // 六站需要的总高度必然超过单站，说明确实是在为内容让出空间。
  const one = layoutShareCard(buildRoute([{ city: '北京', sounds: hutong }]))
  const six = layoutShareCard(buildRoute(['北京', '杭州', '拉萨', '厦门', '桂林', '张家界'].map(city => ({ city, sounds: hutong }))))
  assert.ok(six.height > one.height)
})

test('layoutShareCard 限制标题与副标题不超过两/三行', () => {
  const many = buildRoute(['北京', '杭州', '拉萨', '厦门', '桂林', '张家界', '北京', '杭州']
    .map(city => ({ city, sounds: hutong })))
  const layout = layoutShareCard(many)
  assert.ok(layout.title.lines.length <= 2)
  assert.ok(layout.subtitle.lines.length <= 3)
})

test('stopBars 为每一站给出六个声学维度', () => {
  const bars = stopBars(route())
  assert.equal(bars.length, 2)
  for (const stop of bars) {
    assert.equal(stop.bars.length, 6)
    for (const bar of stop.bars) {
      assert.ok(bar.value >= 0 && bar.value <= 1)
      assert.equal(typeof bar.label, 'string')
    }
  }
  assert.equal(bars[0].distanceFromPrevious, null)
  assert.equal(typeof bars[1].distanceFromPrevious, 'number')
  assert.deepEqual(stopBars(undefined), [])
})

test('shareFileName 包含城市与日期并去掉非法字符', () => {
  const name = shareFileName(route(), new Date(2026, 10, 27))
  assert.ok(name.startsWith('声音地图_'))
  assert.ok(name.includes('北京-杭州'))
  assert.ok(name.includes('20261127'))
  assert.ok(name.endsWith('.png'))
  assert.ok(!/[\\/:*?"<>|]/.test(name), name)
})

test('shareFileName 对空路线仍有可用文件名', () => {
  const name = shareFileName([], new Date(2026, 0, 2))
  assert.ok(name.includes('声音地图'))
  assert.ok(name.includes('20260102'))
})

test('renderShareCard 在没有画布的环境中返回 null 而不是抛错', async () => {
  assert.equal(typeof document, 'undefined', '该断言假定 Node 环境无 document')
  assert.equal(await renderShareCard(route()), null)
})

// 纯布局测试查不出「用了还没初始化的常量」这类绘制期错误，
// 因此这里用一个记录调用的假上下文，把绘制函数整个跑一遍。
function fakeContext() {
  const calls = { fillText: [], fillRect: 0, arc: 0, stroke: 0, fill: 0 }
  const handler = {
    get(target, prop) {
      if (prop in target) return target[prop]
      if (prop === 'fillText') return (text, x, y) => { calls.fillText.push({ text, x, y }) }
      return () => {}
    },
    set(target, prop, value) { target[prop] = value; return true }
  }
  const base = {
    createLinearGradient: () => ({ addColorStop() {} })
  }
  return { context: new Proxy(base, handler), calls }
}

test('drawShareCard 在假画布上跑通并画出每一站的城市名', () => {
  const { context, calls } = fakeContext()
  const many = buildRoute([
    { city: '北京', spot: '什刹海胡同', sounds: hutong },
    { city: '杭州', spot: '西湖苏堤', sounds: xihu },
    { city: '拉萨', spot: '大昭寺广场', sounds: hutong }
  ])
  drawShareCard(context, many)
  const texts = calls.fillText.map(item => item.text)
  for (const city of ['北京', '杭州', '拉萨']) {
    assert.ok(texts.includes(city), `没有画出城市名 ${city}，实际画出：${JSON.stringify(texts.slice(0, 20))}`)
  }
  for (const label of ['湿气', '风', '人声', '鸟鸣', '水声', '钟磬']) {
    assert.ok(texts.includes(label), `没有画出维度标签 ${label}`)
  }
  assert.ok(texts.includes(CARD_BRAND), '没有画出品牌行')
  // 所有文字的纵坐标都必须是有限数，不能让 NaN 漏进画布。
  for (const item of calls.fillText) {
    assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y), `坐标异常：${JSON.stringify(item)}`)
  }
})

test('drawShareCard 对六站满载同样不会漏画站点', () => {
  const { context, calls } = fakeContext()
  const cities = ['北京', '杭州', '桂林', '张家界', '拉萨', '厦门']
  const many = buildRoute(cities.map(city => ({ city, spot: '地点', sounds: hutong })))
  drawShareCard(context, many)
  const texts = calls.fillText.map(item => item.text)
  for (const city of cities) assert.ok(texts.includes(city), `六站缺了 ${city}`)
  for (const n of ['1', '2', '3', '4', '5', '6']) assert.ok(texts.includes(n), `序号 ${n} 没画出`)
})

test('CARD_BRAND 标明产品来源', () => {
  assert.ok(CARD_BRAND.includes('第零经线（Meridion Zero）'))
})
