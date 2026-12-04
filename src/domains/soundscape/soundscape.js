/**
 * 城市声景合成器（零素材依赖）
 *
 * 本模块不使用任何外部音频文件：所有声音都由 Web Audio API 的振荡器、
 * 噪声源、滤波器和包络实时合成。这样既不受版权限制，也不产生额外下载，
 * 城市之间只通过「声景参数」区分。
 *
 * 设计原则：
 * 1. 引擎与音频上下文解耦，参数校验、参数混合、文字描述都是纯函数，可在 Node 中直接测试。
 * 2. 所有节点在 stop() 时统一释放，避免离开页面后仍有音频在跑。
 * 3. 不感知 Vue / 路由 / 存储，只负责「按参数发声」。
 */

/* ---------------------------------------------------------------
   1. 声景参数定义（纯数据）
   --------------------------------------------------------------- */

// 参数区间统一为 0..1；超出范围按边界截断，非法值回落到 fallback。
export const CONTROLS = [
  { key: 'humidity', label: '湿气', band: '低频氛围', icon: 'droplets',
    low: '干燥的空气，声音干脆', high: '潮湿的底噪，像雨前的闷' },
  { key: 'wind', label: '风', band: '中频气流', icon: 'wind',
    low: '几乎无风', high: '风从街口灌进来' },
  { key: 'crowd', label: '人声', band: '中高频团块', icon: 'users',
    low: '清静，人很少', high: '人潮贴着耳朵涌过' },
  { key: 'birds', label: '鸟鸣', band: '高频点缀', icon: 'bird',
    low: '听不到鸟', high: '鸟叫一层层叠上来' },
  { key: 'water', label: '水声', band: '宽带噪声', icon: 'waves',
    low: '远离水面', high: '水就在脚边' },
  { key: 'bells', label: '钟磬', band: '脉冲泛音', icon: 'bell',
    low: '没有钟声', high: '钟声在不远处落下' }
]

export const CONTROL_KEYS = CONTROLS.map(control => control.key)

const DEFAULTS = Object.freeze({ humidity: 0.3, wind: 0.3, crowd: 0.3, birds: 0.3, water: 0.2, bells: 0 })
const clamp01 = value => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

/**
 * 把任意输入整理成一份合法的声景参数快照。
 * 缺省值来自 DEFAULTS，非法值回落到默认值，不会抛错。
 */
export function normalizeSounds(input, fallback = DEFAULTS) {
  const source = input && typeof input === 'object' ? input : {}
  const sounds = {}
  for (const key of CONTROL_KEYS) {
    const raw = source[key]
    sounds[key] = Number.isFinite(raw) ? clamp01(raw) : clamp01(fallback?.[key] ?? DEFAULTS[key])
  }
  return sounds
}

/**
 * 按权重把若干份声景混合成一份。用于「城市原型 + 个人微调」。
 * weights 可为空；全部为 0 时退回第一份的原始参数。
 */
export function blendSounds(parts) {
  const list = Array.isArray(parts) ? parts.filter(part => part && part.sounds) : []
  if (!list.length) return normalizeSounds(null)
  const total = list.reduce((sum, part) => sum + (Number.isFinite(part.weight) && part.weight > 0 ? part.weight : 0), 0)
  if (!total) return normalizeSounds(list[0].sounds)
  const sounds = {}
  for (const key of CONTROL_KEYS) {
    const weighted = list.reduce((sum, part) => {
      const weight = Number.isFinite(part.weight) && part.weight > 0 ? part.weight : 0
      return sum + normalizeSounds(part.sounds)[key] * weight
    }, 0)
    sounds[key] = clamp01(weighted / total)
  }
  return sounds
}

/* ---------------------------------------------------------------
   2. 文字描述（纯函数，不依赖音频）
   --------------------------------------------------------------- */

function dominant(sounds) {
  return CONTROL_KEYS
    .map(key => ({ key, value: sounds[key] }))
    .sort((a, b) => b.value - a.value)
}

/**
 * 把声景参数翻译成一句人话，供足迹卡片与分享使用。
 * 只描述「听得见的」，不夸大参数含义。
 */
export function describeSounds(sounds) {
  const normalized = normalizeSounds(sounds)
  const ranked = dominant(normalized)
  const strong = ranked.filter(item => item.value >= 0.55).slice(0, 2)
  const quiet = ranked.filter(item => item.value <= 0.15)
  const phrases = strong.map(item => {
    const control = CONTROLS.find(entry => entry.key === item.key)
    return control ? control.high : ''
  }).filter(Boolean)
  if (!phrases.length) phrases.push('近乎安静，只留下一点点环境底噪')
  const text = phrases.join('，')
  return quiet.length >= 3 ? `${text}；其余声音都退到了很远` : text
}

/**
 * 返回「这个参数下最突出的三个特征」，用于雷达/条形展示。
 */
export function soundSignature(sounds) {
  const normalized = normalizeSounds(sounds)
  return CONTROL_KEYS.map(key => ({
    key,
    label: CONTROLS.find(control => control.key === key)?.label || key,
    value: normalized[key]
  }))
}

/* ---------------------------------------------------------------
   3. 合成引擎（仅在浏览器中存在 AudioContext 时可用）
   --------------------------------------------------------------- */

const isNodeRuntime = () => typeof window === 'undefined' || typeof window.AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined'

function createNoiseBuffer(context, seconds = 3) {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds))
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  // 简单粉红化：一阶低通累积，避免纯白噪声过于刺耳
  let last = 0
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1
    last = last * 0.94 + white * 0.06
    data[i] = white * 0.7 + last * 3.2
  }
  return buffer
}

export class SoundscapeEngine {
  constructor({ contextFactory } = {}) {
    this.contextFactory = contextFactory || (() => {
      if (typeof window === 'undefined') return null
      const Ctor = window.AudioContext || window.webkitAudioContext
      return Ctor ? new Ctor() : null
    })
    this.context = null
    this.nodes = []
    this.voices = {}
    this.timer = null
    this.playing = false
    this.sounds = normalizeSounds(null)
  }

  get supported() {
    if (this.context) return true
    return !isNodeRuntime()
  }

  ensureContext() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume?.()
      return this.context
    }
    const context = this.contextFactory()
    if (!context) return null
    this.context = context
    this.master = context.createGain()
    this.master.gain.value = 0.0001
    this.master.connect(context.destination)
    return context
  }

  track(node) {
    this.nodes.push(node)
    return node
  }

  /** 低频氛围：湿气 */
  buildHumidity(context, output, amount) {
    if (amount <= 0.01) return null
    const osc = this.track(context.createOscillator())
    const sub = this.track(context.createOscillator())
    const gain = this.track(context.createGain())
    const filter = this.track(context.createBiquadFilter())
    osc.type = 'sine'
    osc.frequency.value = 55
    sub.type = 'sine'
    sub.frequency.value = 82.5
    filter.type = 'lowpass'
    filter.frequency.value = 140 + amount * 160
    gain.gain.value = 0.02 + amount * 0.09
    osc.connect(filter)
    sub.connect(filter)
    filter.connect(gain)
    gain.connect(output)
    osc.start()
    sub.start()
    return { gain, osc, sub }
  }

  /** 中频气流：风 */
  buildWind(context, output, amount) {
    if (amount <= 0.01) return null
    const source = this.track(context.createBufferSource())
    const filter = this.track(context.createBiquadFilter())
    const gain = this.track(context.createGain())
    const lfo = this.track(context.createOscillator())
    const lfoGain = this.track(context.createGain())
    source.buffer = this.noise
    source.loop = true
    filter.type = 'bandpass'
    filter.frequency.value = 420 + amount * 320
    filter.Q.value = 0.7
    gain.gain.value = 0.03 + amount * 0.13
    lfo.frequency.value = 0.08 + amount * 0.16
    lfoGain.gain.value = 160 + amount * 220
    lfo.connect(lfoGain)
    lfoGain.connect(filter.frequency)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(output)
    source.start()
    lfo.start()
    return { gain, filter, source, lfo }
  }

  /** 中高频团块：人声（用带限噪声近似，不是语音合成） */
  buildCrowd(context, output, amount) {
    if (amount <= 0.01) return null
    const source = this.track(context.createBufferSource())
    const filter = this.track(context.createBiquadFilter())
    const gain = this.track(context.createGain())
    source.buffer = this.noise
    source.loop = true
    filter.type = 'bandpass'
    filter.frequency.value = 620 + amount * 480
    filter.Q.value = 1.4
    gain.gain.value = 0.012 + amount * 0.075
    source.connect(filter)
    filter.connect(gain)
    gain.connect(output)
    source.start()
    return { gain, filter, source }
  }

  /** 宽带噪声：水声 */
  buildWater(context, output, amount) {
    if (amount <= 0.01) return null
    const source = this.track(context.createBufferSource())
    const high = this.track(context.createBiquadFilter())
    const low = this.track(context.createBiquadFilter())
    const gain = this.track(context.createGain())
    source.buffer = this.noise
    source.loop = true
    high.type = 'highpass'
    high.frequency.value = 900
    low.type = 'lowpass'
    low.frequency.value = 4200
    gain.gain.value = 0.02 + amount * 0.1
    source.connect(high)
    high.connect(low)
    low.connect(gain)
    gain.connect(output)
    source.start()
    return { gain, source }
  }

  /** 高频点缀：鸟鸣（随机短促扫频） */
  buildBirds(context, output, amount) {
    if (amount <= 0.01) return null
    const gain = this.track(context.createGain())
    gain.gain.value = amount
    gain.connect(output)
    return { gain, kind: 'birds', amount }
  }

  /** 脉冲泛音：钟磬（随机衰减正弦） */
  buildBells(context, output, amount) {
    if (amount <= 0.01) return null
    const gain = this.track(context.createGain())
    gain.gain.value = amount
    gain.connect(output)
    return { gain, kind: 'bells', amount }
  }

  scheduleBirds() {
    if (!this.playing || !this.context) return
    const voice = this.voices.birds
    if (voice && voice.amount > 0.02) {
      const context = this.context
      const now = context.currentTime
      const burst = 1 + Math.floor(Math.random() * 3)
      for (let i = 0; i < burst; i++) {
        const at = now + i * (0.08 + Math.random() * 0.12)
        const osc = context.createOscillator()
        const gain = context.createGain()
        osc.type = 'sine'
        const base = 1800 + Math.random() * 1400
        osc.frequency.setValueAtTime(base, at)
        osc.frequency.exponentialRampToValueAtTime(base * (1.4 + Math.random() * 0.5), at + 0.06)
        const peak = 0.02 * voice.amount * (0.5 + Math.random() * 0.5)
        gain.gain.setValueAtTime(0.0001, at)
        gain.gain.exponentialRampToValueAtTime(peak, at + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11)
        osc.connect(gain)
        gain.connect(voice.gain)
        osc.start(at)
        osc.stop(at + 0.14)
        osc.onended = () => {
          try { osc.disconnect() } catch { /* 已断开 */ }
          try { gain.disconnect() } catch { /* 已断开 */ }
        }
      }
    }
    const delay = 900 + Math.random() * 2600 - (voice?.amount || 0) * 400
    this.timer = setTimeout(() => this.scheduleBirds(), Math.max(280, delay))
  }

  scheduleBells() {
    if (!this.playing || !this.context) return
    const voice = this.voices.bells
    if (voice && voice.amount > 0.02) {
      const context = this.context
      const now = context.currentTime
      const partials = [1, 2.01, 2.98]
      const root = 196 * (0.9 + Math.random() * 0.2)
      const bellGain = context.createGain()
      bellGain.gain.setValueAtTime(0.0001, now)
      bellGain.gain.exponentialRampToValueAtTime(0.09 * voice.amount, now + 0.02)
      bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.2)
      bellGain.connect(voice.gain)
      for (const ratio of partials) {
        const osc = context.createOscillator()
        const gain = context.createGain()
        osc.type = 'sine'
        osc.frequency.value = root * ratio
        gain.gain.value = 1 / (ratio * 1.6)
        osc.connect(gain)
        gain.connect(bellGain)
        osc.start(now)
        osc.stop(now + 4.4)
        osc.onended = () => {
          try { osc.disconnect() } catch { /* 已断开 */ }
          try { gain.disconnect() } catch { /* 已断开 */ }
        }
      }
      setTimeout(() => { try { bellGain.disconnect() } catch { /* 已断开 */ } }, 4600)
    }
    const delay = 6000 + Math.random() * 8000 - (voice?.amount || 0) * 3000
    this.bellTimer = setTimeout(() => this.scheduleBells(), Math.max(2600, delay))
  }

  /**
   * 播放。重复调用会先平滑过渡到新参数，而不是重建全部节点。
   */
  start(sounds = this.sounds) {
    const context = this.ensureContext()
    if (!context) return false
    this.sounds = normalizeSounds(sounds)
    if (!this.noise) this.noise = createNoiseBuffer(context)
    this.teardownVoices()
    this.voices = {
      humidity: this.buildHumidity(context, this.master, this.sounds.humidity),
      wind: this.buildWind(context, this.master, this.sounds.wind),
      crowd: this.buildCrowd(context, this.master, this.sounds.crowd),
      water: this.buildWater(context, this.master, this.sounds.water),
      birds: this.buildBirds(context, this.master, this.sounds.birds),
      bells: this.buildBells(context, this.master, this.sounds.bells)
    }
    this.playing = true
    const now = context.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now)
    this.master.gain.exponentialRampToValueAtTime(0.6, now + 1.6)
    clearTimeout(this.timer)
    clearTimeout(this.bellTimer)
    this.scheduleBirds()
    this.scheduleBells()
    return true
  }

  /**
   * 实时更新参数。缺失的声道会被静音，已有的声道平滑改增益。
   */
  update(sounds) {
    this.sounds = normalizeSounds(sounds)
    if (!this.context || !this.playing) return this.sounds
    const now = this.context.currentTime
    const targets = { humidity: 0.11, wind: 0.16, crowd: 0.087, water: 0.12 }
    for (const key of ['humidity', 'wind', 'crowd', 'water']) {
      const voice = this.voices[key]
      if (!voice) continue
      const level = this.sounds[key] > 0.01 ? 0.02 + this.sounds[key] * targets[key] : 0.0001
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now)
      voice.gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level), now + 0.9)
    }
    for (const key of ['birds', 'bells']) {
      const voice = this.voices[key]
      if (!voice) continue
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.linearRampToValueAtTime(Math.max(0.0001, this.sounds[key]), now + 0.5)
      voice.amount = this.sounds[key]
    }
    return this.sounds
  }

  /**
   * 从当前声景平滑过渡到另一份声景。
   * 差异明显的声道（例如从有水声的城市走到没有的）需要重建节点，
   * 因此这里先整体淡出、重建后再淡入；参数接近时只改增益。
   * 返回一个 Promise，在过渡完成后解析，便于「声音地图」按站点推进。
   */
  transitionTo(sounds, { fadeOutMs = 900, fadeInMs = 1100 } = {}) {
    if (!this.context || !this.playing) return Promise.resolve(this.start(sounds))
    const next = normalizeSounds(sounds)
    const needsRebuild = ['humidity', 'wind', 'crowd', 'water'].some(key => {
      const had = this.voices[key] && this.sounds[key] > 0.01
      const want = next[key] > 0.01
      return had !== want
    }) || (['birds', 'bells'].some(key => (this.voices[key] ? 1 : 0) !== (next[key] > 0.01 ? 1 : 0)))
    if (!needsRebuild) {
      this.update(next)
      return Promise.resolve(next)
    }
    const context = this.context
    const now = context.currentTime
    try {
      this.master.gain.cancelScheduledValues(now)
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now)
      this.master.gain.exponentialRampToValueAtTime(0.0001, now + fadeOutMs / 1000)
    } catch { /* 上下文可能已关闭 */ }
    return new Promise(resolve => {
      setTimeout(() => {
        if (!this.playing) { resolve(null); return }
        this.sounds = next
        this.teardownVoices()
        this.voices = {
          humidity: this.buildHumidity(context, this.master, next.humidity),
          wind: this.buildWind(context, this.master, next.wind),
          crowd: this.buildCrowd(context, this.master, next.crowd),
          water: this.buildWater(context, this.master, next.water),
          birds: this.buildBirds(context, this.master, next.birds),
          bells: this.buildBells(context, this.master, next.bells)
        }
        const at = context.currentTime
        try {
          this.master.gain.cancelScheduledValues(at)
          this.master.gain.setValueAtTime(0.0001, at)
          this.master.gain.exponentialRampToValueAtTime(0.6, at + fadeInMs / 1000)
        } catch { /* 上下文可能已关闭 */ }
        clearTimeout(this.timer)
        clearTimeout(this.bellTimer)
        this.scheduleBirds()
        this.scheduleBells()
        resolve(next)
      }, fadeOutMs)
    })
  }

  teardownVoices() {
    for (const voice of Object.values(this.voices)) {
      if (!voice) continue
      try { voice.osc?.stop() } catch { /* 已停止 */ }
      try { voice.sub?.stop() } catch { /* 已停止 */ }
      try { voice.source?.stop() } catch { /* 已停止 */ }
      try { voice.lfo?.stop() } catch { /* 已停止 */ }
      try { voice.gain?.disconnect() } catch { /* 已断开 */ }
    }
    this.voices = {}
  }

  /**
   * 停止播放并释放节点。可重复调用。
   */
  stop() {
    this.playing = false
    clearTimeout(this.timer)
    clearTimeout(this.bellTimer)
    this.timer = null
    this.bellTimer = null
    if (this.context) {
      const now = this.context.currentTime
      try {
        this.master.gain.cancelScheduledValues(now)
        this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now)
        this.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.5)
      } catch { /* 上下文可能已关闭 */ }
    }
    this.teardownVoices()
    return true
  }

  /** 彻底关闭音频上下文，页面卸载时调用。 */
  destroy() {
    this.stop()
    if (this.context && this.context.state !== 'closed') {
      try { this.context.close() } catch { /* 已关闭 */ }
    }
    this.context = null
    this.master = null
    this.noise = null
    this.nodes = []
  }
}

export default { SoundscapeEngine, CONTROLS, CONTROL_KEYS, normalizeSounds, blendSounds, describeSounds, soundSignature }
