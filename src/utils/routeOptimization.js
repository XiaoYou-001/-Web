const minutes = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null
const clock = value => String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0')

export function validateOptimization(activities, matrix) {
  const n = activities?.length
  if (!Array.isArray(activities) || n < 2 || n > 20 || !Array.isArray(matrix) || matrix.length !== n ||
    matrix.some(row => !Array.isArray(row) || row.length !== n || row.some(v => !Number.isInteger(v) || v < 0 || v > 1440)) ||
    activities.some(a => !a || !Number.isInteger(a.durationMinutes) || a.durationMinutes < 1 || a.durationMinutes > 1440 || minutes(a.time) === null || a.completed || a.skipped)) throw new Error('优化支持2至20项未完成活动，需要有效开始时间、停留分钟和完整交通矩阵')
}

export function evaluateOrder(activities, matrix, order) {
  let arrival = minutes(activities[0].time), travelMinutes = 0
  const rows = []
  for (let k = 0; k < order.length; k++) {
    const index = order[k], a = activities[index]
    let start = Math.max(arrival, minutes(a.opensAt) ?? 0)
    if (a.timeLocked) { if (start > minutes(a.time)) return null; start = minutes(a.time) }
    if (start + a.durationMinutes >= 1440 || (minutes(a.closesAt) !== null && start + a.durationMinutes > minutes(a.closesAt))) return null
    const leg = k + 1 < order.length ? matrix[index][order[k + 1]] : 0
    rows.push({ ...a, time: clock(start), travelMinutes: leg })
    travelMinutes += leg; arrival = start + a.durationMinutes + leg
  }
  return { activities: rows, travelMinutes, order }
}

export function optimizeRoute(activities, matrix) {
  validateOptimization(activities, matrix)
  const n = activities.length, original = Array.from({ length: n }, (_, i) => i)
  let best = null, evaluated = 0
  const consider = order => {
    evaluated++
    const result = evaluateOrder(activities, matrix, order)
    if (result && (!best || result.travelMinutes < best.travelMinutes)) best = result
    return result
  }
  consider(original)
  if (n <= 8) {
    const visit = (order, remaining) => {
      if (!remaining.length) { consider(order); return }
      for (const i of remaining) visit([...order, i], remaining.filter(j => j !== i))
    }
    visit([0], original.slice(1))
  } else {
    // Deterministic nearest-neighbour seeds, followed by bounded swaps and segment reversals.
    for (const second of original.slice(1)) {
      const order = [0, second], unused = new Set(original.filter(i => !order.includes(i)))
      while (unused.size) {
        const next = [...unused].sort((a, b) => matrix[order.at(-1)][a] - matrix[order.at(-1)][b] || a - b)[0]
        order.push(next); unused.delete(next)
      }
      consider(order)
    }
    let current = best?.order || original
    for (let pass = 0; pass < 8; pass++) {
      const before = best?.travelMinutes
      for (let i = 1; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        const swapped = current.slice(); [swapped[i], swapped[j]] = [swapped[j], swapped[i]]
        consider(swapped)
        consider([...current.slice(0, i), ...current.slice(i, j + 1).reverse(), ...current.slice(j + 1)])
      }
      if (best?.travelMinutes === before) break
      current = best?.order || current
    }
  }
  return { proposal: best, strategy: n <= 8 ? 'exact' : 'heuristic', evaluated,
    originalTravelMinutes: original.slice(0, -1).reduce((sum, i) => sum + matrix[i][i + 1], 0) }
}
