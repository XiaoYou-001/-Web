<template>
  <div class="sound-route">
    <PageHeader
      title="声音地图"
      subtitle="把几座城市按顺序串起来，听一次听觉旅行。相邻两站之间会说明声音差在哪里。"
    >
      <button type="button" class="ui-control ui-primary" :disabled="!route.length" @click="togglePlayback">
        {{ paused ? '继续旅行' : playing ? '暂停' : '播放整条路线' }}
      </button>
      <button v-if="playing || paused" type="button" class="ui-control" @click="stopRoute">结束</button>
    </PageHeader>

    <p v-if="errorMessage" class="route-error" role="alert">{{ errorMessage }}</p>

    <!-- 选城市 -->
    <section class="picker" aria-label="选择要经过的城市">
      <h2>选择城市（按加入顺序播放）</h2>
      <div class="chips">
        <button
          v-for="preset in presets"
          :key="preset.id"
          type="button"
          class="chip"
          :class="{ active: selectedIds.includes(preset.id) }"
          :aria-pressed="selectedIds.includes(preset.id) ? 'true' : 'false'"
          @click="toggleCity(preset.id)"
        >
          <span class="chip-order" v-if="selectedIds.includes(preset.id)">{{ selectedIds.indexOf(preset.id) + 1 }}</span>
          <span class="chip-city">{{ preset.city }}</span>
          <span class="chip-spot">{{ preset.spot }}</span>
        </button>
      </div>
      <div class="picker-actions">
        <label class="dwell">
          每站停留
          <select v-model.number="dwellMs" :disabled="playing">
            <option :value="6000">6 秒</option>
            <option :value="12000">12 秒</option>
            <option :value="20000">20 秒</option>
            <option :value="30000">30 秒</option>
          </select>
        </label>
        <button type="button" class="ui-control" :disabled="!selectedIds.length || playing" @click="clearRoute">清空</button>
        <button
          type="button"
          class="ui-control"
          :disabled="!route.length || playing"
          @click="toggleShareCard"
        >{{ shareOpen ? '收起分享卡' : '生成分享卡' }}</button>
        <button
          type="button"
          class="ui-control ui-primary"
          :disabled="!auth.isAuthenticated || !route.length || playing"
          @click="saveRouteAsPrint"
        >
          {{ auth.isAuthenticated ? '把这条路线存为足迹' : '登录后可保存' }}
        </button>
      </div>
    </section>

    <!-- 分享卡：预览 + 保存图片，不需要登录、不上传任何数据 -->
    <section
      v-if="shareOpen && route.length"
      class="share"
      aria-label="分享卡"
      :aria-busy="shareReady ? 'false' : 'true'"
    >
      <div class="share-head">
        <h2>分享卡</h2>
        <p>整张图片在本机生成，不联网、不上传。下载后可自行发到任何地方。</p>
      </div>
      <div class="share-body">
        <div class="share-preview">
          <canvas
            v-show="shareReady"
            ref="shareCanvas"
            class="share-canvas"
            :aria-label="shareAlt"
            :aria-busy="shareReady ? 'false' : 'true'"
          ></canvas>
          <p v-if="shareError" class="share-note">{{ shareError }}</p>
          <p v-else-if="!shareReady" class="share-note">正在生成…</p>
        </div>
        <div class="share-side">
          <p class="share-summary">{{ shareAlt }}</p>
          <button
            type="button"
            class="ui-control ui-primary"
            :disabled="!shareReady || downloadBusy"
            @click="downloadShareCard"
          >{{ downloadBusy ? '正在保存…' : '保存为图片' }}</button>
          <button
            type="button"
            class="ui-control"
            :disabled="!shareReady || downloadBusy"
            @click="copyShareImage"
          >{{ copyBusy ? '复制中…' : '复制图片' }}</button>
          <p class="share-hint">部分浏览器不支持复制图片，此时请用「保存为图片」。</p>
        </div>
      </div>
    </section>

    <p v-if="!selectedIds.length" class="empty">还没选城市。点上面的城市卡片，按你想要的顺序加入。</p>

    <!-- 路线 -->
    <section v-else class="map" aria-label="声景路线">
      <div class="summary">
        <strong>{{ summary.text }}</strong>
        <span v-if="summary.peak" class="peak">落差最大的一段：{{ summary.peak.city }}（{{ summary.peak.distanceFromPrevious }}）</span>
      </div>

      <ol class="stops">
        <li
          v-for="stop in route"
          :key="stop.presetId + '-' + stop.index"
          class="stop"
          :class="{ current: (playing || paused) && activeIndex === stop.index }"
        >
          <div class="stop-head">
            <span class="stop-no">{{ stop.index + 1 }}</span>
            <div class="stop-title">
              <strong>{{ stop.city }}</strong>
              <small>{{ stop.spot }}</small>
            </div>
            <button
              type="button"
              class="listen"
              :disabled="playing"
              @click="playSingle(stop)"
            >单独听这一站</button>
            <div class="stop-actions">
              <button type="button" class="link-btn" :disabled="stop.index === 0 || playing" @click="move(stop.index, -1)" aria-label="上移">↑</button>
              <button type="button" class="link-btn" :disabled="stop.index === route.length - 1 || playing" @click="move(stop.index, 1)" aria-label="下移">↓</button>
              <button type="button" class="link-btn danger" :disabled="playing" @click="remove(stop.index)" aria-label="移除">移除</button>
            </div>
          </div>

          <!-- 过渡说明：只在非首站展示 -->
          <div v-if="stop.shifts.length" class="shifts">
            <span class="shift-title">与上一站的差别</span>
            <span
              v-for="shift in stop.shifts"
              :key="shift.key"
              class="shift"
              :class="shift.delta > 0 ? 'up' : 'down'"
            >{{ shift.label }} {{ shift.delta > 0 ? '更明显' : '更弱' }} · {{ Math.round(Math.abs(shift.delta) * 100) }}</span>
          </div>

          <div v-else-if="stop.index > 0" class="shifts">
            <span class="shift-title">与上一站差别很小，几乎保持同一片听觉环境</span>
          </div>

          <p v-else class="shift-start">
            <span class="shift-title">起点</span>{{ describe(stop.sounds) }}
          </p>

          <div class="bars" :aria-label="barLabels(stop.sounds)">
            <i
              v-for="item in signature(stop.sounds)"
              :key="item.key"
              :style="{ height: Math.max(4, Math.round(item.value * 100)) + '%' }"
              :title="item.label + ' ' + Math.round(item.value * 100)"
            ></i>
          </div>

          <!-- 播放进度条 -->
          <div v-if="(playing || paused) && activeIndex === stop.index" class="progress">
            <span class="progress-fill" :style="{ width: Math.round(progress * 100) + '%' }"></span>
          </div>
        </li>
      </ol>
    </section>

    <p v-if="nowPlayingText" class="now-playing" role="status">{{ nowPlayingText }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import { SoundscapeEngine, soundSignature, describeSounds } from '../services/soundscape.js'
import { CITY_PRESETS, findCityPreset } from '../data/soundscapes.js'
import { buildRoute, summarizeRoute, timeline, positionAt, DEFAULT_DWELL_MS } from '../utils/soundRoute.js'
import { cardText, drawShareCard, layoutShareCard, renderShareCard, shareFileName } from '../utils/soundShareCard.js'
import { captureSoundprint } from '../services/soundprintService.js'
import { useAuthStore } from '../stores/auth.js'
import { feedback } from '../services/feedbackService.js'

const presets = CITY_PRESETS
const auth = useAuthStore()
const engine = new SoundscapeEngine()
const signature = soundSignature
const describe = describeSounds

const selectedIds = ref([])
const dwellMs = ref(DEFAULT_DWELL_MS)
const playing = ref(false)
const paused = ref(false)
const activeIndex = ref(-1)
const progress = ref(0)
const nowPlayingText = ref('')
const errorMessage = ref('')

let rafId = 0
let entries = []
let startedAt = 0
let pausedAt = 0
let advancing = false

/* ---------------- 分享卡 ---------------- */

const shareOpen = ref(false)
const shareReady = ref(false)
const shareError = ref('')
const downloadBusy = ref(false)
const copyBusy = ref(false)
const shareCanvas = ref(null)
let shareBlob = null

const shareAlt = computed(() => {
  const text = cardText(route.value)
  return text.peak
    ? `${text.title}，${text.stopCount} 站；${text.peak}`
    : `${text.title}，${text.stopCount} 站`
})

function toggleShareCard() {
  shareOpen.value = !shareOpen.value
  if (shareOpen.value) renderPreview()
  else shareReady.value = false
}

/**
 * 预览用 <canvas> 现画，避免生成额外的大图占用内存。
 * 只有下载/复制时才用 renderShareCard 导出 PNG。
 */
async function renderPreview() {
  shareError.value = ''
  shareReady.value = false
  await nextTick()
  const canvas = shareCanvas.value
  if (!canvas) return
  try {
    const layout = layoutShareCard(route.value)
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = layout.width * scale
    canvas.height = layout.height * scale
    const context = canvas.getContext('2d')
    if (!context) throw new Error('当前浏览器不支持画布绘制，无法生成分享卡')
    context.scale(scale, scale)
    drawShareCard(context, route.value, { layout })
    shareReady.value = true
  } catch (error) {
    shareError.value = error.message
  }
}

async function ensureShareBlob() {
  if (shareBlob) return shareBlob
  const rendered = await renderShareCard(route.value)
  if (!rendered) throw new Error('当前浏览器不支持画布绘制，无法生成分享卡')
  shareBlob = rendered.blob
  return shareBlob
}

async function downloadShareCard() {
  if (downloadBusy.value) return
  downloadBusy.value = true
  let url = ''
  try {
    const blob = await ensureShareBlob()
    url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = shareFileName(route.value)
    link.click()
    feedback.success('分享卡已保存')
  } catch (error) {
    feedback.error(error.message)
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 10000)
    downloadBusy.value = false
  }
}

async function copyShareImage() {
  if (copyBusy.value) return
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    feedback.warning('这个浏览器不支持复制图片，请用「保存为图片」')
    return
  }
  copyBusy.value = true
  try {
    const blob = await ensureShareBlob()
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    feedback.success('分享卡已复制到剪贴板')
  } catch {
    // 权限被拒或格式不支持时，退回下载路径，而不是把原样错误抛给用户。
    feedback.warning('复制失败，可以改用「保存为图片」')
  } finally {
    copyBusy.value = false
  }
}

const route = computed(() => buildRoute(
  selectedIds.value.map(id => findCityPreset(id)).filter(Boolean)
    .map(preset => ({ city: preset.city, spot: preset.spot, presetId: preset.id, sounds: preset.sounds })),
  { dwellMs: dwellMs.value }
))
const summary = computed(() => summarizeRoute(route.value))

/** 条形图对读屏用户没有意义，给它一句话概括。 */
function barLabels(sounds) {
  return '声学特征：' + signature(sounds).map(item => `${item.label} ${Math.round(item.value * 100)}`).join('，')
}

function toggleCity(id) {
  if (playing.value) return
  const index = selectedIds.value.indexOf(id)
  if (index === -1) selectedIds.value.push(id)
  else selectedIds.value.splice(index, 1)
}

function clearRoute() {
  if (playing.value) return
  selectedIds.value = []
}

function move(index, delta) {
  const target = index + delta
  if (target < 0 || target >= selectedIds.value.length) return
  const list = [...selectedIds.value]
  ;[list[index], list[target]] = [list[target], list[index]]
  selectedIds.value = list
}

function remove(index) {
  selectedIds.value = selectedIds.value.filter((_, i) => i !== index)
}

/* ---------------- 播放 ---------------- */

function resetPlayback() {
  cancelAnimationFrame(rafId)
  rafId = 0
  startedAt = 0
  pausedAt = 0
  entries = []
  activeIndex.value = -1
  progress.value = 0
  nowPlayingText.value = ''
  paused.value = false
  advancing = false
}

function stopRoute() {
  engine.stop()
  playing.value = false
  resetPlayback()
}

/** 暂停：按已走过的时长冻结进度，音频淡出但上下文保留。 */
function pauseRoute() {
  if (!playing.value || paused.value) return
  cancelAnimationFrame(rafId)
  rafId = 0
  pausedAt += performance.now() - startedAt
  paused.value = true
  engine.stop()
  nowPlayingText.value = '已暂停'
}

/** 继续：把音频恢复到当前站，再从冻结处接着往下走。 */
async function resumeRoute() {
  if (!paused.value) return
  const stop = route.value[activeIndex.value]
  if (!stop) { stopRoute(); return }
  const started = engine.start(stop.sounds)
  if (!started) {
    errorMessage.value = '当前浏览器无法创建音频上下文，请检查是否允许播放声音。'
    stopRoute()
    return
  }
  paused.value = false
  startedAt = performance.now()
  nowPlayingText.value = describeStop(stop)
  tick()
}

function togglePlayback() {
  if (paused.value) return resumeRoute()
  if (playing.value) return pauseRoute()
  return toggleRoute()
}

async function toggleRoute() {
  if (playing.value || paused.value) { stopRoute(); return }
  const list = route.value
  if (!list.length) return
  entries = timeline(list)
  const started = engine.start(list[0].sounds)
  if (!started) {
    errorMessage.value = '当前浏览器无法创建音频上下文，请检查是否允许播放声音。'
    return
  }
  errorMessage.value = ''
  playing.value = true
  paused.value = false
  pausedAt = 0
  activeIndex.value = 0
  startedAt = performance.now()
  nowPlayingText.value = describeStop(list[0])
  tick()
}

function describeStop(stop) {
  return `${stop.city} · ${stop.spot} — ${describeSounds(stop.sounds)}`
}

async function tick() {
  if (!playing.value || paused.value) return
  // 进入下一页时 startedAt 会被重置，这里要减掉已经走过的时长。
  const elapsed = pausedAt + (performance.now() - startedAt)
  const position = positionAt(entries, elapsed)
  progress.value = position.progress
  if (position.finished) {
    // 末站播完就收尾，不循环。
    stopRoute()
    feedback.info('听觉旅行结束')
    return
  }
  if (position.index !== activeIndex.value && !advancing) {
    advancing = true
    const stop = route.value[position.index]
    activeIndex.value = position.index
    nowPlayingText.value = describeStop(stop)
    try {
      await engine.transitionTo(stop.sounds)
    } finally {
      advancing = false
    }
  }
  rafId = requestAnimationFrame(tick)
}

async function playSingle(stop) {
  if (playing.value || paused.value) return
  const started = engine.start(stop.sounds)
  if (!started) {
    errorMessage.value = '当前浏览器无法创建音频上下文，请检查是否允许播放声音。'
    return
  }
  errorMessage.value = ''
  playing.value = true
  paused.value = false
  pausedAt = 0
  activeIndex.value = stop.index
  nowPlayingText.value = describeStop(stop)
  // 单站播放沿用同一条时间轴，只保留该站的停留窗口。
  entries = [{ index: stop.index, startMs: 0, endMs: stop.dwellMs, dwellMs: stop.dwellMs }]
  startedAt = performance.now()
  tick()
}

/* ---------------- 保存为足迹 ---------------- */

function saveRouteAsPrint() {
  if (!auth.isAuthenticated) return
  try {
    const cities = route.value.map(stop => stop.city).join(' → ')
    const saved = captureSoundprint({
      city: cities.slice(0, 120),
      spot: '声音地图 · ' + route.value.length + ' 站',
      mood: summary.value.text,
      presetId: '',
      sounds: route.value[0].sounds,
      note: route.value.map(stop => `${stop.city}/${stop.spot}`).join(' → ')
    })
    feedback.success(`已保存为足迹：${saved.city}`)
  } catch (error) {
    feedback.error(error.message)
  }
}

watch(selectedIds, () => {
  if (playing.value || paused.value) stopRoute()
  shareBlob = null
  // 分享卡一旦打开就保持打开：清空到重新选城的整个过程都不用用户再点一次。
  // 但清空时要先把画布收起来，否则 v-show 会留着 0 尺寸的旧快照。
  if (!route.value.length) {
    shareReady.value = false
    return
  }
  if (shareOpen.value) renderPreview()
}, { deep: true })

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  engine.destroy()
})
</script>

<style scoped>
.sound-route { width: min(1100px, 94%); margin: 0 auto; padding: 20px 0 48px; color: var(--text-main); }
.header-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.route-error { padding: 10px 14px; border-radius: var(--radius-sm); background: #fdecea; color: #8b1a1a; }

.picker { margin: 12px 0 24px; }
.picker h2 { font-size: 15px; color: var(--text-secondary); margin: 0 0 12px; font-weight: 600; text-align: left; }
.chips { display: flex; flex-wrap: wrap; gap: 10px; }
.chip { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 12px 16px; text-align: left; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); color: inherit; transition: all .2s; }
.chip:hover { border-color: var(--primary); }
.chip.active { border-color: var(--primary); background: #f0f3ff; box-shadow: var(--shadow-card); }
.chip-order { position: absolute; top: -8px; right: -8px; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; background: var(--primary); color: #fff; font-size: 12px; font-weight: 700; }
.chip-city { font-weight: 700; }
.chip-spot { font-size: 12px; color: var(--text-muted); }
.picker-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 14px; }
.picker-actions :deep(.ui-control) { height: 36px; }
.dwell { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-secondary); height: 36px; }
.dwell select { height: 36px; padding: 0 8px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: #fff; }

/* ---------- 分享卡 ---------- */
.share { margin: 0 0 24px; padding: 18px; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); }
.share-head h2 { margin: 0 0 4px; font-size: 16px; color: var(--text-main); }
.share-head p { margin: 0 0 14px; font-size: 13px; color: var(--text-muted); }
.share-body { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 20px; align-items: start; }
.share-preview { position: relative; }
.share-canvas { display: block; width: 100%; height: auto; border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-card); }
.share-note { margin: 10px 0 0; font-size: 13px; color: var(--text-muted); }
.share-side { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.share-summary { margin: 0; font-size: 14px; color: var(--text-secondary); line-height: 1.7; }
.share-side :deep(.ui-control) { min-width: 132px; }
.share-hint { margin: 0; font-size: 12px; color: var(--text-muted); }

@media (max-width: 760px) {
  .share-body { grid-template-columns: minmax(0, 1fr); }
  .share-preview { max-width: 320px; }
}

.empty { color: var(--text-muted); font-size: 14px; }

.summary { display: flex; flex-wrap: wrap; gap: 12px; align-items: baseline; padding: 12px 16px; background: #f4f7ff; border-radius: var(--radius); margin-bottom: 16px; }
.summary strong { font-size: 14px; }
.peak { font-size: 12px; color: var(--text-muted); }

.stops { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.stop { padding: 16px; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); transition: border-color .3s, box-shadow .3s; }
.stop.current { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(67, 97, 238, .12), var(--shadow-card); }
.stop-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.stop-no { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: var(--gradient-primary); color: #fff; font-size: 13px; font-weight: 700; flex-shrink: 0; }
.stop-title { display: flex; flex-direction: column; min-width: 0; }
.stop-title strong { font-size: 16px; }
.stop-title small { color: var(--text-muted); font-size: 12px; }
.listen { margin-left: auto; padding: 6px 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: #fff; color: var(--text-secondary); font-size: 12px; }
.listen:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.stop-actions { display: flex; gap: 8px; }
.link-btn { background: none; border: 0; padding: 2px 4px; color: var(--primary); font-size: 13px; }
.link-btn.danger { color: var(--danger); }
.link-btn:disabled { color: var(--text-muted); cursor: default; }

.shifts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 10px 0 8px; }
.shift-title { font-size: 12px; color: var(--text-muted); }
.shift-start { margin: 10px 0 8px; font-size: 13px; color: var(--text-secondary); line-height: 1.6; }
.shift-start .shift-title { display: inline-block; margin-right: 6px; padding: 1px 7px; border-radius: 10px; background: #eef1f8; }
.shift { font-size: 12px; padding: 2px 8px; border-radius: 10px; }
.shift.up { background: #eef5f0; color: #245b49; }
.shift.down { background: #fdf0ee; color: #8b3a2a; }

.bars { display: flex; gap: 4px; height: 26px; align-items: flex-end; margin-top: 10px; }
.bars i { flex: 1; background: linear-gradient(180deg, var(--primary) 0%, var(--primary-3) 100%); border-radius: 2px 2px 0 0; opacity: .75; }

.progress { height: 3px; background: #e8ecf5; border-radius: 2px; margin-top: 10px; overflow: hidden; }
.progress-fill { display: block; height: 100%; background: var(--gradient-primary); transition: width .2s linear; }

.now-playing { margin-top: 16px; padding: 10px 14px; border-left: 3px solid var(--primary); background: #f7f9ff; font-size: 13px; color: var(--text-secondary); }

@media (max-width: 560px) {
  .listen { margin-left: 0; width: 100%; }
  .stop-head { gap: 8px; }
}
</style>
