import test from 'node:test'
import assert from 'node:assert/strict'
import { expenseStats, barRatio, peakCents, normalizeCategory, EXPENSE_CATEGORIES } from '../src/utils/expenseStats.js'

// 金额一律用整数分断言：89.99 这类值不能被浮点误差改写。
const trip = (expenses, extra = {}) => ({ id: 'trip', title: '花费分析', expenses, ...extra })

const totalsOf = stats => stats.categories.map(entry => [entry.category, entry.estimateCents, entry.actualCents])

test('没有费用记录时不编造金额，并明确标记为空', () => {
  const stats = expenseStats(trip([]))
  assert.equal(stats.totals.count, 0)
  assert.equal(stats.totals.estimateCents, 0)
  assert.equal(stats.totals.actualCents, 0)
  assert.deepEqual(stats.categories, [])
  assert.deepEqual(stats.weeks, [])
  assert.equal(stats.gaps.empty, true)
  assert.equal(stats.budget.state, 'unknown')
  assert.equal(stats.budget.usedRatio, null)
})

test('缺少 expenses 字段或传入非对象时同样安全返回空结果', () => {
  for (const route of [{ id: 'a' }, { expenses: null }, { expenses: 'x' }, null]) {
    const stats = expenseStats(route)
    assert.equal(stats.totals.count, 0)
    assert.equal(stats.gaps.empty, true)
  }
})

test('未录入的费用计为待确认，不会被当成 0 元混入金额', () => {
  const stats = expenseStats(trip([
    { title: '住宿', category: '住宿', estimate: 600, actual: null },
    { title: '门票', category: '门票', estimate: null, actual: null },
    { title: '交通', category: '交通', estimate: '', actual: '' }
  ]))
  assert.equal(stats.totals.count, 3)
  // 只有住宿这一笔贡献了金额。
  assert.equal(stats.totals.estimateCents, 60000)
  assert.equal(stats.totals.actualCents, 0)
  assert.equal(stats.gaps.pendingEstimate, 2)
  assert.equal(stats.gaps.pendingActual, 3)
  assert.equal(stats.gaps.pendingBoth, 2)
  // 待确认的记录仍计入笔数，但金额列求和为 0，不能被理解成免费。
  assert.deepEqual(totalsOf(stats).filter(row => row[0] === '交通'), [['交通', 0, 0]])
})

test('金额按整数分换算，避免两位小数被浮点改写', () => {
  const stats = expenseStats(trip([
    { title: 'A', category: '餐饮', estimate: 89.99, actual: 0.1 },
    { title: 'B', category: '餐饮', estimate: 0.01, actual: 0.2 }
  ]))
  assert.equal(stats.totals.estimateCents, 9000)
  assert.equal(stats.totals.actualCents, 30)
})

test('负数与非法金额不能倒扣总额，按待确认处理', () => {
  const stats = expenseStats(trip([
    { title: '正常', category: '住宿', estimate: 300, actual: 300 },
    { title: '负数', category: '住宿', estimate: -50, actual: 'abc' },
    { title: '非数字', category: '住宿', estimate: 'x', actual: NaN },
    { title: 'null', category: '住宿', estimate: null, actual: undefined }
  ]))
  assert.equal(stats.totals.estimateCents, 30000)
  assert.equal(stats.totals.actualCents, 30000)
  assert.equal(stats.gaps.pendingEstimate, 3)
})

test('分类汇总按金额从高到低排序，并计算占预计总额的比例', () => {
  const stats = expenseStats(trip([
    { title: '门票', category: '门票', estimate: 100 },
    { title: '住宿', category: '住宿', estimate: 600 },
    { title: '交通', category: '交通', estimate: 300 }
  ]))
  assert.deepEqual(totalsOf(stats), [
    ['住宿', 60000, 0],
    ['交通', 30000, 0],
    ['门票', 10000, 0]
  ])
  assert.equal(stats.categories[0].share, 0.6)
  assert.equal(stats.budget.usedRatio, null)
})

test('同金额的分类按固定分类顺序排列，结果可复现', () => {
  const stats = expenseStats(trip([
    { title: '其他', category: '其他', estimate: 100 },
    { title: '住宿', category: '住宿', estimate: 100 },
    { title: '交通', category: '交通', estimate: 100 }
  ]))
  assert.deepEqual(stats.categories.map(entry => entry.category), ['住宿', '交通', '其他'])
  assert.ok(EXPENSE_CATEGORIES.indexOf('住宿') < EXPENSE_CATEGORIES.indexOf('交通'))
})

test('空分类与旧数据里的自由文本被归一到固定分类，不产生长尾类别', () => {
  assert.equal(normalizeCategory(''), '其他')
  assert.equal(normalizeCategory(undefined), '其他')
  assert.equal(normalizeCategory('景点门票'), '门票')
  assert.equal(normalizeCategory('餐饮'), '餐饮')
  assert.equal(normalizeCategory('纪念品'), '其他')
  const stats = expenseStats(trip([
    { title: 'A', category: '', estimate: 10 },
    { title: 'B', category: '景点门票', estimate: 20 }
  ]))
  assert.deepEqual(stats.categories.map(entry => entry.category).sort(), ['其他', '门票'])
})

test('每日汇总覆盖旅行每一天，空档日期保留为 0，便于看出集中花销', () => {
  const stats = expenseStats(trip([
    { title: '住宿', category: '住宿', estimate: 600, date: '2031-06-01' },
    { title: '午餐', category: '餐饮', estimate: 90, date: '2031-06-03' }
  ], { startDate: '2031-06-01', endDate: '2031-06-04' }))
  assert.deepEqual(stats.weeks.map(row => [row.date, row.estimateCents, row.count]), [
    ['2031-06-01', 60000, 1],
    ['2031-06-02', 0, 0],
    ['2031-06-03', 9000, 1],
    ['2031-06-04', 0, 0]
  ])
})

test('日期缺失或非法时不默认归到今天，单独计数', () => {
  const stats = expenseStats(trip([
    { title: '无日期', category: '住宿', estimate: 100 },
    { title: '非法日期', category: '住宿', estimate: 100, date: '2031-02-30' },
    { title: '非字符串', category: '住宿', estimate: 100, date: 20310601 },
    { title: '正常', category: '住宿', estimate: 100, date: '2031-06-01' }
  ], { startDate: '2031-06-01', endDate: '2031-06-01' }))
  assert.equal(stats.gaps.undated, 3)
  assert.deepEqual(stats.weeks.map(row => [row.date, row.count]), [['2031-06-01', 1]])
  // 无日期记录的金额仍进入总额，不会被丢掉。
  assert.equal(stats.totals.estimateCents, 40000)
})

test('没有旅行起止日期时，只汇总记录里出现的日期', () => {
  const stats = expenseStats(trip([
    { title: 'A', category: '住宿', estimate: 100, date: '2031-06-02' },
    { title: 'B', category: '餐饮', estimate: 50, date: '2031-06-01' }
  ]))
  assert.deepEqual(stats.weeks.map(row => row.date), ['2031-06-01', '2031-06-02'])
})

test('超长旅行日期范围不会被无限展开', () => {
  const stats = expenseStats(trip([{ title: 'A', category: '住宿', estimate: 100, date: '2031-06-01' }],
    { startDate: '2031-01-01', endDate: '2032-12-31' }))
  assert.ok(stats.weeks.length <= 400, `展开 ${stats.weeks.length} 天，超出上限`)
})

test('未填写预算上限时状态为未知，不把留空当成 0 元预算', () => {
  const stats = expenseStats(trip([{ title: '住宿', category: '住宿', estimate: 600 }]))
  assert.equal(stats.budget.state, 'unknown')
  assert.equal(stats.budget.limitCents, null)
  assert.equal(stats.budget.estimateRemainingCents, null)
  assert.equal(stats.budget.usedRatio, null)
})

test('预算内、超预算与使用率算得准确', () => {
  const ok = expenseStats(trip([
    { title: '住宿', category: '住宿', estimate: 600, actual: 580 }
  ], { budget: 1000 }))
  assert.equal(ok.budget.state, 'ok')
  assert.equal(ok.budget.limitCents, 100000)
  assert.equal(ok.budget.estimateRemainingCents, 40000)
  assert.equal(ok.budget.actualRemainingCents, 42000)
  assert.equal(ok.budget.usedRatio, 0.6)

  const over = expenseStats(trip([
    { title: '住宿', category: '住宿', estimate: 1350 }
  ], { budget: 1000 }))
  assert.equal(over.budget.state, 'over')
  assert.equal(over.budget.estimateRemainingCents, -35000)
  assert.equal(over.budget.usedRatio, 1.35)
})

test('预算为 0 时使用率返回 null，避免除零产生 Infinity', () => {
  const stats = expenseStats(trip([{ title: 'A', category: '住宿', estimate: 100 }], { budget: 0 }))
  assert.equal(stats.budget.usedRatio, null)
  assert.equal(stats.budget.state, 'over')
})

test('存在待确认费用时，预算状态仍按已录入金额判断，待确认数单独提示', () => {
  const stats = expenseStats(trip([
    { title: '已录', category: '住宿', estimate: 500 },
    { title: '待补', category: '交通', estimate: null }
  ], { budget: 1000 }))
  assert.equal(stats.budget.state, 'ok')
  assert.equal(stats.budget.pendingEstimate, 1)
  assert.equal(stats.totals.actualCount, 0)
})

test('用餐计划自动生成的费用被标记为 fromMeal，便于核对来源', () => {
  const stats = expenseStats(trip([
    { title: '某餐厅（2031-06-01 午餐）', category: '餐饮', estimate: 120, sourceMealId: 'meal-1' },
    { title: '住宿', category: '住宿', estimate: 600 }
  ]))
  assert.equal(stats.records.filter(record => record.fromMeal).length, 1)
  assert.equal(stats.records.find(record => record.fromMeal).title, '某餐厅（2031-06-01 午餐）')
})

test('条形比例最贵项为 1，负数与全零不会产生 NaN 或越界', () => {
  assert.equal(barRatio(60000, 60000), 1)
  assert.equal(barRatio(30000, 60000), 0.5)
  assert.equal(barRatio(0, 60000), 0)
  assert.equal(barRatio(100, 0), 0)
  assert.equal(barRatio(-5, 100), 0)
  assert.equal(barRatio(200, 100), 1)
  assert.equal(barRatio(NaN, 100), 0)
})

test('peakCents 取指定字段的最大值，空集合返回 0', () => {
  assert.equal(peakCents([{ estimateCents: 10 }, { estimateCents: 90 }]), 90)
  assert.equal(peakCents([], 'estimateCents'), 0)
  assert.equal(peakCents([{ estimateCents: 'x' }]), 0)
  assert.equal(peakCents([{ actualCents: 5 }, { actualCents: 50 }], 'actualCents'), 50)
})

test('同样的数据两次计算结果一致，便于草稿与界面稳定', () => {
  const route = trip([
    { title: 'A', category: '住宿', estimate: 300, date: '2031-06-01' },
    { title: 'B', category: '交通', estimate: 300, date: '2031-06-01' }
  ], { startDate: '2031-06-01', endDate: '2031-06-02', budget: 1000 })
  assert.deepEqual(expenseStats(route), expenseStats(route))
})
