<template>
  <div class="soundscape">
    <PageHeader
      title="城市声景"
      subtitle="用六个声学参数为一座城市调音，声音由浏览器实时合成，不含任何录音素材。"
    >
      <RouterLink to="/soundscape/route" class="ui-control route-link">去声音地图</RouterLink>
      <button
        type="button"
        class="ui-control ui-primary play-toggle"
        :aria-pressed="playing ? 'true' : 'false'"
        :disabled="!supported"
        @click="toggle"
      >
        {{ supported ? (playing ? '停下' : '开始聆听') : '浏览器不支持 Web Audio' }}
      </button>
    </PageHeader>

    <p v-if="errorMessage" class="soundscape-error" role="alert">{{ errorMessage }}</p>

    <div class="layout">
      <!-- 左：城市选择 -->
      <section class="cities" aria-label="城市声景预设">
        <h2>选一座城</h2>
        <button
          v-for="preset in presets"
          :key="preset.id"
          type="button"
          class="city-chip"
          :class="{ active: preset.id === activeId }"
          :aria-pressed="preset.id === activeId ? 'true' : 'false'"
          @click="selectPreset(preset)"
        >
          <span class="city-name">{{ preset.city }}</span>
          <span class="city-spot">{{ preset.spot }}</span>
          <span class="city-mood">{{ preset.mood }}</span>
        </button>
      </section>

      <!-- 中：调音台 -->
      <section class="console" aria-label="声景调音台">
        <div class="console-head">
          <h2>{{ current.city }} · {{ current.spot }}</h2>
          <p class="console-note">{{ playing ? describe(sounds) : current.note }}</p>
        </div>

        <div class="knobs">
          <label v-for="control in controls" :key="control.key" class="knob" :class="{ dim: sounds[control.key] < 0.02 }">
            <span class="knob-label">
              <component :is="icons[control.key]" aria-hidden="true" />
              {{ control.label }}
              <small>{{ control.band }}</small>
            </span>
            <input
              v-model.number="sounds[control.key]"
              type="range"
              min="0"
              max="1"
              step="0.01"
              :aria-label="control.label"
              :disabled="!playing"
              @input="onAdjust(control.key)"
            />
            <span class="knob-value">{{ Math.round(sounds[control.key] * 100) }}</span>
          </label>
        </div>

        <div class="console-actions">
          <button type="button" class="ui-control" :disabled="!dirty" @click="resetToPreset">恢复预设</button>
          <button type="button" class="ui-control" :disabled="!playing" @click="regenerate">换一个随机微调</button>
          <button type="button" class="ui-control ui-primary" :disabled="!auth.isAuthenticated || saving" @click="record">
            {{ auth.isAuthenticated ? (saving ? '保存中…' : '留下声音足迹') : '登录后可留下足迹' }}
          </button>
        </div>
        <p v-if="!auth.isAuthenticated" class="hint">声音足迹按账号保存，登录后可记录今天听到的声景。</p>
      </section>

      <!-- 右：足迹 -->
      <section class="prints" aria-label="我的声音足迹">
        <h2>我的声音足迹 <span class="count">{{ prints.length }}</span></h2>
        <p v-if="!prints.length" class="empty">还没有足迹。停下来听一段，再把它留在这里。</p>
        <ul v-else class="print-list">
          <li v-for="print in prints" :key="print.id" class="print-card">
            <div class="print-top">
              <strong>{{ print.city }}</strong>
              <span>{{ print.spot || '未记录地点' }}</span>
            </div>
            <p class="print-desc">{{ print.description }}</p>
            <div class="print-bars" aria-hidden="true">
              <i v-for="item in signature(print.sounds)" :key="item.key" :style="{ height: Math.round(item.value * 100) + '%' }"></i>
            </div>
            <div class="print-foot">
              <time :datetime="print.capturedAt">{{ formatTime(print.capturedAt) }}</time>
              <button type="button" class="link-btn" @click="replay(print)">重听</button>
              <button type="button" class="link-btn danger" @click="removePrint(print)">删除</button>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import PageHeader from '../../../shared/ui/PageHeader.vue'
import Droplets from '~icons/lucide/droplets'
import Wind from '~icons/lucide/wind'
import Users from '~icons/lucide/users'
import Bird from '~icons/lucide/bird'
import Waves from '~icons/lucide/waves'
import Bell from '~icons/lucide/bell'
import { SoundscapeEngine, CONTROLS, normalizeSounds, describeSounds, soundSignature } from '../soundscape.js'
import { CITY_PRESETS, findCityPreset } from '../soundscapes.js'
import { readSoundprints, captureSoundprint, removeSoundprint } from '../soundprintService.js'
import { useAuthStore } from '../../../stores/auth.js'
import { feedback } from '../../../services/feedbackService.js'

const icons = { humidity: Droplets, wind: Wind, crowd: Users, birds: Bird, water: Waves, bells: Bell }
const controls = CONTROLS
const presets = CITY_PRESETS
const auth = useAuthStore()

const engine = new SoundscapeEngine()
const supported = ref(engine.supported)
const playing = ref(false)
const activeId = ref(presets[0].id)
const errorMessage = ref('')
const saving = ref(false)
const prints = ref([])

const current = computed(() => findCityPreset(activeId.value) || presets[0])
const sounds = reactive(normalizeSounds(current.value.sounds))
const dirty = computed(() => CONTROLS.some(control => Math.abs(sounds[control.key] - normalizeSounds(current.value.sounds)[control.key]) > 0.001))

const describe = soundsValue => describeSounds(soundsValue)
const signature = soundSignature
const formatTime = stamp => new Date(stamp).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

function applyPreset(preset) {
  const normalized = normalizeSounds(preset.sounds)
  for (const key of Object.keys(sounds)) sounds[key] = normalized[key]
}

function loadPrints() {
  try {
    prints.value = readSoundprints().prints
    errorMessage.value = ''
  } catch (error) {
    prints.value = []
    errorMessage.value = error.message
  }
}

function selectPreset(preset) {
  activeId.value = preset.id
  applyPreset(preset)
  if (playing.value) engine.update(sounds)
}

function toggle() {
  if (playing.value) {
    engine.stop()
    playing.value = false
    return
  }
  const started = engine.start(sounds)
  if (!started) {
    errorMessage.value = '当前浏览器无法创建音频上下文，请检查浏览器是否允许音频播放。'
    return
  }
  errorMessage.value = ''
  playing.value = true
}

function onAdjust() {
  if (playing.value) engine.update(sounds)
}

function resetToPreset() {
  applyPreset(current.value)
  onAdjust()
}

function regenerate() {
  for (const control of CONTROLS) {
    const base = normalizeSounds(current.value.sounds)[control.key]
    sounds[control.key] = Math.min(1, Math.max(0, base + (Math.random() - 0.5) * 0.3))
  }
  onAdjust()
}

function replay(print) {
  activeId.value = print.presetId && findCityPreset(print.presetId) ? print.presetId : activeId.value
  for (const key of Object.keys(sounds)) sounds[key] = print.sounds[key] ?? sounds[key]
  if (!playing.value) {
    engine.start(sounds)
    playing.value = true
  } else {
    engine.update(sounds)
  }
}

function record() {
  if (!auth.isAuthenticated) return
  saving.value = true
  try {
    const saved = captureSoundprint({
      city: current.value.city,
      spot: current.value.spot,
      mood: current.value.mood,
      presetId: current.value.id,
      sounds: { ...sounds }
    })
    prints.value = [saved, ...prints.value]
    feedback.success('这段声音已经留在你的足迹里')
  } catch (error) {
    feedback.error(error.message)
  } finally {
    saving.value = false
  }
}

function removePrint(print) {
  try {
    removeSoundprint(print.id)
    prints.value = prints.value.filter(item => item.id !== print.id)
    feedback.info('已删除这条足迹')
  } catch (error) {
    feedback.error(error.message)
  }
}

watch(() => auth.user?.id, loadPrints, { immediate: true })

onBeforeUnmount(() => {
  engine.destroy()
  playing.value = false
})

defineExpose({ sounds, playing })
</script>

<style scoped>
.soundscape { width: min(1240px, 94%); margin: 0 auto; padding: 28px 0 72px; color: var(--text-main); }
.soundscape-error { padding: 10px 14px; border-radius: var(--radius-sm); background: #fbf1ee; border: 1px solid #e6c7c0; border-left: 2px solid var(--danger); color: var(--danger); font-size: 13.5px; }
.play-toggle { min-width: 120px; }
.route-link { text-decoration: none; display: inline-flex; align-items: center; }
.layout { display: grid; grid-template-columns: 240px minmax(0, 1fr) 340px; gap: 20px; align-items: start; margin-top: 8px; }

.cities h2, .console h2, .prints h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding-left: 10px;
  border-left: 2px solid var(--gold);
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 600;
  color: var(--text-main);
}
.cities { display: flex; flex-direction: column; gap: 8px; }
.city-chip {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  text-align: left;
  background: var(--paper-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: inherit;
  transition: border-color .18s ease, background .18s ease;
}
.city-chip:hover { border-color: var(--primary); box-shadow: none; }
.city-chip.active { border-color: var(--primary); background: var(--paper-sunken); box-shadow: none; }
.city-name { font-family: var(--font-serif); font-weight: 600; }
.city-spot { font-size: 13px; color: var(--primary); }
.city-mood { font-size: 12px; color: var(--text-muted); }

.console { padding: 22px; background: var(--paper-card); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: none; }
.console-head h2 { margin-bottom: 6px; }
.console-note { margin: 0 0 18px; font-size: 13px; color: var(--text-secondary); min-height: 2.6em; }
.knobs { display: grid; gap: 10px; }
.knob { display: grid; grid-template-columns: 132px minmax(0, 1fr) 40px; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px dashed var(--border); transition: opacity .2s; }
.knob:last-child { border-bottom: 0; }
.knob.dim { opacity: .45; }
.knob-label { display: flex; align-items: center; gap: 6px; font-size: 14px; }
.knob-label small { color: var(--text-muted); font-size: 11px; }
.knob input[type=range] { width: 100%; accent-color: var(--primary); }
.knob-value { font-variant-numeric: tabular-nums; text-align: right; color: var(--text-main); font-size: 13px; font-weight: 600; }
.console-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); }
.hint { margin: 10px 0 0; font-size: 12px; color: var(--text-muted); }

.count { font-size: 12px; color: var(--text-muted); font-weight: 400; font-family: var(--font-serif); }
.prints .empty {
  margin: 0;
  padding: 24px 16px;
  text-align: center;
  font-size: 13px;
  line-height: 1.8;
  color: var(--text-secondary);
  background: var(--paper-sunken);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
}
.print-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; max-height: 70vh; overflow: auto; }

/* 空足迹：占住右栏高度，避免整页右半边留白 */
.prints .empty { min-height: 168px; display: grid; place-items: center; padding: 32px 20px; }
.print-card { padding: 12px 14px; background: var(--paper-card); border: 1px solid var(--border); border-radius: var(--radius); transition: border-color .18s ease; }
.print-card:hover { border-color: var(--border-strong); }
.print-top { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
.print-top strong { font-family: var(--font-serif); }
.print-top span { color: var(--text-muted); }
.print-desc { margin: 6px 0; font-size: 12px; color: var(--text-secondary); }
.print-bars { display: flex; gap: 3px; height: 26px; align-items: flex-end; margin: 8px 0; }
.print-bars i { flex: 1; background: var(--primary); border-radius: 1px 1px 0 0; min-height: 2px; opacity: .75; }
.print-foot { display: flex; gap: 10px; align-items: center; font-size: 12px; color: var(--text-muted); }
.link-btn { background: none; border: 0; padding: 0; color: var(--primary); font-size: 12px; }
.link-btn:hover { color: var(--primary-3); text-decoration: underline; }
.link-btn.danger { color: var(--danger); }

@media (max-width: 1080px) {
  .layout { grid-template-columns: 1fr; }
  .cities { flex-direction: row; flex-wrap: wrap; }
  .city-chip { flex: 1 1 160px; }
}
@media (max-width: 560px) {
  .soundscape { width: min(1240px, 100%); padding: 20px 14px 56px; }
  .console { padding: 18px 14px; }
  .knob { grid-template-columns: 1fr 36px; }
  .knob-label { grid-column: 1 / -1; }
}
</style>
