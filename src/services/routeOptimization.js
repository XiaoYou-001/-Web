import { planJourney, coordinates } from './mapPlaces.js'
import { apiClient } from './apiClient.js'

export async function prepareOptimization(activities, mode, { signal, onProgress = () => {}, journey = planJourney, client = apiClient } = {}) {
  const n = activities.length
  if (n < 2 || n > 12) throw new Error('在线交通查询支持2至12项活动；更多活动请分段优化')
  if (activities.some(a => !coordinates(a.place?.location) || (a.place.coordinateSystem && a.place.coordinateSystem !== 'GCJ-02'))) throw new Error('请先逐项确认高德地点')
  if (activities.some(a => !Number.isInteger(a.durationMinutes) || a.durationMinutes < 1 || a.completed || a.skipped)) throw new Error('请填写每项活动的停留分钟；已完成或跳过的活动不参与优化')
  const matrix = Array.from({ length: n }, () => Array(n).fill(0))
  const estimates = Array.from({ length: n }, () => Array(n).fill(null))
  const jobs = []
  for (let from = 0; from < n; from++) for (let to = 0; to < n; to++) if (from !== to) jobs.push([from, to])
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  let cursor = 0, completed = 0
  try {
    if (signal?.aborted) controller.abort()
    await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, async () => {
      while (cursor < jobs.length) {
        if (controller.signal.aborted) throw new Error('优化已取消')
        const [from, to] = jobs[cursor++]
        const estimate = await journey(activities[from].place.location, activities[to].place.location, mode, { signal: controller.signal })
        if (!Number.isInteger(estimate.minutes) || estimate.minutes < 0) throw new Error('交通查询结果无效')
        matrix[from][to] = estimate.minutes; estimates[from][to] = estimate
        onProgress(++completed, jobs.length)
      }
    }))
    if (controller.signal.aborted) throw new Error('优化已取消')
    const result = await client.request('ai/optimize-day', { method: 'POST', json: { activities, matrix }, signal: controller.signal })
    if (!result.proposal) throw new Error(result.strategy === 'heuristic' ? '当前搜索未找到满足预约和开放时间的方案，请减少活动或放宽约束' : '这些活动在当前时间约束下无法完成，请调整预约或活动')
    const order = result.proposal.order
    const proposed = order.map((original, index) => ({ ...activities[original],
      time: result.proposal.activities[index].time,
      travelMinutes: index < n - 1 ? matrix[original][order[index + 1]] : 0,
      travelEstimate: index < n - 1 ? estimates[original][order[index + 1]] : undefined
    }))
    return { ...result, proposed, mode, checkedAt: new Date().toISOString(), requests: jobs.length }
  } catch (error) { controller.abort(); throw error }
  finally { signal?.removeEventListener('abort', abort) }
}
