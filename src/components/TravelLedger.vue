<template>
  <details class="ledger" :open="open">
    <summary>
      旅行账本与 AA 分账
      <span v-if="summary.expenseCount" class="summary-meta">{{ summaryText }}</span>
      <span class="summary-meta" v-else>尚未记账</span>
    </summary>

    <p class="hint">
      每笔支出保留自己的币种原件（日元按整数、其余按两位小数），分账与结算统一折算到基准币种 {{ baseLabel }}。
      <strong>汇率由你手工填写</strong>，不联网抓取；缺少汇率的支出不会计入合计，会单独列出。结算记录只表示在应用内登记了一次转账，<strong>不代表真实支付已完成</strong>。
    </p>

    <section class="block">
      <h3>同行人</h3>
      <form class="row" @submit.prevent="addMember">
        <input v-model="memberName" maxlength="20" placeholder="同行人名称，例如：小林" aria-label="同行人名称" />
        <button type="submit" class="btn">添加同行人</button>
      </form>
      <p v-if="!members.length" class="muted">先添加同行人，才能记录付款人与分摊参与人。</p>
      <ul class="chips">
        <li v-for="member in members" :key="member.id">
          <span>{{ member.name }}</span>
          <button type="button" class="link danger-text" @click="removeMember(member)">移除</button>
        </li>
      </ul>
    </section>

    <section class="block">
      <h3>记一笔实际支出</h3>
      <p v-if="members.length < 1" class="muted">至少添加一位同行人后可记账。</p>
      <form v-else class="expense-form" @submit.prevent="submitExpense">
        <div class="row">
          <label>名称 <input v-model="form.title" maxlength="60" placeholder="例如：海鲜晚餐" required /></label>
          <label>币种
            <select v-model="form.currency">
              <option v-for="item in currencyOptions" :key="item.code" :value="item.code">{{ item.label }}（{{ item.code }}）</option>
            </select>
          </label>
          <label>金额（{{ form.currency }}） <input v-model="form.amount" inputmode="decimal" :placeholder="amountHint(form.currency)" required /></label>
          <label>分类
            <select v-model="form.category"><option v-for="category in categories" :key="category" :value="category">{{ category }}</option></select>
          </label>
          <label>日期 <input v-model="form.date" type="date" required /></label>
        </div>
        <div class="row">
          <label>付款人
            <select v-model="form.payerId" required>
              <option value="" disabled>选择付款人</option>
              <option v-for="member in members" :key="member.id" :value="member.id">{{ member.name }}</option>
            </select>
          </label>
          <label>分摊方式
            <select v-model="form.splitMode"><option value="even">均摊（余数按成员顺序分配）</option><option value="custom">自定义金额</option></select>
          </label>
          <label class="grow">备注 <input v-model="form.note" maxlength="300" placeholder="可选" /></label>
        </div>
        <fieldset>
          <legend>分摊参与人</legend>
          <label v-for="member in members" :key="member.id" class="check">
            <input type="checkbox" :value="member.id" :checked="form.participantIds.includes(member.id)" @change="toggleParticipant(member.id)" />
            {{ member.name }}
            <input
              v-if="form.splitMode === 'custom' && form.participantIds.includes(member.id)"
              v-model="form.shares[member.id]"
              inputmode="decimal"
              class="share-input"
              :aria-label="member.name + '分摊金额（' + form.currency + '）'"
              :placeholder="amountHint(form.currency)"
            />
          </label>
          <p v-if="!form.participantIds.length" class="muted">请选择至少一位参与人；付款人可以不参与分摊（例如代付）。</p>
          <p v-else-if="form.splitMode === 'even'" class="muted">{{ evenPreview }}</p>
          <p v-else class="muted">自定义分摊合计：{{ customPreview }}</p>
        </fieldset>
        <p v-if="form.sourceExpenseId" class="muted">本笔来自「{{ form.sourceTitle }}」的实际支出，不会与原有预算统计重复计费。</p>
        <div class="row">
          <button type="submit" class="btn primary">记入账本</button>
          <button v-if="form.sourceExpenseId" type="button" class="btn ghost" @click="resetForm">取消导入</button>
          <button type="button" class="btn ghost" @click="resetForm">清空</button>
        </div>
      </form>

      <details v-if="importableExpenses.length" class="import">
        <summary>从实际支出导入（{{ importableExpenses.length }} 笔）</summary>
        <ul>
          <li v-for="expense in importableExpenses" :key="expense.__key">
            {{ expense.category }} · {{ expense.title }} · 实际 {{ formatMoney(Math.round(expense.actual * 100), baseCurrency) }}
            <button type="button" class="link" @click="prefillFromExpense(expense)">填入表单</button>
          </li>
        </ul>
      </details>
    </section>

    <section class="block" v-if="ledger.expenses.length">
      <h3>支出记录</h3>
      <details @toggle="showChart = $event.target.open"><summary>按分类查看实际支出</summary>
        <ExpenseChart v-if="showChart" :expenses="ledger.expenses" />
      </details>
      <ul class="expenses">
        <li v-for="expense in ledger.expenses" :key="expense.id">
          <div class="expense-head">
            <strong>{{ expense.title }}</strong>
            <span class="amount">{{ formatMoney(expense.amountCents, expense.currency) }}</span>
            <span class="tag">{{ expense.category }}</span>
            <span class="muted">{{ expense.date }} · {{ memberLabel(expense.payerId) }} 付款</span>
            <span v-if="coveringSettlement(expense.id)" class="tag settled">已结算</span>
          </div>
          <p v-if="convertedLabel(expense)" class="converted">{{ convertedLabel(expense) }}</p>
          <p v-else-if="missingLabel(expense)" class="missing-rates">{{ missingLabel(expense) }}</p>
          <p class="split">{{ splitText(expense) }}</p>
          <p v-if="expense.note" class="muted">备注：{{ expense.note }}</p>
          <div class="row compact">
            <button type="button" class="link" @click="startEdit(expense)">修改</button>
            <button type="button" class="link danger-text" @click="removeExpense(expense)">删除</button>
          </div>
        </li>
      </ul>

      <form v-if="editing" class="expense-form edit-form" @submit.prevent="saveEdit">
        <h4>修改「{{ editing.title }}」</h4>
        <div class="row">
          <label>名称 <input v-model="editing.title" maxlength="60" required /></label>
          <label>币种
            <select :value="editing.currency" @change="changeEditCurrency($event.target.value)">
              <option v-for="item in currencyOptions" :key="item.code" :value="item.code">{{ item.label }}（{{ item.code }}）</option>
            </select>
          </label>
          <label>金额（{{ editing.currency }}） <input v-model="editing.amount" inputmode="decimal" :placeholder="amountHint(editing.currency)" required /></label>
          <label>付款人
            <select v-model="editing.payerId"><option v-for="member in members" :key="member.id" :value="member.id">{{ member.name }}</option></select>
          </label>
          <label>分摊方式
            <select v-model="editing.splitMode"><option value="even">均摊（余数按成员顺序分配）</option><option value="custom">自定义金额</option></select>
          </label>
        </div>
        <fieldset>
          <legend>分摊参与人</legend>
          <label v-for="member in members" :key="member.id" class="check">
            <input type="checkbox" :checked="editing.participantIds.includes(member.id)" @change="toggleEditParticipant(member.id)" />
            {{ member.name }}
            <input
              v-if="editing.splitMode === 'custom' && editing.participantIds.includes(member.id)"
              v-model="editing.shares[member.id]"
              inputmode="decimal"
              class="share-input"
              :aria-label="member.name + '修改后分摊金额（' + editing.currency + '）'"
              :placeholder="amountHint(editing.currency)"
            />
          </label>
          <p class="muted" v-if="editing.currencyChanged">已更换币种，请按 {{ editing.currency }} 重新填写金额（原数据不会自动改单位）。</p>
          <p class="muted" v-if="editing.splitMode === 'custom'">自定义分摊合计：{{ editCustomPreview }}（保存时合计必须等于支出金额）</p>
          <p class="muted" v-else>均摊会按修改后的金额与参与人重算，余数按成员顺序分配。</p>
        </fieldset>
        <div class="row"><button type="submit" class="btn primary">保存修改</button><button type="button" class="btn ghost" @click="editing = null">取消</button></div>
      </form>
    </section>

    <section class="block" v-if="balances.rows.length">
      <h3>余额（已付 · 应承担 · 应收/应付）</h3>

      <div v-if="!balances.complete" class="missing-rates" role="alert">
        有 {{ balances.missing.length }} 笔支出的汇率未填写，暂时没有计入下面的余额：
        <ul>
          <li v-for="item in balances.missing" :key="item.id">
            {{ item.title }} · {{ formatMoney(item.amountCents, item.currency) }} —— {{ item.reason }}
          </li>
        </ul>
        在下方「汇率」里填好后，余额会自动重算。
      </div>

      <details class="rates" :open="missingCodes.length > 0">
        <summary>汇率（{{ rateRows.length }} 个币种，手工填写）</summary>
        <p class="muted">
          填写「1 单位外币 = 多少 {{ baseLabel }}」，保存后就固定下来，不会被后台悄悄改动。
          需要按当时的实际汇率结算时，回来改这里即可，历史支出不会被改写。
        </p>
        <form class="row" @submit.prevent="addRate">
          <label>外币
            <select v-model="rateForm.code">
              <option v-for="item in foreignOptions" :key="item.code" :value="item.code">{{ item.label }}（{{ item.code }}）</option>
            </select>
          </label>
          <label>1 {{ rateForm.code }} = <input v-model="rateForm.value" inputmode="decimal" placeholder="例如 0.048" required /> {{ baseLabel }}</label>
          <button type="submit" class="btn">保存汇率</button>
        </form>
        <ul v-if="rateRows.length" class="rate-list">
          <li v-for="row in rateRows" :key="row.code">
            <span>1 {{ row.code }} = {{ row.rate }} {{ baseLabel }}</span>
            <button type="button" class="link" @click="editRate(row)">修改</button>
            <button type="button" class="link danger-text" @click="removeRate(row)">删除</button>
          </li>
        </ul>
        <p v-else class="muted">还没有填写任何汇率。只用 {{ baseLabel }} 记账时不需要设置。</p>
      </details>

      <div class="table-wrap">
        <table>
        <thead><tr><th>同行人</th><th>已付</th><th>应承担</th><th>已登记转账</th><th>剩余应收/应付</th></tr></thead>
        <tbody>
          <tr v-for="row in balances.rows" :key="row.id">
            <td>{{ row.name }}</td>
            <td>{{ formatMoney(row.paid, balances.base) }}</td>
            <td>{{ formatMoney(row.share, balances.base) }}</td>
            <td>{{ formatMoney(row.transferred - row.received, balances.base) }}</td>
            <td :class="row.remaining > 0 ? 'receivable' : row.remaining < 0 ? 'payable' : 'muted'">
              {{ row.remaining === 0 ? '已结清' : row.remaining > 0 ? '应收 ' + formatMoney(row.remaining, balances.base) : '应付 ' + formatMoney(-row.remaining, balances.base) }}
            </td>
          </tr>
        </tbody>
        </table>
      </div>
      <p class="muted">余额守恒检查：剩余合计 {{ formatMoney(balances.remainingSum, balances.base) }}（应为 {{ formatMoney(0, balances.base) }}）{{ balances.complete ? '' : '；缺汇率的支出未计入' }}。</p>

      <h4>建议转账</h4>
      <p v-if="!transfers.length" class="muted">当前没有待结算的转账。</p>
      <ul v-else class="transfers">
        <li v-for="(transfer, index) in transfers" :key="index">
          {{ transfer.fromName }} → {{ transfer.toName }} <strong>{{ formatMoney(transfer.amountCents, balances.base) }}</strong>
          <button type="button" class="btn" @click="startSettlement(transfer)">登记结算</button>
        </li>
      </ul>

      <form v-if="settlement" class="row settlement-form" @submit.prevent="saveSettlement">
        <label>结算金额（{{ balances.base }}） <input v-model="settlement.amount" inputmode="decimal" :placeholder="amountHint(balances.base)" required /></label>
        <label>备注 <input v-model="settlement.note" maxlength="200" placeholder="可选，例如：微信转账" /></label>
        <button type="submit" class="btn primary">登记 {{ settlement.fromName }} → {{ settlement.toName }}</button>
        <button type="button" class="btn ghost" @click="settlement = null">取消</button>
      </form>

      <details v-if="ledger.settlements.length">
        <summary>结算记录（{{ ledger.settlements.length }}）</summary>
        <ul class="settlements">
          <li v-for="record in ledger.settlements" :key="record.id">
            {{ record.date }} · {{ memberLabel(record.fromId) }} → {{ memberLabel(record.toId) }} {{ formatMoney(record.amountCents, balances.base) }}
            <span v-if="record.note" class="muted">（{{ record.note }}）</span>
            <button type="button" class="link danger-text" @click="revoke(record)">撤销</button>
          </li>
        </ul>
        <p class="muted">撤销结算不会修改支出记录；已包含在该结算中的支出需撤销后才能修改或删除。</p>
      </details>
    </section>
  </details>
</template>
<script setup>
import { defineAsyncComponent, computed, reactive, ref, watch } from 'vue'
import { useFeedback } from '../composables/useFeedback.js'
import { localDateString } from '../utils/date.js'
import { CURRENCIES, amountPlaceholder, currencyLabel, formatAmount, formatMoney, parseAmount } from '../utils/currency.js'
import {
  LEDGER_CATEGORIES, addLedgerMember, removeLedgerMember, addLedgerExpense, updateLedgerExpense,
  removeLedgerExpense, ledgerBalances, suggestedTransfers, recordSettlement, revokeSettlement,
  splitEven, readLedger, settlementCovering, migrateExpenseSources,
  ledgerSummary, convertedText, setLedgerRate
} from '../utils/ledger.js'

const props = defineProps({ route: { type: Object, required: true }, open: { type: Boolean, default: false } })
// 实际支出需要稳定 id：旧版本用数组下标做来源标记，删除记录后会错位并重复入账。
migrateExpenseSources(props.route)
const feedback = useFeedback()
const categories = LEDGER_CATEGORIES
const ExpenseChart = defineAsyncComponent(() => import('./ExpenseChart.vue'))
const showChart = ref(false)
const ledger = computed(() => readLedger(props.route))
const members = computed(() => ledger.value.members)
const baseCurrency = computed(() => ledger.value.currency)
const baseLabel = computed(() => currencyLabel(baseCurrency.value))
// 基准币种排在最前，其余常用旅行币种按目录顺序，方便手机上一个下拉搞定。
const currencyOptions = computed(() => [...CURRENCIES].sort((a, b) => {
  if (a.code === baseCurrency.value) return -1
  if (b.code === baseCurrency.value) return 1
  return 0
}))
const foreignOptions = computed(() => currencyOptions.value.filter(item => item.code !== baseCurrency.value))
const summary = computed(() => ledgerSummary(props.route))
// 汇总按币种分别列出，不把不同币种加在一起。
const summaryText = computed(() => {
  const parts = summary.value.byCurrency.map(item => formatMoney(item.amountCents, item.code))
  return `共 ${summary.value.expenseCount} 笔 · ${parts.join(' · ')}`
})
const balances = computed(() => ledgerBalances(props.route))
const missingCodes = computed(() => balances.value.missingCodes)
const transfers = computed(() => suggestedTransfers(balances.value))
const importableExpenses = computed(() => {
  const used = new Set(ledger.value.expenses.map(expense => expense.sourceExpenseId).filter(Boolean))
  return (props.route.expenses || [])
    .map((expense, index) => ({ ...expense, __key: expense.id || String(index), __index: index }))
    .filter(expense => expense.actual != null && Number.isFinite(Number(expense.actual)) && Number(expense.actual) > 0
      && !used.has(expense.__key))
})

const memberName = ref('')
const form = reactive(createEmptyForm())
const editing = ref(null)
const settlement = ref(null)
const rateForm = reactive({ code: 'JPY', value: '' })
const rateRows = computed(() => Object.entries(ledger.value.rates || {})
  .filter(([code]) => code !== baseCurrency.value)
  .map(([code, rate]) => ({ code, rate: String(rate) }))
  .sort((a, b) => a.code.localeCompare(b.code)))

function amountHint(code) { return amountPlaceholder(code) }

/** 把最小单位整数回填成输入框文本；0 位小数的币种不该出现 .00。 */
function formatAmountText(units, code) { return formatAmount(units, code) }

/** 金额输入必须按当前币种的精度解析，否则会把 1500.5 円这种不存在的金额存进去。 */
function unitsOf(text, code) {
  return parseAmount(text, code)
}
function convertedLabel(expense) {
  const { text } = convertedText(expense, props.route.ledger)
  return text ? `≈ ${text}（按手工汇率折算）` : ''
}
function missingLabel(expense) {
  const { reason } = convertedText(expense, props.route.ledger)
  return reason ? `未计入余额：${reason}` : ''
}

function createEmptyForm() {
  return {
    title: '', amount: '', currency: baseCurrency.value, category: '餐饮', date: localDateString(), payerId: '',
    splitMode: 'even', participantIds: [], shares: {}, note: '', sourceExpenseId: '', sourceTitle: ''
  }
}
function resetForm() {
  Object.assign(form, createEmptyForm())
  if (members.value.length) form.payerId = members.value[0].id
}
if (members.value.length) form.payerId = members.value[0].id
watch(members, list => {
  if (!list.length) { form.payerId = ''; return }
  if (!list.some(member => member.id === form.payerId)) form.payerId = list[0].id
  const valid = new Set(list.map(member => member.id))
  form.participantIds = form.participantIds.filter(id => valid.has(id))
})

function addMember() {
  try {
    const member = addLedgerMember(props.route, memberName.value)
    memberName.value = ''
    if (!form.payerId) form.payerId = member.id
    feedback.success('已添加同行人')
  } catch (error) { feedback.error(error.message) }
}
async function removeMember(member) {
  if (!await feedback.confirm(`移除同行人「${member.name}」？`, { title: '移除同行人', confirmLabel: '移除', danger: true })) return
  try { removeLedgerMember(props.route, member.id); feedback.success('已移除同行人') } catch (error) { feedback.error(error.message) }
}
function toggleParticipant(id) {
  const index = form.participantIds.indexOf(id)
  if (index === -1) form.participantIds.push(id)
  else form.participantIds.splice(index, 1)
}
const evenPreview = computed(() => {
  try {
    if (form.amount === '') return '均摊预览：填写金额后显示'
    const code = form.currency
    const shares = splitEven(unitsOf(form.amount, code), form.participantIds)
    return '均摊预览：' + Object.entries(shares).map(([id, units]) => `${memberLabel(id)} ${formatMoney(units, code)}`).join('，')
  } catch (error) { return error.message }
})
const customPreview = computed(() => {
  const code = form.currency
  let sum = 0
  let invalid = false
  for (const id of form.participantIds) {
    const value = form.shares[id]
    if (value === undefined || value === '') continue
    try { sum += unitsOf(value, code) } catch { invalid = true }
  }
  const amount = form.amount === '' ? null : (() => { try { return unitsOf(form.amount, code) } catch { return null } })()
  if (invalid) return '存在无效金额'
  if (amount === null) return formatMoney(sum, code)
  return `${formatMoney(sum, code)} / ${formatMoney(amount, code)}${sum === amount ? '（一致）' : '（不一致）'}`
})
function memberLabel(id) {
  return members.value.find(member => member.id === id)?.name || '未知成员'
}
function splitText(expense) {
  const code = expense.currency || baseCurrency.value
  const shares = expense.shares && typeof expense.shares === 'object' ? expense.shares : {}
  return '分摊：' + Object.entries(shares).map(([id, units]) => `${memberLabel(id)} ${formatMoney(units, code)}`).join('，') + (expense.splitMode === 'custom' ? '（自定义）' : '（均摊）')
}
function coveringSettlement(expenseId) {
  return settlementCovering(ledger.value, expenseId)
}

function prefillFromExpense(expense) {
  form.title = expense.title || ''
  // 工作台里的实际支出是基准币种金额，导入后币种必须跟着基准币种，不能留在上一次选的外币。
  form.currency = baseCurrency.value
  form.amount = Number(expense.actual).toFixed(2)
  form.category = LEDGER_CATEGORIES.includes(expense.category) ? expense.category : '其他'
  form.note = expense.title && expense.category !== expense.title ? `来源：${expense.category}` : ''
  form.sourceExpenseId = String(expense.__key)
  form.sourceTitle = expense.title || ''
  form.participantIds = members.value.map(member => member.id)
  if (!form.payerId && members.value.length) form.payerId = members.value[0].id
}

function submitExpense() {
  const code = form.currency
  try {
    addLedgerExpense(props.route, {
      title: form.title,
      amount: form.amount,
      currency: code,
      category: form.category,
      date: form.date,
      payerId: form.payerId,
      participantIds: [...form.participantIds],
      splitMode: form.splitMode,
      shares: form.splitMode === 'custom' ? Object.fromEntries(form.participantIds.map(id => [id, unitsOf(String(form.shares[id] ?? '0'), code)])) : undefined,
      note: form.note,
      sourceExpenseId: form.sourceExpenseId
    })
    resetForm()
    feedback.success('已记入账本')
  } catch (error) { feedback.error(error.message) }
}

function startEdit(expense) {
  const code = expense.currency || baseCurrency.value
  const shares = {}
  for (const id of expense.participantIds || []) {
    const units = expense.shares && Number.isSafeInteger(expense.shares[id]) ? expense.shares[id] : 0
    shares[id] = formatAmountText(units, code)
  }
  editing.value = {
    id: expense.id, title: expense.title, currency: code, amount: formatAmountText(expense.amountCents, code),
    payerId: expense.payerId, participantIds: [...(expense.participantIds || [])],
    splitMode: expense.splitMode === 'custom' ? 'custom' : 'even',
    shares,
    currencyChanged: false
  }
}
const editCustomPreview = computed(() => {
  if (!editing.value) return ''
  const code = editing.value.currency
  const sum = editing.value.participantIds.reduce((total, id) => {
    try { return total + unitsOf(String(editing.value.shares[id] ?? '0'), code) }
    catch { return NaN }
  }, 0)
  if (!Number.isFinite(sum)) return '存在无效金额'
  let amount
  try { amount = unitsOf(editing.value.amount, code) } catch { amount = null }
  if (amount === null) return formatMoney(sum, code)
  return `${formatMoney(sum, code)} / ${formatMoney(amount, code)}${sum === amount ? '（一致）' : '（不一致）'}`
})
function toggleEditParticipant(id) {
  const list = editing.value.participantIds
  const index = list.indexOf(id)
  if (index === -1) {
    list.push(id)
    if (editing.value.splitMode === 'custom' && editing.value.shares[id] === undefined) editing.value.shares[id] = ''
  } else list.splice(index, 1)
}
/**
 * 编辑时换币种：旧金额是按旧币种的精度填的，直接换个标签就等于把 1500 円 当成 ¥1500。
 * 因此清空金额与自定义分摊，强制按新币种重新输入；未保存就取消时原数据不受影响。
 */
function changeEditCurrency(code) {
  const next = editing.value
  if (!next || code === next.currency) return
  next.currency = code
  next.amount = ''
  for (const id of Object.keys(next.shares)) next.shares[id] = ''
  next.currencyChanged = true
}
function saveEdit() {  try {
    const next = editing.value
    const patch = {
      title: next.title, currency: next.currency, amount: next.amount, payerId: next.payerId,
      participantIds: [...next.participantIds], splitMode: next.splitMode
    }
    if (next.splitMode === 'custom') {
      patch.shares = Object.fromEntries(next.participantIds.map(id => [id, unitsOf(String(next.shares[id] ?? '0'), next.currency)]))
    }
    updateLedgerExpense(props.route, next.id, patch)
    editing.value = null
    feedback.success(next.splitMode === 'custom' ? '支出已修改，自定义分摊已保存' : '支出已修改，分摊已重算')
  } catch (error) { feedback.error(error.message) }
}
async function removeExpense(expense) {
  if (!await feedback.confirm(`删除「${expense.title}」这笔支出？`, { title: '删除支出', confirmLabel: '删除', danger: true })) return
  try { removeLedgerExpense(props.route, expense.id); feedback.success('支出已删除') } catch (error) { feedback.error(error.message) }
}

function startSettlement(transfer) {
  settlement.value = { fromId: transfer.fromId, fromName: transfer.fromName, toId: transfer.toId, toName: transfer.toName, amount: formatAmount(transfer.amountCents, baseCurrency.value), note: '' }
}
function saveSettlement() {
  try {
    recordSettlement(props.route, {
      fromId: settlement.value.fromId, toId: settlement.value.toId,
      amount: settlement.value.amount, note: settlement.value.note
    })
    settlement.value = null
    feedback.success('已登记结算（不代表真实支付已完成）')
  } catch (error) { feedback.error(error.message) }
}
async function revoke(record) {
  if (!await feedback.confirm('撤销这条结算记录？相关支出将恢复可修改。', { title: '撤销结算', confirmLabel: '撤销结算', danger: true })) return
  try { revokeSettlement(props.route, record.id); feedback.success('结算已撤销') } catch (error) { feedback.error(error.message) }
}

function addRate() {
  try {
    setLedgerRate(props.route, rateForm.code, rateForm.value === '' ? null : rateForm.value)
    const label = currencyLabel(rateForm.code)
    rateForm.value = ''
    feedback.success(`已保存 ${label} 的汇率`)
  } catch (error) { feedback.error(error.message) }
}
function editRate(row) {
  rateForm.code = row.code
  rateForm.value = row.rate
}
async function removeRate(row) {
  if (!await feedback.confirm(`删除 ${row.code} 的汇率？用到它的支出会从余额中暂时移除。`, { title: '删除汇率', confirmLabel: '删除', danger: true })) return
  try { setLedgerRate(props.route, row.code, null); feedback.success('汇率已删除') } catch (error) { feedback.error(error.message) }
}
</script>
<style scoped>
.ledger { border: 1px solid #e2ded0; background: #fffef9; border-radius: 12px; padding: 14px; margin: 12px 0; color: #1d322d; }
summary { cursor: pointer; font-weight: 700; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.summary-meta { font-weight: 500; font-size: 13px; color: #53655e; }
.hint { font-size: 12px; color: #53655e; background: #f6f9fc; border-radius: 8px; padding: 8px 10px; }
.block { margin: 14px 0; padding-top: 10px; border-top: 1px dashed #dde6ef; }
.block h3 { font-size: 15px; margin: 0 0 8px; }
.row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin: 8px 0; }
.row.compact { gap: 14px; margin: 4px 0 0; }
label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
label.grow { flex: 1; min-width: 180px; }
label.check { flex-direction: row; align-items: center; gap: 6px; }
input, select, button { font: inherit; padding: 7px 9px; border: 1px solid #c7d3e0; border-radius: 8px; background: #fffef9; max-width: 100%; }
button { cursor: pointer; }
.btn { background: #f1efe6; }
.btn.primary { background: #1d322d; color: #fffef9; border-color: #1d322d; }
.ghost { background: transparent; border-color: #e2ded0; }
.link { border: 0; background: none; padding: 2px 0; color: #245a9c; text-decoration: underline; }
.danger-text { color: #a32d2d; }
.muted { color: #53655e; font-size: 12px; }
fieldset { border: 1px solid #e2eaf2; border-radius: 10px; padding: 8px 10px; margin: 8px 0; display: flex; flex-wrap: wrap; gap: 10px; }
legend { font-size: 12px; color: #53655e; padding: 0 4px; }
.share-input { width: 92px; }
.converted { font-size: 12px; color: #1c7c54; margin: 2px 0 0; }
.missing-rates {
  font-size: 12px; color: #8b3a00; background: #fff6e6;
  border: 1px solid #ffd8a8; border-radius: 8px; padding: 8px 10px; margin: 6px 0;
}
.missing-rates ul { margin: 6px 0 0; padding-left: 18px; }
.missing-rates li { margin: 2px 0; }
.rates { margin: 8px 0; }
.rates .row { margin: 6px 0; }
.rate-list { list-style: none; padding: 0; margin: 8px 0; display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 13px; }
.rate-list li { display: inline-flex; align-items: center; gap: 8px; }
.chips { list-style: none; display: flex; flex-wrap: wrap; gap: 8px; padding: 0; margin: 6px 0 0; }
.chips li { background: #f1efe6; border-radius: 999px; padding: 4px 10px; font-size: 13px; display: flex; gap: 8px; align-items: center; }
.expenses, .transfers, .settlements { list-style: none; padding: 0; margin: 8px 0; }
.expenses li { border-top: 1px solid #eef2f7; padding: 8px 0; }
.expense-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.amount { font-weight: 700; }
.split { font-size: 12px; color: #53655e; margin: 4px 0; }
.tag { font-size: 12px; background: #f1efe6; border-radius: 999px; padding: 2px 8px; color: #3d5771; }
.tag.settled { background: #e6f4ea; color: #215c3d; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table-wrap { overflow-x: auto; }
th, td { text-align: left; padding: 6px 4px; border-bottom: 1px solid #eef2f7; }
th { font-size: 12px; color: #53655e; font-weight: 600; }
.receivable { color: #1f7a4d; font-weight: 600; }
.payable { color: #a32d2d; font-weight: 600; }
.transfers li { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; padding: 6px 0; border-top: 1px solid #eef2f7; font-size: 13px; }
.settlements li { padding: 6px 0; border-top: 1px solid #eef2f7; font-size: 13px; }
.import { margin-top: 8px; }
.import ul { margin: 6px 0; padding-left: 18px; font-size: 13px; }
.edit-form { border: 1px solid #e2eaf2; border-radius: 10px; padding: 10px; margin-top: 10px; }
@media (max-width: 600px) { table { font-size: 12px; } th, td { padding: 5px 2px; } }
</style>
