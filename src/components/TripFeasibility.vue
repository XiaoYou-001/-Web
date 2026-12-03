<template>
  <section class="feasibility" aria-labelledby="feasibility-title">
    <h3 id="feasibility-title">行程可行性</h3>
    <p class="score-line">
      <strong class="score" :class="result.grade === '需要调整' ? 'low' : result.grade === '宽松' ? 'high' : ''">{{ result.score }}</strong>
      <span class="grade">{{ result.grade }}</span>
      <span class="muted">（满分 100，只按你填写的行程数据计算）</span>
    </p>
    <ul class="checks">
      <li v-for="check in result.checks" :key="check.id">
        <span class="check-label">{{ check.label }}</span>
        <span class="check-points">{{ check.points }} 分</span>
        <p class="check-detail">{{ check.detail }}</p>
        <p v-if="check.hint" class="check-hint">{{ check.hint }}</p>
      </li>
    </ul>
    <details class="days">
      <summary>逐日强度（{{ result.days.length }} 天）</summary>
      <ul>
        <li v-for="day in result.days" :key="day.label + day.date">
          <span class="day-name">{{ day.label }}<template v-if="day.date"> · {{ day.date }}</template></span>
          <span class="day-level" :class="day.level">{{ levelLabel(day.level) }}</span>
          <span v-if="day.activities">{{ day.activities }} 项 · 跨度约 {{ day.spanHours }} 小时<template v-if="day.missing"> · {{ day.missing }} 项待确认</template></span>
          <span v-else>尚未安排</span>
        </li>
      </ul>
    </details>
    <ul class="notes">
      <li v-for="note in result.notes" :key="note">{{ note }}</li>
    </ul>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { tripFeasibility } from '../utils/feasibility.js'

const props = defineProps({ route: { type: Object, required: true } })
const result = computed(() => tripFeasibility(props.route))

function levelLabel(level) {
  return { light: '轻松', tight: '适中', heavy: '偏满', empty: '未安排' }[level] || level
}
</script>

<style scoped>
.feasibility { margin: 16px 0; padding: 12px 16px; background: #f7f9f6; border: 1px solid #dde5da; border-radius: 10px; }
.feasibility h3 { margin: 0 0 6px; font-size: 15px; }
.score-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin: 4px 0 10px; }
.score { font-size: 32px; line-height: 1; color: #204b3e; }
.score.low { color: #a3341f; }
.score.high { color: #1c6b46; }
.grade { font-weight: 600; }
.muted { font-size: 12px; color: #5b6a60; }
.checks { list-style: none; padding: 0; margin: 0 0 8px; }
.checks li { padding: 6px 0; border-top: 1px dashed #d8e0d4; }
.check-label { font-weight: 600; margin-right: 8px; }
.check-points { font-size: 13px; color: #204b3e; }
.check-detail { margin: 2px 0 0; font-size: 13px; color: #374a3f; }
.check-hint { margin: 2px 0 0; font-size: 12px; color: #6b5a34; }
.days summary { cursor: pointer; font-size: 14px; }
.days ul { list-style: none; padding: 0; margin: 6px 0; }
.days li { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; padding: 4px 0; font-size: 13px; }
.day-name { min-width: 7em; }
.day-level { font-size: 12px; padding: 1px 6px; border-radius: 999px; background: #e6ece2; }
.day-level.heavy { background: #f6ddd5; }
.day-level.tight { background: #f7eed3; }
.notes { margin: 0; padding-left: 1.2em; font-size: 12px; color: #5b6a60; }
</style>
