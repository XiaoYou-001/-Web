/**
 * 声音地图分享卡：把一条声景路线画成一张可保存的图片。
 *
 * 设计原则与项目其他模块一致：
 * 1. 布局先算、再画。layoutShareCard() 是纯函数，只吃路线数据、只吐几何信息，
 *    可以在 Node 里直接断言；drawShareCard() 才真正碰 Canvas。
 * 2. 不加载任何外部资源。背景、条形、分割线全部是矢量绘制，
 *    没有字体文件、没有图片、没有第三方库，因此导出结果不依赖网络也不会跨域失败。
 * 3. 字体只用系统字体栈，与全站 style.css 保持一致；中文不会因为缺字体变成方块。
 */

import { soundSignature } from './soundscape.js'
import { summarizeRoute, routeDuration } from './soundRoute.js'

export const CARD_WIDTH = 900
// 名义尺寸，仅作为「一张分享卡大概多高」的参考；实际画布高度由 layoutShareCard 按内容算出。
export const CARD_HEIGHT = 1200
// 画布高度取内容实际高度与该下限的较大值：站点少时不至于下半截空着。
export const CARD_MIN_HEIGHT = 560
export const CARD_BRAND = '第零经线（Meridion Zero） · 城市声景'

// 与 src/style.css 的品牌令牌保持一致，避免分享卡和页面看起来像两个产品。
const COLORS = {
  bgTop: '#f7f9ff',
  bgBottom: '#eef1fb',
  ink: '#2b2d42',
  inkSoft: '#586475',
  line: '#d9dfef',
  card: '#ffffff',
  primary: '#4361ee',
  primaryDeep: '#455bad',
  purple: '#764ba2',
  accent: '#4cc9f0'
}

const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", system-ui, sans-serif'

export function cardFont(size, weight = 400) {
  return `${weight} ${size}px ${FONT_STACK}`
}

/* ---------------------------------------------------------------
   1. 文案与文件名（纯函数）
   --------------------------------------------------------------- */

/**
 * 分享卡上的文字。刻意不写「我的旅行」这类第一人称宣传语，
 * 只陈述这张卡上真实存在的东西：哪些城市、几站、多长时间。
 */
export function cardText(route) {
  const stops = Array.isArray(route) ? route : []
  const summary = summarizeRoute(stops)
  const total = routeDuration(stops)
  const minutes = Math.floor(total / 60000)
  const seconds = Math.round((total % 60000) / 1000)
  const durationText = minutes > 0 ? `${minutes} 分 ${seconds} 秒` : `${seconds} 秒`
  const cityLine = stops.map(stop => stop.city).join(' → ')
  // 标题已经把所有城市列了一遍，摘要再写一遍城市链就是重复。
  // 这里只补标题里没有的信息：几站、站点间声景差多少。
  // 站数只在这一行出现一次，下面的时长行不重复写它。
  const subtitle = stops.length
    ? (stops.length > 1
      ? `${stops.length} 站，声景平均落差 ${summary.averageDistance}`
      : '只有一站，没有站间落差')
    : '还没有选择城市'
  return {
    title: cityLine || '还没有选择城市',
    stopCount: stops.length,
    subtitle,
    duration: durationText,
    peak: summary.peak
      ? `落差最大的一段：${summary.peak.city}（${summary.peak.distanceFromPrevious}）`
      : '',
    footnote: '声音由浏览器实时合成，不是实地录音；这是根据参数生成的声音地图，可与同好一起听。'
  }
}

/** 下载文件名：包含城市与日期，去掉文件系统不接受的字符。 */
export function shareFileName(route, date = new Date()) {
  const stops = Array.isArray(route) ? route : []
  const cities = stops.map(stop => stop.city).filter(city => typeof city === 'string' && city.trim()).join('-')
  const day = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  const base = (cities || '声音地图').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60)
  return `声音地图_${base}_${day}.png`
}

/* ---------------------------------------------------------------
   2. 布局（纯函数）
   --------------------------------------------------------------- */

/** 把长文字按「估算宽度」拆行。中文字符按 1 个字宽，西文按 0.55 估算。 */
export function wrapText(text, { maxWidth, fontSize }) {
  const source = typeof text === 'string' ? text : ''
  if (!source) return []
  // 字号之外不需要精确度量：这里只求换行位置合理，因此用字符宽度近似。
  const widthOf = char => (/[\u4e00-\u9fff\uff00-\uffef]/.test(char) ? fontSize : fontSize * 0.55)
  const lines = []
  let current = ''
  let currentWidth = 0
  for (const char of source) {
    if (char === '\n') {
      lines.push(current)
      current = ''
      currentWidth = 0
      continue
    }
    const width = widthOf(char)
    if (current && currentWidth + width > maxWidth) {
      lines.push(current)
      current = char
      currentWidth = width
    } else {
      current += char
      currentWidth += width
    }
  }
  if (current) lines.push(current)
  return lines
}

/**
 * 计算整张卡的几何布局。返回各区块的位置与尺寸，
 * 绘制函数只负责按这些坐标落笔，因此版面问题可以脱离浏览器调试。
 */
export function layoutShareCard(route, { width = CARD_WIDTH } = {}) {
  const stops = Array.isArray(route) ? route : []
  const pad = 56
  const innerWidth = width - pad * 2
  const text = cardText(stops)

  const titleLines = wrapText(text.title, { maxWidth: innerWidth, fontSize: 46 }).slice(0, 2)
  const subtitleLines = wrapText(text.subtitle, { maxWidth: innerWidth, fontSize: 20 }).slice(0, 3)
  const footnoteLines = wrapText(text.footnote, { maxWidth: innerWidth, fontSize: 17 }).slice(0, 4)

  // 每张站点卡片内部自上而下分三段：城市名/地点、标签行、条形。
  // 基线写成常量，让「标签不能压到地点」这件事可以直接被测试断言。
  // 地点 16px 字的下伸部分约到基线 + 5，因此标签行从 spotBaseline + 16 起。
  const cityBaseline = 36
  const spotBaseline = 60
  const labelFontSize = 12
  const labelTop = spotBaseline + 16
  const barTop = labelTop + labelFontSize + 5
  // 卡片高度固定，条形区随之确定；站点再多也不压缩，改为让画布变高。
  const stopHeight = 132
  const barBottom = stopHeight - 14
  const barHeight = barBottom - barTop

  // 自上而下依次叠放，每一块都从上块的底部出发，
  // 这样标题折成两行时摘要会整体下移，不会和标题压在一起。
  const titleTop = 164
  const titleLineHeight = 56
  const subtitleTop = titleTop + titleLines.length * titleLineHeight + 22
  const subtitleLineHeight = 30
  const metaTop = subtitleTop + subtitleLines.length * subtitleLineHeight + 20
  const stopTop = metaTop + 42

  const stopGap = 16
  const stopsBottom = stops.length
    ? stopTop + stops.length * (stopHeight + stopGap) - stopGap
    : stopTop
  const peakTop = stopsBottom + 34
  const peakBlock = text.peak ? 28 : 0

  // 页脚与品牌从内容底部往下排，画布高度因此随站点数增长，
  // 而不是把内容硬塞进固定高度。下限只用来兜住「一站的卡片看起来不像张卡片」的情况。
  const footnoteLineHeight = 26
  const footnoteTop = peakTop + peakBlock + 28
  const brandTop = footnoteTop + footnoteLines.length * footnoteLineHeight + 34
  const height = Math.max(CARD_MIN_HEIGHT, brandTop + 46)

  return {
    width,
    height,
    pad,
    innerWidth,
    text,
    title: { lines: titleLines, top: titleTop, fontSize: 46, lineHeight: titleLineHeight },
    subtitle: { lines: subtitleLines, top: subtitleTop, fontSize: 20, lineHeight: subtitleLineHeight },
    meta: { top: metaTop, fontSize: 18 },
    stops: {
      top: stopTop,
      gap: stopGap,
      height: stopHeight,
      bottom: stopsBottom,
      // 条形区左右边界。左边让过序号圆点与城市名，右边留出内边距。
      barLeft: pad + 72,
      barRight: pad + innerWidth - 24,
      cityBaseline,
      spotBaseline,
      labelTop,
      labelFontSize,
      barTop,
      barBottom,
      barHeight
    },
    peak: { top: peakTop, fontSize: 18 },
    footnote: {
      lines: footnoteLines,
      top: footnoteTop,
      fontSize: 17,
      lineHeight: footnoteLineHeight
    },
    brand: { top: brandTop, fontSize: 18 }
  }
}

/**
 * 每一站的绘制信息：城市、地点、六个声学维度做成的小条形。
 * 条形高度取 0..1，比例由参数真实决定，不做美化。
 */
export function stopBars(route) {
  return (Array.isArray(route) ? route : []).map((stop, index) => ({
    index,
    city: stop.city,
    spot: stop.spot || '',
    distanceFromPrevious: stop.distanceFromPrevious,
    bars: soundSignature(stop.sounds).map(item => ({ key: item.key, label: item.label, value: item.value }))
  }))
}

/* ---------------------------------------------------------------
   3. 绘制（需要 Canvas）
   --------------------------------------------------------------- */

function roundRect(context, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  context.beginPath()
  context.moveTo(x + radius, y)
  context.arcTo(x + w, y, x + w, y + h, radius)
  context.arcTo(x + w, y + h, x, y + h, radius)
  context.arcTo(x, y + h, x, y, radius)
  context.arcTo(x, y, x + w, y, radius)
  context.closePath()
}

/**
 * 在给定 2D 上下文上绘制分享卡。
 * 抽出来是为了让调用方能同时支持 <canvas> 与 OffscreenCanvas。
 */
export function drawShareCard(context, route, options = {}) {
  const layout = options.layout || layoutShareCard(route, options)
  const { width, height, pad, innerWidth } = layout

  // 背景
  const gradient = context.createLinearGradient(0, 0, width * 0.4, height)
  gradient.addColorStop(0, COLORS.bgTop)
  gradient.addColorStop(1, COLORS.bgBottom)
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)

  // 顶部色带，呼应全站的渐变主色
  const band = context.createLinearGradient(0, 0, width, 0)
  band.addColorStop(0, COLORS.primaryDeep)
  band.addColorStop(1, COLORS.purple)
  context.fillStyle = band
  context.fillRect(0, 0, width, 8)

  context.textBaseline = 'alphabetic'
  context.textAlign = 'left'

  // 小标题
  context.fillStyle = COLORS.primary
  context.font = cardFont(18, 600)
  context.fillText('声音地图 · 听觉旅行', pad, 92)

  // 城市链标题
  context.fillStyle = COLORS.ink
  context.font = cardFont(layout.title.fontSize, 700)
  layout.title.lines.forEach((line, index) => {
    context.fillText(line, pad, layout.title.top + index * layout.title.lineHeight)
  })

  // 摘要
  context.fillStyle = COLORS.inkSoft
  context.font = cardFont(layout.subtitle.fontSize, 400)
  layout.subtitle.lines.forEach((line, index) => {
    context.fillText(line, pad, layout.subtitle.top + index * layout.subtitle.lineHeight)
  })

  // 全程时长（站数已在上面的摘要里写过，这里不再重复）
  context.fillStyle = COLORS.inkSoft
  context.font = cardFont(layout.meta.fontSize, 500)
  const metaText = layout.text.stopCount
    ? `全程约 ${layout.text.duration}`
    : '尚未选择城市'
  context.fillText(metaText, pad, layout.meta.top)

  // 站点卡片
  const bars = stopBars(route)
  const area = layout.stops
  bars.forEach((stop, index) => {
    const top = layout.stops.top + index * (layout.stops.height + layout.stops.gap)
    context.fillStyle = COLORS.card
    roundRect(context, pad, top, innerWidth, layout.stops.height, 18)
    context.fill()
    context.strokeStyle = COLORS.line
    context.lineWidth = 1
    context.stroke()

    // 序号圆点：与城市名同一视觉中线
    const dotX = pad + 34
    const dotY = top + area.cityBaseline - 9
    context.fillStyle = COLORS.primary
    context.beginPath()
    context.arc(dotX, dotY, 16, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#ffffff'
    context.font = cardFont(17, 700)
    context.textAlign = 'center'
    context.fillText(String(index + 1), dotX, dotY + 6)
    context.textAlign = 'left'

    // 城市与地点
    context.fillStyle = COLORS.ink
    context.font = cardFont(26, 700)
    context.fillText(stop.city, pad + 64, top + area.cityBaseline)
    if (stop.spot) {
      context.fillStyle = COLORS.inkSoft
      context.font = cardFont(16, 400)
      context.fillText(stop.spot, pad + 64, top + area.spotBaseline)
    }

    // 与上一站的落差
    if (typeof stop.distanceFromPrevious === 'number') {
      context.fillStyle = COLORS.purple
      context.font = cardFont(15, 600)
      context.textAlign = 'right'
      context.fillText(`落差 ${stop.distanceFromPrevious}`, pad + innerWidth - 24, top + 40)
      context.textAlign = 'left'
    }

    // 六个条形：宽度均分，标签在条形上方，高度按参数比例。
    // 左边界让过序号圆点与城市名（pad + 64），否则第一条的标签会落在圆点下方。
    const barAreaLeft = area.barLeft
    const barAreaRight = area.barRight
    const barWidth = 22
    const step = (barAreaRight - barAreaLeft - barWidth) / (stop.bars.length - 1 || 1)
    stop.bars.forEach((bar, barIndex) => {
      const x = barAreaLeft + barIndex * step
      const centerX = x + barWidth / 2
      const h = Math.max(3, Math.round(bar.value * area.barHeight))
      const barBottomY = top + area.barBottom

      // 标签：条形正上方，与条形同一中心线，避免压在序号圆点上。
      context.fillStyle = COLORS.inkSoft
      context.font = cardFont(area.labelFontSize, 400)
      context.textAlign = 'center'
      context.fillText(bar.label, centerX, top + area.labelTop)

      const barGradient = context.createLinearGradient(0, barBottomY - h, 0, barBottomY)
      barGradient.addColorStop(0, COLORS.primary)
      barGradient.addColorStop(1, COLORS.accent)
      context.fillStyle = barGradient
      roundRect(context, x, barBottomY - h, barWidth, h, 4)
      context.fill()
      context.textAlign = 'left'
    })
  })

  // 落差最大的一段
  if (layout.text.peak) {
    context.fillStyle = COLORS.inkSoft
    context.font = cardFont(layout.peak.fontSize, 500)
    context.fillText(layout.text.peak, pad, layout.peak.top)
  }

  // 页脚说明
  context.fillStyle = COLORS.inkSoft
  context.font = cardFont(layout.footnote.fontSize, 400)
  layout.footnote.lines.forEach((line, index) => {
    context.fillText(line, pad, layout.footnote.top + index * layout.footnote.lineHeight)
  })

  // 分割线 + 品牌
  const dividerY = layout.brand.top - 32
  context.strokeStyle = COLORS.line
  context.lineWidth = 1
  context.beginPath()
  context.moveTo(pad, dividerY)
  context.lineTo(width - pad, dividerY)
  context.stroke()

  context.fillStyle = COLORS.primary
  context.font = cardFont(layout.brand.fontSize, 700)
  context.fillText(CARD_BRAND, pad, layout.brand.top)

  context.fillStyle = COLORS.inkSoft
  context.font = cardFont(15, 400)
  context.textAlign = 'right'
  context.fillText('合成声景 · 不含录音素材', width - pad, layout.brand.top)
  context.textAlign = 'left'

  return layout
}

/**
 * 生成 PNG。优先 OffscreenCanvas，退回 <canvas>。
 * 不在浏览器中时返回 null，方便调用方给出提示而不是抛错。
 */
export async function renderShareCard(route, { scale = 2, type = 'image/png' } = {}) {
  const layout = layoutShareCard(route)
  let canvas
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(layout.width * scale, layout.height * scale)
  } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    canvas = document.createElement('canvas')
    canvas.width = layout.width * scale
    canvas.height = layout.height * scale
  } else {
    return null
  }
  const context = canvas.getContext('2d')
  if (!context) return null
  context.scale(scale, scale)
  drawShareCard(context, route, { layout })
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type })
    : await new Promise(resolve => canvas.toBlob(resolve, type))
  if (!blob) throw new Error('分享卡生成失败，请重试')
  return { blob, width: layout.width * scale, height: layout.height * scale }
}
