<template>
  <section class="expense-analysis" aria-labelledby="expense-analysis-title">
    <h3 id="expense-analysis-title">花费分析</h3>

    <p v-if="stats.gaps.empty" class="muted">
      还没有费用记录。在上方「住宿、交通与费用记录」中填写预计或实际金额后，这里会显示分类构成、每日花销与预算余量。
    </p>

    <template v-else>
      <ul class="figures" aria-label="费用概览">
        <li>
          <span class="figure-label">预计费用</span>
          <strong>{{ formatCents(stats.totals.estimateCents) }}</strong>
          <small>来自 {{ stats.totals.count }} 条记录<template v-if="stats.budget.pendingEstimate">，其中 {{ stats.budget.pendingEstimate }} 条未填预计</template></small>
        </li>
        <li>
          <span class="figure-label">实际支出</span>
          <strong>{{ formatCents(stats.totals.actualCents) }}</strong>
          <small>
            {{ stats.totals.actualCount }} / {{ stats.totals.count }} 条已记录实际金额
          </small>
        </li>
        <li>
          <span class="figure-label">预算上限</span>
          <strong v-if="stats.budget.limitCents !== null">{{ formatCents(stats.budget.limitCents) }}</strong>
          <strong v-else class="unknown">待填写</strong>
          <small v-if="stats.budget.state === 'unknown'">留空不等于零预算，无法判断是否超支</small>
          <small v-else :class="stats.budget.state === 'over' ? 'over' : 'ok'">
            {{ stats.budget.state === 'over'
              ? `预计已超出 ${formatCents(-stats.budget.estimateRemainingCents)}`
              : `预计还可用 ${formatCents(stats.budget.estimateRemainingCents)}` }}
          </small>
        </li>
      </ul>

      <div v-if="stats.budget.state !== 'unknown'" class="budget-track">
        <div class="track" role="img" :aria-label="budgetAriaLabel">
          <span class="fill" :class="stats.budget.state === 'over' ? 'over' : ''" :style="{ width: budgetWidth }"></span>
        </div>
        <p class="muted">
          预计费用占预算的 {{ usedPercent }}%<template v-if="stats.budget.pendingEstimate">；还有 {{ stats.budget.pendingEstimate }} 条费用未填写预计金额，最终可能更高</template>
        </p>
      </div>

      <section class="block" aria-labelledby="by-category-title">
        <h4 id="by-category-title">花在哪：分类构成</h4>
        <ul class="bars">
          <li v-for="entry in stats.categories" :key="entry.category">
            <div class="bar-head">
              <span class="bar-name">{{ entry.category }}</span>
              <span class="bar-value">{{ formatCents(entry.estimateCents) }}</span>
              <span class="bar-share">{{ formatShare(entry.share) }}</span>
            </div>
            <div class="track" aria-hidden="true">
              <span class="fill" :style="{ width: ratioPercent(entry.estimateCents, categoryPeak) }"></span>
            </div>
            <p v-if="entry.actualCents" class="muted">实际支出 {{ formatCents(entry.actualCents) }}<template v-if="entry.pending">，{{ entry.pending }} 条记录未填金额</template></p>
            <p v-else-if="entry.pending" class="muted">{{ entry.pending }} 条记录未填金额，未计入</p>
          </li>
        </ul>
      </section>

      <section class="block" aria-labelledby="by-day-title">
        <h4 id="by-day-title">哪天花多：每日预计费用</h4>
        <ul class="bars days">
          <li v-for="day in stats.weeks" :key="day.date" :class="{ empty: !day.count }">
            <div class="bar-head">
              <span class="bar-name">{{ day.date }}</span>
              <span class="bar-value">{{ day.count ? formatCents(day.estimateCents) : '无记录' }}</span>
              <span class="bar-share">{{ day.count }} 条</span>
            </div>
            <div class="track" aria-hidden="true">
              <span class="fill" :style="{ width: ratioPercent(day.estimateCents, dayPeak) }"></span>
            </div>
          </li>
        </ul>
        <p v-if="!stats.weeks.length" class="muted">所有费用记录都没有日期，无法按天汇总；填写日期后可以看清每天的集中花销。</p>
      </section>

      <ul v-if="warnings.length" class="warnings" aria-label="统计口径提示">
        <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
      </ul>
    </template>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { formatCents } from '../utils/ledger.js'
import { expenseStats, barRatio, peakCents } from '../utils/expenseStats.js'

const props = defineProps({ route: { type: Object, required: true } })

const stats = computed(() => expenseStats(props.route))
const categoryPeak = computed(() => peakCents(stats.value.categories))
const dayPeak = computed(() => peakCents(stats.value.weeks))
// 预算进度条最长画到 100%，超出部分用文字说明，避免进度条溢出容器。
const budgetWidth = computed(() => `${Math.min(100, Math.max(0, (stats.value.budget.usedRatio || 0) * 100))}%`)
const usedPercent = computed(() => {
  const ratio = stats.value.budget.usedRatio
  if (ratio === null) return '—'
  return `${Math.round(ratio * 100)}`
})
const budgetAriaLabel = computed(() => {
  const budget = stats.value.budget
  return `预计费用 ${formatCents(budget.estimateCents)}，预算上限 ${formatCents(budget.limitCents)}`
})
const warnings = computed(() => {
  const { gaps, budget } = stats.value
  const list = []
  if (gaps.pendingEstimate) list.push(`${gaps.pendingEstimate} 条记录没有预计费用，不计入分类与每日金额，不能当作免费。`)
  if (gaps.undated) list.push(`${gaps.undated} 条记录没有有效日期，只计入总额，不进入每日花销。`)
  if (budget.pendingActual) list.push(`${budget.pendingActual} 条记录还没有实际金额；实际支出只统计已填写的部分。`)
  return list
})

function ratioPercent(cents, peak) {
  return `${Math.round(barRatio(cents, peak) * 100)}%`
}

function formatShare(share) {
  if (!Number.isFinite(share) || share <= 0) return ''
  return `${Math.round(share * 100)}%`
}
</script>

<style scoped>
.expense-analysis { margin: 14px 0 0; padding: 12px 14px; border: 1px solid #dde6ef; border-radius: 10px; background: #fffef9; }
.expense-analysis h3 { margin: 0 0 8px; font-size: 15px; }
.figures { list-style: none; display: flex; flex-wrap: wrap; gap: 10px; padding: 0; margin: 0 0 10px; }
.figures li { flex: 1 1 150px; min-width: 140px; background: #f6f9fc; border-radius: 8px; padding: 8px 10px; }
.figure-label { display: block; font-size: 12px; color: #53655e; }
.figures strong { display: block; font-size: 18px; font-variant-numeric: tabular-nums; }
.figures small { display: block; font-size: 12px; color: #53655e; margin-top: 2px; }
.unknown { color: #7a8796; }
.over { color: #a32d2d; }
.ok { color: #1f7a4d; }
.budget-track { margin: 6px 0 10px; }
.track { position: relative; height: 8px; border-radius: 999px; background: #edf2f7; overflow: hidden; }
.track .fill { display: block; height: 100%; background: #4c8474; border-radius: 999px; }
.track .fill.over { background: #a32d2d; }
.block { margin: 12px 0 0; padding-top: 10px; border-top: 1px dashed #dde6ef; }
.block h4 { margin: 0 0 8px; font-size: 14px; }
.bars { list-style: none; padding: 0; margin: 0; }
.bars li { padding: 6px 0; }
.bars li.empty .bar-value { color: #8a97a5; }
.bar-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; font-size: 13px; margin-bottom: 4px; }
.bar-name { min-width: 6em; font-weight: 600; }
.bar-value { font-variant-numeric: tabular-nums; }
.bar-share { font-size: 12px; color: #53655e; margin-left: auto; }
.muted { font-size: 12px; color: #53655e; margin: 3px 0 0; }
.warnings { margin: 10px 0 0; padding-left: 1.2em; font-size: 12px; color: #6b5a34; }
@media (max-width: 600px) { .bar-share { margin-left: 0; } }
</style>
