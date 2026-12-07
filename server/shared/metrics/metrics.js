import { timingSafeEqual } from 'node:crypto'

export function createMetrics(secret = '') {
  const counters = new Map()
  const observe = (key, value = 1) => counters.set(key, (counters.get(key) || 0) + value)
  const middleware = (req, res, next) => {
    const start = performance.now()
    res.once('finish', () => {
      observe('requests_total')
      if (res.statusCode >= 500) observe('server_errors_total')
      if (res.statusCode === 409) observe('conflicts_total')
      if (res.statusCode === 422) observe('plan_constraint_failures_total')
      observe('request_duration_ms_total', performance.now() - start)
      for (const bound of [50, 100, 250, 500, 1000, 5000, Infinity]) {
        if (performance.now() - start <= bound) observe('request_duration_ms_bucket_le_' + bound)
      }
    })
    next()
  }
  const endpoint = (req, res) => {
    const supplied = Buffer.from(req.headers['x-monitor-secret'] || '')
    const expected = Buffer.from(secret)
    if (expected.length < 16 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return res.sendStatus(403)
    res.set('Cache-Control', 'no-store').json({ counters: Object.fromEntries(counters), scope: 'process', startedAt })
  }
  const startedAt = new Date().toISOString()
  return { middleware, endpoint, observe }
}
