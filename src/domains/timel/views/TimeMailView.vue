/**
 * 时序信笺：把「过去的此刻」编码成一封要等一段时间才能拆开的信。
 *
 * 页面结构（三栏，手机纵向堆叠）：
 *   1. 投递亭：选时区、看此刻在当地的四组印戳，写印刷体四行地址与正文，选投递日。
 *   2. 信封预览 / 拆信：信封正面按真实数据排版，开启后翻出信纸。
 *   3. 邮袋：未到期的信留在「未来待开启」，到期后进入「已可开启」，未读有角标。
 *
 * 不依赖任何后端、地图、音频或第三方服务：全部是本地确定性计算，
 * 因此不需要联网、不需要额外密钥，也不会向外部发送信件内容。
 */
<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import PageHeader from '../../../shared/ui/PageHeader.vue'
import Seedling from '~icons/lucide/sprout'
import Stamp from '~icons/lucide/stamp'
import PackageOpen from '~icons/lucide/package-open'
import Clock from '~icons/lucide/clock-3'
import Lock from '~icons/lucide/lock'
import Send from '~icons/lucide/send'
import Trash from '~icons/lucide/trash-2'
import { useAuthStore } from '../../../stores/auth.js'
import { feedback } from '../../../services/feedbackService.js'
import {
  readLetters, sendLetter, openLetter, removeLetter
} from '../timelService.js'
import {
  ADDRESS_FIELDS, MAX_BODY, horizonOptions, printMark,
  checkDeliveryDay, letterState, groupLetters, coverLines, excerpt, serialOf
} from '../timel.js'
import { TIME_ZONES, decodePostmark, postmarkGap, formatGap } from '../postmark.js'
import { isoDay, dayFromNow } from '../timeCodes.js'

const auth = useAuthStore()
const MAX_TOPIC = 40
const STORAGE_TOPIC = 'timel:last-topic'
const TOPIC_HINTS = ['写给三个月后的我', '写给同行的你', '写给还没出生的孩子', '写给要搬走的邻居']

const zones = TIME_ZONES
const fields = ADDRESS_FIELDS
const presets = horizonOptions()
const letters = ref([])
const storageError = ref('')
const nowTick = ref(Date.now())
const saving = ref(false)
const opening = ref('')

const form = reactive({
  zone: 'Asia/Shanghai',
  topic: '',
  to: '',
  place: '',
  weather: '',
  scent: '',
  body: '',
  dayUtc: dayFromNow(7)
})
const formError = reactive({ to: '', body: '', day: '', other: '' })
const viewing = ref(null)
const activeLetter = computed(() => letters.value.find(letter => letter.id === viewing.value) || null)
const activeState = computed(() => (activeLetter.value ? letterState(activeLetter.value, nowTick.value) : null))

let timer = null

/** 此刻在所选时区的四组印戳；页面每 10 秒刷新一次，信封始终跟着真实时间走。 */
const mark = computed(() => printMark(nowTick.value, form.zone))
const zoneInfo = computed(() => zones.find(zone => zone.id === form.zone) || zones[0])

const buckets = computed(() => groupLetters(letters.value, nowTick.value))
/** 未读数直接来自分组结果，和列表里显示的信件保持一致。 */
const unreadCount = computed(() => buckets.value.unread)

/** 逆向译码小卡片：输入别人抄来的印戳，立刻翻译回钟点与时辰。 */
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const decodeInput = reactive({ zone: 'Asia/Shanghai', clock: '08:00', weekday: '周四' })
const decoded = computed(() => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(decodeInput.clock.trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  try {
    return decodePostmark({ zone: decodeInput.zone, minuteOfDay: hour * 60 + minute, weekday: decodeInput.weekday })
  } catch {
    return null
  }
})
const gapFromNow = computed(() => (decoded.value ? formatGap(postmarkGap(decoded.value, mark.value)) : ''))

const spanDays = computed(() => Math.max(1, Math.round((form.dayUtc - dayFromNow(0)) / 86400000)))
const deliveryHint = computed(() => `将在当地 ${isoDay(form.dayUtc)} 12:00 之后可拆（${spanDays.value} 天）`)
const nextSerial = computed(() => serialOf(letters.value.length + 1))

const coverPreview = computed(() => coverLines({ address: { to: form.to, place: form.place, weather: form.weather, scent: form.scent } }))

function load() {
  try {
    letters.value = readLetters().letters
    storageError.value = ''
  } catch (error) {
    letters.value = []
    storageError.value = error.message
  }
}

function selectZone(id) {
  form.zone = id
  formError.other = ''
}

function fillTopic(topic) {
  form.topic = topic
  formError.other = ''
}

function clearError(key) { formError[key] = '' }

function validateForm() {
  formError.to = ''
  formError.body = ''
  formError.day = ''
  formError.other = ''
  if (!form.to.trim()) formError.to = '请先填写「寄给谁」'
  if (!form.body.trim()) formError.body = '信纸还是空的，写上几句话再投递'
  else if (form.body.trim().length > MAX_BODY) formError.body = `正文最多 ${MAX_BODY} 字`
  try {
    checkDeliveryDay(form.dayUtc)
  } catch (error) {
    formError.day = error.message
  }
  return !formError.to && !formError.body && !formError.day
}

function submit() {
  if (!auth.isAuthenticated) return
  if (!validateForm()) {
    focusFirstError()
    return
  }
  saving.value = true
  try {
    const entryAt = Date.now()
    const letter = sendLetter({
      zone: form.zone,
      to: form.to,
      place: form.place,
      weather: form.weather,
      scent: form.scent,
      body: form.body,
      dayUtc: form.dayUtc,
      entryAt,
      mark: printMark(entryAt, form.zone)
    })
    letters.value = readLetters().letters
    viewing.value = null
    form.body = ''
    form.topic = form.topic.trim()
    rememberTopic(form.topic)
    feedback.success(`信封已封好：投递 ${letter.mark.civilDay} ${letter.mark.clock}，${isoDay(letter.dayUtc)} 12:00 后可拆`)
  } catch (error) {
    formError.other = error.message
    feedback.error(error.message)
  } finally {
    saving.value = false
  }
}

function focusFirstError() {
  // 没有 DOM 时（例如服务端渲染）只是把焦点交给可见的错位提示，不报错。
  if (typeof document === 'undefined') return
  const target = document.querySelector('.timel .field-error')
  if (target && typeof target.focus === 'function') target.focus()
}

function rememberTopic(topic) {
  try {
    if (topic) localStorage.setItem(STORAGE_TOPIC, topic)
    else localStorage.removeItem(STORAGE_TOPIC)
  } catch { /* 题目只是便利项，存不下就不存。 */ }
  form.topic = topic
}

function restoreTopic() {
  try { form.topic = localStorage.getItem(STORAGE_TOPIC) || '' } catch { form.topic = '' }
}

/**
 * 拆开一封信。时间判据统一用页面上的 `nowTick`（与列表里显示的状态同源），
 * 拆开后顺手把时钟对齐到真实时刻，避免状态与提示互相矛盾。
 */
function open(letter) {
  if (opening.value) return
  opening.value = letter.id
  try {
    const now = Math.max(nowTick.value, Date.now())
    const updated = openLetter(letter.id, now)
    nowTick.value = now
    // 重新读一次：同一标签页之外若有别的写入，以存储中的最新版本为准。
    letters.value = readLetters().letters
    viewing.value = updated.id
    feedback.info(updated.openedAt ? '信封已拆开' : '已打开这封信')
  } catch (error) {
    feedback.error(error.message)
  } finally {
    opening.value = ''
  }
}

function closeView() { viewing.value = null }

function remove(letter) {
  try {
    removeLetter(letter.id)
    letters.value = letters.value.filter(item => item.id !== letter.id)
    if (viewing.value === letter.id) viewing.value = null
    feedback.info('已删除这封信')
  } catch (error) {
    feedback.error(error.message)
  }
}

function applyPreset(option) {
  form.dayUtc = option.dayUtc
  formError.day = ''
}

function clearTopic() { rememberTopic('') }

function stateLabel(letter) {
  const state = letterState(letter, nowTick.value)
  if (state.status === 'sealed') return `${state.dayUntil} 天后可拆`
  return letter.openedAt ? '读过了' : state.label
}

const formatLocal = (stamp, zone) => {
  if (!Number.isFinite(stamp)) return ''
  try {
    return new Intl.DateTimeFormat('zh-CN', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(stamp))
  } catch {
    return new Date(stamp).toISOString()
  }
}

function onVisible() {
  if (document.visibilityState === 'visible') nowTick.value = Date.now()
}

watch(() => auth.user?.id, () => { load(); restoreTopic() }, { immediate: true })

onMounted(() => {
  timer = setInterval(() => { nowTick.value = Date.now() }, 10000)
  document.addEventListener('visibilitychange', onVisible)
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
})

defineExpose({
  mark, form, formError, letters, buckets, unreadCount, submit, open, remove, decoded, activeLetter, activeState,
  presets, selectZone, applyPreset, restoreTopic, rememberTopic, clearTopic, fillTopic, closeView,
  validateForm, nextSerial, coverPreview, nowTick, storageError
})
</script>

<template>
  <div class="timel">
    <PageHeader title="时序信笺" subtitle="把此刻写成信封背面的四行地址，存到未来的某一天；到日子之前，连自己也拆不开。">
      <span class="now-chip" aria-live="polite">
        <Clock aria-hidden="true" />
        此处 {{ mark.timeOfDay }} · {{ mark.branch }}时 {{ mark.clock }} · 干支 {{ mark.ganzhi }}
      </span>
    </PageHeader>

    <p v-if="storageError" class="timel-error" role="alert">{{ storageError }}</p>
    <p v-if="!auth.isAuthenticated" class="timel-error" role="alert">
      时序信笺按账号保存，请先 <router-link :to="{ path: '/login', query: { redirect: '/timel' } }">登录</router-link> 后再投递。
    </p>

    <div class="layout">
      <!-- 甲：投递亭 -->
      <section class="booth" aria-label="投递亭">
        <h2><Seedling aria-hidden="true" /> 投递亭</h2>

        <div class="zone-picker" role="radiogroup" aria-label="投递时区">
          <button v-for="zone in zones" :key="zone.id" type="button" role="radio" :aria-checked="form.zone === zone.id ? 'true' : 'false'" class="zone-chip" :class="{ active: form.zone === zone.id }" @click="selectZone(zone.id)">
            {{ zone.city }}
          </button>
        </div>

        <div class="mark-board">
          <h3>{{ zoneInfo.city }} · {{ mark.civilDay }} · {{ mark.weekday }}</h3>
          <dl>
            <div><dt>干支</dt><dd>{{ mark.ganzhi }} · {{ mark.animal }}</dd></div>
            <div><dt>地支时辰</dt><dd>{{ mark.branch }}时 · {{ mark.branchWindow }}</dd></div>
            <div><dt>日内序数</dt><dd>{{ mark.anking }}</dd></div>
            <div><dt>钟面 · 偏移</dt><dd>{{ mark.clock }} · {{ mark.offset }}</dd></div>
          </dl>
          <p class="mark-note">这四组数字会原样印在新信封的正面。投递日当天当地 12:00 之后，它才允许被拆开。</p>
        </div>

        <div class="topics">
          <label for="timel-topic" class="field-label">给自己一个题目（可留空，只在本机记住）</label>
          <div class="topic-row">
            <input id="timel-topic" v-model="form.topic" type="text" :maxlength="MAX_TOPIC" placeholder="例如：写给三个月后的我" />
            <button type="button" class="link-btn" :disabled="!form.topic" @click="clearTopic">清除</button>
          </div>
          <div class="topic-hints">
            <button v-for="hint in TOPIC_HINTS" :key="hint" type="button" class="hint-chip" @click="fillTopic(hint)">{{ hint }}</button>
          </div>
        </div>

        <div class="address">
          <h3>四行印成铅字的地址</h3>
          <div v-for="field in fields" :key="field.key" class="field-row">
            <label :for="'timel-' + field.key" class="field-label">{{ field.label }}</label>
            <input :id="'timel-' + field.key" v-model="form[field.key]" type="text" :maxlength="field.max" :placeholder="field.placeholder" @input="clearError('to')" />
          </div>
          <p v-if="formError.to" class="field-error" tabindex="-1" role="alert">{{ formError.to }}</p>
        </div>

        <div class="body">
          <label for="timel-body" class="field-label">现在的你，想对未来的你说什么</label>
          <textarea id="timel-body" v-model="form.body" rows="8" :maxlength="MAX_BODY" placeholder="写下今天真正发生的事：你坐在哪里、天气怎样、心里在担心什么。未来的人更需要细节，而不是口号。" @input="clearError('body')"></textarea>
          <div class="body-meta">
            <span :class="{ over: form.body.length > MAX_BODY }">{{ form.body.length }} / {{ MAX_BODY }}</span>
          </div>
          <p v-if="formError.body" class="field-error" tabindex="-1" role="alert">{{ formError.body }}</p>
        </div>

        <div class="delivery">
          <h3>投递到哪一天</h3>
          <div class="preset-row">
            <button v-for="option in presets" :key="option.days" type="button" class="preset" :class="{ active: form.dayUtc === option.dayUtc }" @click="applyPreset(option)">
              {{ option.label }}
            </button>
          </div>
          <p class="delivery-hint">{{ deliveryHint }}</p>
          <p v-if="formError.day" class="field-error" tabindex="-1" role="alert">{{ formError.day }}</p>
        </div>

        <p v-if="formError.other" class="field-error" tabindex="-1" role="alert">{{ formError.other }}</p>

        <button type="button" class="ui-control ui-primary submit" :disabled="!auth.isAuthenticated || saving" @click="submit">
          <Send aria-hidden="true" /> {{ saving ? '封口中…' : '投入时光邮筒' }}
        </button>
      </section>

      <!-- 乙：信封 / 拆信 -->
      <section class="envelope" aria-label="信封预览与拆信">
        <h2><Stamp aria-hidden="true" /> {{ activeLetter ? '读信' : '信封正面' }}</h2>

        <template v-if="!activeLetter">
          <article class="cover">
            <div class="cover-top">
              <span class="postmark">{{ zoneInfo.city }} · {{ mark.offset }}</span>
              <span class="serial">{{ nextSerial }}</span>
            </div>
            <div class="prefix-block">
              <span class="prefix-char">{{ mark.branch }}</span>
              <span class="prefix-caption">地支时辰印</span>
            </div>
            <ul class="lines">
              <li v-for="field in coverPreview" :key="field.key">
                <small>{{ field.label }}</small>
                <span :class="{ filled: field.value }">{{ field.value || '待写' }}</span>
              </li>
            </ul>
            <dl class="fields">
              <div><dt>F · 投入</dt><dd>{{ mark.civilDay }} {{ mark.timeOfDay }} {{ mark.clock }} · {{ mark.anking }}</dd></div>
              <div><dt>L · 开启</dt><dd>{{ isoDay(form.dayUtc) }} 12:00 起可拆</dd></div>
            </dl>
            <!-- 信封正面只留「有多少字」，不引用正文：正文一旦落到纸面上，等于提前泄露给自己看。 -->
            <p v-if="form.body" class="quoted">· 一共 {{ form.body.length }} 字 ·</p>
            <p class="seal">{{ mark.ganzhi }} · 封存</p>
          </article>
          <p class="envelope-note">
            信封正面只在投递前显示这些字段。投递后，连信封上的字也会收进邮袋，只等开启日到来。
          </p>
        </template>

        <template v-else>
          <div class="reading">
            <div class="reading-head">
              <button type="button" class="link-btn" @click="closeView">返回邮袋</button>
              <span class="state">{{ activeState?.label }}</span>
            </div>
            <article class="paper">
              <div class="paper-file">
                <p class="paper-to">致：{{ activeLetter.address.to }}</p>
                <p class="paper-meta">
                  这封信的开启日被固定在 {{ isoDay(activeLetter.dayUtc) }} 12:00（{{ activeLetter.zone }}）；在那之前，任何人都拆不开。
                </p>
              </div>
              <div class="paper-body">{{ activeLetter.body }}</div>
              <div class="paper-foot">
                <p>封存于 {{ activeLetter.mark.civilDay }} {{ activeLetter.mark.timeOfDay }} {{ activeLetter.mark.clock }} · {{ activeLetter.mark.branch }}时 · {{ activeLetter.mark.anking }}</p>
                <p>首次拆开：{{ formatLocal(activeLetter.openedAt, activeLetter.zone) }}</p>
                <p class="paper-seal">{{ activeLetter.mark.ganzhi }} · {{ activeLetter.mark.anking }}</p>
              </div>
            </article>
          </div>
        </template>
      </section>

      <!-- 丙：邮袋 -->
      <section class="sack" aria-label="我的邮袋">
        <h2><PackageOpen aria-hidden="true" /> 邮袋 <span class="count">{{ buckets.total }}</span></h2>
        <p v-if="!buckets.total" class="empty">邮袋还是空的。在投递亭写完第一封信，它就会出现在这里。</p>

        <template v-else>
          <div class="bucket">
            <h3>已可开启 <span class="badge">{{ buckets.ready.length }}</span><em v-if="unreadCount">{{ unreadCount }} 封未读</em></h3>
            <article v-for="letter in buckets.ready" :key="letter.id" class="letter ready" :class="{ unread: !letter.openedAt }">
              <div class="letter-top">
                <strong>{{ letter.address.to }}</strong>
                <span class="state">{{ letter.openedAt ? '读过了' : '新' }}</span>
              </div>
              <p class="letter-sub">投递日 {{ isoDay(letter.dayUtc) }} · {{ letter.mark.branch }}时</p>
              <p class="letter-excerpt">
                <span v-if="letter.openedAt">{{ excerpt(letter.body, 60) }}</span>
                <span v-else>信纸还折着，拆开后才能读到。</span>
              </p>
              <div class="letter-actions">
                <button type="button" class="ui-control" :disabled="opening === letter.id" @click="open(letter)">
                  <PackageOpen aria-hidden="true" /> {{ letter.openedAt ? '再读一遍' : '拆开' }}
                </button>
                <button type="button" class="link-btn danger" @click="remove(letter)"><Trash aria-hidden="true" /> 删除</button>
              </div>
            </article>
          </div>

          <div class="bucket">
            <h3>未来待开启 <span class="badge">{{ buckets.sealed.length }}</span></h3>
            <article v-for="letter in buckets.sealed" :key="letter.id" class="letter sealed">
              <div class="letter-top"><strong>{{ letter.address.to }}</strong><span class="state"><Lock aria-hidden="true" /> {{ stateLabel(letter) }}</span></div>
              <p class="letter-sub">开启日 {{ isoDay(letter.dayUtc) }} 12:00 · {{ letter.mark.branch }}时</p>
              <div class="letter-actions">
                <button type="button" class="link-btn danger" @click="remove(letter)"><Trash aria-hidden="true" /> 删除</button>
              </div>
            </article>
          </div>
        </template>
      </section>
    </div>

    <!-- 逆向译码：把抄下来的印戳读回时间 -->
    <section class="decoder" aria-label="逆向译码">
      <h2>逆向译码</h2>
      <p class="decoder-note">如果别人只把信封背面的钟点抄给你，用这几行字把它读回来。注意：印戳不记录年份，所以译出的是同一个节气与钟点的任意一年。</p>
      <div class="decoder-grid">
        <div class="field-row">
          <label for="decode-zone" class="field-label">时区</label>
          <select id="decode-zone" v-model="decodeInput.zone">
            <option v-for="zone in zones" :key="zone.id" :value="zone.id">{{ zone.city }} · {{ zone.label }}</option>
          </select>
        </div>
        <div class="field-row">
          <label for="decode-clock" class="field-label">钟点</label>
          <input id="decode-clock" v-model="decodeInput.clock" type="text" inputmode="numeric" placeholder="08:00" />
        </div>
        <div class="field-row">
          <label for="decode-weekday" class="field-label">星期</label>
          <select id="decode-weekday" v-model="decodeInput.weekday">
            <option v-for="day in weekdays" :key="day" :value="day">{{ day }}</option>
          </select>
        </div>
      </div>
      <p v-if="decoded" class="decoded" aria-live="polite">
        {{ decoded.clock }} · {{ decoded.branchLabel }}（{{ decoded.branchWindow }}）· {{ decoded.anking }} · {{ decoded.weekday }}
        · 与此刻相差 {{ gapFromNow }}
      </p>
      <p v-else class="decoded invalid">请输入 00:00 至 23:59 之间的钟点。</p>
    </section>
  </div>
</template>

<style scoped>
.timel {
  width: min(1280px, 95%);
  margin: 0 auto;
  padding: 18px 0 56px;
  color: var(--text-main);
}
.timel-error { padding: 10px 14px; border-radius: var(--radius-sm); background: #fbf1ee; color: #a32d2d; }
.now-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-secondary); background: var(--bg-card); border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; font-variant-numeric: tabular-nums; }

/* 三栏不等高时不要让信封和邮袋被拉到投递亭的高度，否则会留出大片空白 */
.layout { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 0.85fr); gap: 18px; align-items: start; margin-top: 10px; }
.layout > section { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 18px; min-width: 0; align-self: start; }
.layout h2 { display: flex; align-items: center; gap: 8px; font-size: 15px; margin: 0 0 14px; color: var(--text-secondary); font-weight: 600; }
.layout h3 { font-size: 14px; margin: 0 0 8px; }

.zone-picker { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.zone-chip { padding: 6px 10px; border: 1px solid var(--border); border-radius: 999px; background: #fffef9; color: var(--text-secondary); font-size: 12px; min-height: 32px; }
.zone-chip.active { border-color: var(--primary); color: var(--primary); background: #f1efe6; font-weight: 600; }
.zone-chip:hover { border-color: var(--primary-2); }

.mark-board { background: var(--paper); border-radius: var(--radius); padding: 12px 14px; border: 1px dashed var(--border); }
.mark-board h3 { font-size: 13px; color: var(--text-main); margin: 0 0 8px; font-variant-numeric: tabular-nums; }
.mark-board dl { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px; margin: 0; }
.mark-board dt { font-size: 11px; color: var(--text-muted); }
.mark-board dd { margin: 0; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.mark-note { font-size: 11px; color: var(--text-muted); margin: 10px 0 0; }

.topics { margin-top: 16px; }
.topic-row { display: flex; gap: 8px; align-items: center; }
.topic-row input { flex: 1; min-width: 0; }
.topic-hints { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.hint-chip { border: 1px dashed var(--border); background: transparent; color: var(--text-secondary); border-radius: 999px; padding: 4px 10px; font-size: 12px; }
.hint-chip:hover { border-color: var(--primary); color: var(--primary); }

.address { margin-top: 16px; }
.field-row { display: block; margin-bottom: 10px; }
.field-label { display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px; }
.field-row input, .field-row select, .topic-row input, .body textarea { width: 100%; box-sizing: border-box; padding: 9px 11px; border: 1px solid var(--border); border-radius: var(--radius-sm); font: inherit; font-size: 14px; color: var(--text-main); background: #fffef9; }
.field-row input:focus, .field-row select:focus, .body textarea:focus, .topic-row input:focus { outline: 2px solid var(--primary-2); outline-offset: 1px; border-color: var(--primary); }
.field-error { color: var(--danger); font-size: 12px; margin: 4px 0 8px; }
.address .field-row input { max-width: 420px; }

.body textarea { resize: vertical; line-height: 1.7; }
.body-meta { display: flex; justify-content: flex-end; font-size: 12px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.body-meta .over { color: var(--danger); font-weight: 600; }

.delivery { margin-top: 14px; }
.preset-row { display: flex; flex-wrap: wrap; gap: 6px; }
.preset { padding: 6px 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: #fffef9; color: var(--text-secondary); font-size: 12px; min-height: 32px; }
.preset.active { border-color: var(--primary); color: #fffef9; background: var(--gradient-primary); }
.preset:hover { border-color: var(--primary); }
.delivery-hint { font-size: 12px; color: var(--text-muted); margin: 8px 0 0; font-variant-numeric: tabular-nums; }

.submit { display: inline-flex; align-items: center; gap: 8px; margin-top: 16px; min-height: 42px; }
.submit[disabled] { opacity: .55; cursor: not-allowed; }

/* 信封正面 */
.cover { position: relative; background: var(--paper-sunken); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px 16px 14px; box-shadow: inset 0 0 0 6px var(--paper-sunken), inset 0 0 0 7px var(--border-strong); }
.cover-top { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #8a7a55; letter-spacing: .06em; }
.postmark { border: 1px solid #c9b98f; color: #8a7a55; border-radius: 999px; padding: 2px 10px; font-variant-numeric: tabular-nums; }
.serial { font-variant-numeric: tabular-nums; }
.prefix-block { display: flex; align-items: baseline; gap: 10px; margin: 12px 0 8px; }
.prefix-char { font-size: 44px; line-height: 1; color: #7a2f2a; font-family: "Songti SC", "SimSun", serif; }
.prefix-caption { font-size: 11px; color: #8a7a55; letter-spacing: .18em; }
.lines { list-style: none; margin: 0; padding: 0; }
.lines li { display: flex; align-items: baseline; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #e4d8ba; }
.lines small { flex: 0 0 84px; font-size: 11px; color: #9b8a63; }
.lines span { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 14px; color: #b6aa8c; }
.lines span.filled { color: #2f2a20; font-weight: 600; letter-spacing: .02em; }
.fields { margin: 12px 0; display: grid; gap: 6px; }
.fields dt { font-size: 11px; color: #9b8a63; }
.fields dd { margin: 0; font-size: 13px; color: #2f2a20; font-variant-numeric: tabular-nums; }
.quoted { margin: 10px 0; padding: 10px 12px; border-left: 3px solid var(--gold); background: var(--paper-card); font-size: 12px; color: var(--text-secondary); line-height: 1.7; }
.seal { margin: 12px 0 0; text-align: right; font-size: 12px; color: #7a2f2a; letter-spacing: .2em; font-family: "Songti SC", "SimSun", serif; }
.envelope-note { font-size: 12px; color: var(--text-muted); margin: 10px 0 0; }

/* 读信 */
.reading-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 12px; }
.reading-head .state { color: var(--text-muted); }
.paper { background: var(--paper-card); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; }
.paper-to { margin: 0 0 4px; font-weight: 700; }
.paper-meta { margin: 0 0 12px; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.paper-body { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.85; font-size: 14px; font-family: "Songti SC", "SimSun", serif; color: #2a2a2a; }
.paper-foot { margin-top: 14px; padding-top: 10px; border-top: 1px dashed var(--border); font-size: 12px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.paper-foot p { margin: 2px 0; }
.paper-seal { color: #7a2f2a; letter-spacing: .2em; }

/* 邮袋 */
.count { font-size: 12px; color: var(--text-muted); font-weight: 400; }
.empty { font-size: 13px; color: var(--text-muted); }
.bucket + .bucket { margin-top: 14px; }
.bucket h3 { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-secondary); }
.bucket h3 em { font-style: normal; font-size: 11px; color: var(--primary); }
.badge { display: inline-flex; min-width: 20px; justify-content: center; padding: 0 6px; border-radius: 999px; background: var(--paper-sunken); color: var(--primary); font-size: 11px; font-weight: 600; }
.letter { border: 1px solid var(--border); border-radius: var(--radius); padding: 10px 12px; margin-bottom: 8px; background: var(--paper-card); }
.letter.unread { border-color: var(--primary); box-shadow: none; }
.letter.sealed { background: var(--paper-sunken); color: var(--text-secondary); }
.letter-top { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
.letter-top .state { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.letter-sub { margin: 4px 0; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.letter-excerpt { margin: 6px 0; font-size: 12px; color: var(--text-secondary); overflow-wrap: anywhere; }
.letter-actions { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
.letter-actions .ui-control { min-height: 32px; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; }
.link-btn { background: none; border: 0; padding: 4px; color: var(--primary); font-size: 12px; display: inline-flex; align-items: center; gap: 4px; }
.link-btn.danger { color: var(--danger); }
.link-btn:disabled { color: var(--text-muted); cursor: not-allowed; }

/* 逆向译码 */
.decoder { margin-top: 18px; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 18px; box-shadow: var(--shadow-card); }
.decoder h2 { font-size: 15px; margin: 0 0 6px; color: var(--text-secondary); }
.decoder-note { font-size: 12px; color: var(--text-muted); margin: 0 0 12px; max-width: 760px; }
.decoder-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr); gap: 12px; align-items: end; }
.decoded { margin: 12px 0 0; padding: 10px 12px; border-radius: var(--radius-sm); background: #f8f7f2; border: 1px dashed var(--border); font-size: 13px; color: var(--text-main); font-variant-numeric: tabular-nums; }
.decoded.invalid { color: var(--text-muted); background: transparent; }

@media (max-width: 1080px) {
  .layout { grid-template-columns: 1fr; }
  .mark-board dl { grid-template-columns: 1fr 1fr; }
  .decoder-grid { grid-template-columns: 1fr 1fr; }
  .address .field-row input { max-width: none; }
}
@media (max-width: 560px) {
  .timel { width: 94%; }
  .layout > section { padding: 14px; }
  .lines small { flex-basis: 68px; }
  .decoder-grid { grid-template-columns: 1fr; }
  .prefix-char { font-size: 36px; }
}
</style>
