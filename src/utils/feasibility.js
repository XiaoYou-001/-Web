// 行程可行性评分：把「规划检查」里零散的提示汇总成一个 0–100 的分数和分项明细。
// 只使用用户自己填写的旅行数据（时间、停留、交通、开放时间、费用），不猜测实时票价、
// 交通拥堵或营业状态。缺数据只降低「完整度」，不把待确认当成合法。

const MAX_POINTS = 100

function minutes(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(typeof value === 'string' ? value : '')
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function known(value) {
  return Number.isFinite(value) && value >= 0 ? value : null
}

function scanDay(day) {
  const activities = day.activities || []
  let located = 0
  let durationKnown = 0
  let transferKnown = 0
  let complete = 0
  let transferMissing = 0
  let earliestStart = null
  let latestEnd = 0
  let previousArrival = 0
  let overlaps = 0
  let outOfHours = 0
  for (const [index, activity] of activities.entries()) {
    const start = minutes(activity.time)
    const duration = known(activity.durationMinutes)
    if (duration !== null) durationKnown += 1
    const transfer = known(activity.travelMinutes)
    if (transfer !== null) transferKnown += 1
    // 完整度按「整项活动」判定：开始时间与停留时长同时齐全才算可判断。
    if (start !== null && duration !== null) complete += 1
    // 交通时间只对「同一天除最后一项之外」的活动才有意义，缺了就是待确认。
    if (index < activities.length - 1 && transfer === null) transferMissing += 1
    if (start === null) continue
    located += 1
    if (earliestStart === null || start < earliestStart) earliestStart = start
    // 重叠判断：上一个活动「停留结束 + 交通抵达」之后才算空出来；
    // 当天跨度则把交通计入，避免把 23:00 才到下一个地点的情况算作宽松。
    if (start < previousArrival) overlaps += 1
    const stayingEnd = start + (duration || 0)
    previousArrival = stayingEnd + (transfer || 0)
    if (previousArrival > latestEnd) latestEnd = previousArrival
    const open = minutes(activity.opensAt)
    const close = minutes(activity.closesAt)
    if (open !== null && start < open) outOfHours += 1
    if (close !== null && stayingEnd > close) outOfHours += 1
  }
  return {
    date: day.date || '',
    activities: activities.length,
    spanMinutes: earliestStart === null ? 0 : Math.max(0, latestEnd - earliestStart),
    started: earliestStart !== null,
    located,
    durationKnown,
    transferKnown,
    overlaps,
    outOfHours,
    complete,
    transferMissing,
    missing: activities.length - complete
  }
}

function budgetShare(route, expenses) {
  if (!Number.isFinite(route.budget) || route.budget <= 0) {
    return { state: 'unknown', ratio: null, estimate: null }
  }
  const estimate = expenses.reduce((sum, expense) => sum + (Number(expense.estimate) || 0), 0)
  return { state: estimate > route.budget ? 'over' : 'ok', ratio: estimate / route.budget, estimate }
}

export function tripFeasibility(route) {
  const days = route?.days || []
  const expenses = route?.expenses || []
  const checks = []
  const push = (id, label, points, detail, hint = '') => checks.push({ id, label, points, detail, hint })

  const scanned = days.map((day, index) => ({ ...scanDay(day), label: `第${index + 1}天` }))
  const totalActivities = scanned.reduce((sum, item) => sum + item.activities, 0)
  const complete = scanned.reduce((sum, item) => sum + item.complete, 0)
  const missingCount = totalActivities - complete

  // 1. 每日强度 40 分：每天 3 分，跨度 ≤ 8 小时记满分，≥ 15 小时记 0 分，中间线性递减。
  //    只统计「有活动且有可判断时刻」的天；空日期或全是待确认时间的日期不进分母。
  const scorable = scanned.filter(item => item.activities && item.started)
  let intensity = 0
  for (const item of scorable) {
    if (item.spanMinutes <= 8 * 60) intensity += 3
    else if (item.spanMinutes >= 15 * 60) intensity += 0
    else intensity += 3 - ((item.spanMinutes - 8 * 60) / (7 * 60)) * 3
  }
  const dailyPoints = scorable.length ? Math.round((intensity / (scorable.length * 3)) * 40) : 0
  const heaviest = [...scorable].sort((a, b) => b.spanMinutes - a.spanMinutes)[0]
  push('daily', '每天的时间跨度', dailyPoints,
    heaviest
      ? `最长一天为${heaviest.label}，约 ${(heaviest.spanMinutes / 60).toFixed(1)} 小时；${scorable.filter(item => item.spanMinutes > 10 * 60).length} 天超过 10 小时`
      : '还没有可以判断时间跨度的日期',
    heaviest ? '跨度按「最早开始 → 最晚结束（含停留与交通）」计算，不含排队、临停与用餐等待' : '')

  // 2. 时间与停留完整度 25 分：同一项活动要同时有开始时间和停留时长才算可判断。
  const densityPoints = totalActivities ? Math.round((complete / totalActivities) * 25) : 0
  push('density', '时间与停留信息完整度', densityPoints,
    totalActivities
      ? `${totalActivities} 项活动中 ${complete} 项同时填写了开始时间和停留时长${missingCount ? `，${missingCount} 项待确认` : ''}`
      : '尚未安排活动，无法估算强度',
    missingCount ? '未填写停留时长的活动按 0 分钟参与估算，会让行程看起来比实际更宽松' : '')

  // 3. 交通衔接 15 分：同一天相邻活动之间「必须」填报交通时间；当天最后一项不需要。
  //    只承认真正填写过交通时间、且那一项本身可判断的衔接段；缺填报算未确认，不得计分。
  let transferNeed = 0
  let transferDone = 0
  for (const day of days) {
    const activities = (day && day.activities) || []
    for (let index = 0; index < activities.length - 1; index += 1) {
      transferNeed += 1
      const current = activities[index]
      const judged = minutes(current.time) !== null && known(current.durationMinutes) !== null
      if (judged && known(current.travelMinutes) !== null) transferDone += 1
    }
  }
  const transferPoints = transferNeed
    ? Math.round((transferDone / transferNeed) * 15)
    : (totalActivities && complete === totalActivities ? 15 : 8)
  const transferMissingCount = transferNeed - transferDone
  push('transfer', '活动之间的交通确认', transferPoints,
    transferNeed
      ? `${transferNeed} 段需要衔接的行程中 ${transferDone} 段有交通估算${transferMissingCount ? `，${transferMissingCount} 段待确认` : ''}`
      : '目前还没有需要衔接的连续活动，这一项按中性值计分',
    transferMissingCount > 0 ? '未填写交通时间的衔接段按待确认处理，不计入得分' : '')

  // 4. 冲突 10 分：时间重叠、超出填写开放时间各扣分，每处 -2.5，扣完为止。
  const conflicts = scanned.reduce((sum, item) => sum + item.overlaps + item.outOfHours, 0)
  const conflictPoints = totalActivities ? Math.max(0, 10 - conflicts * 2.5) : 10
  const conflictNotes = scanned
    .filter(item => item.overlaps || item.outOfHours)
    .map(item => `${item.label} ${[item.overlaps ? `${item.overlaps} 处重叠` : '', item.outOfHours ? `${item.outOfHours} 处超出开放时间` : ''].filter(Boolean).join('、')}`)
  push('conflict', '时间重叠与开放时间', conflictPoints,
    conflictNotes.length ? conflictNotes.join('；') : '未发现时间重叠或超出填写的开放时间',
    conflictNotes.length ? '只按你填写的开放时间判断，实际营业状态请在出发前再确认' : '')

  // 5. 预算 10 分：超预算按超出比例扣分，未填写预算记为待确认（不得分也不倒扣）。
  const budget = budgetShare(route, expenses)
  let budgetPoints = 0
  let budgetDetail = '未填写预算上限，无法判断是否超支'
  if (budget.state === 'ok') {
    budgetPoints = 10
    budgetDetail = `预计费用 ¥${budget.estimate.toFixed(2)}，在预算上限 ¥${route.budget} 之内`
  } else if (budget.state === 'over') {
    budgetPoints = Math.max(0, 10 - Math.round((budget.ratio - 1) * 20))
    budgetDetail = `预计费用 ¥${budget.estimate.toFixed(2)}，超出预算上限 ¥${(budget.estimate - route.budget).toFixed(2)}`
  }
  push('budget', '预算余量', budgetPoints, budgetDetail,
    budget.state === 'unknown' ? '预算上限留空不等于零预算，超支与否按待确认处理' : '')

  const score = Math.max(0, Math.min(MAX_POINTS,
    dailyPoints + densityPoints + transferPoints + conflictPoints + budgetPoints))

  return {
    score,
    grade: score >= 85 ? '宽松' : score >= 70 ? '可行' : score >= 50 ? '偏紧' : '需要调整',
    checks,
    days: scanned.map(item => ({
      label: item.label,
      date: item.date,
      activities: item.activities,
      spanHours: Number((item.spanMinutes / 60).toFixed(1)),
      missing: item.missing,
      level: !item.activities ? 'empty'
        : item.activities <= 3 && item.spanMinutes <= 8 * 60 ? 'light'
          : item.spanMinutes >= 12 * 60 || item.activities >= 8 ? 'heavy' : 'tight'
    })),
    counts: { totalActivities, missing: missingCount, conflicts, overBudget: budget.state === 'over' },
    notes: [
      '评分只使用你自己填写的行程数据',
      '交通时间是查询当时的估算，不包含拥堵、排队与临停',
      '开放时间按填写值判断，不代表实时营业状态'
    ]
  }
}
