/**
 * 进程内固定窗口限流中间件。
 *
 * 与 amapProxy 里的实现保持同一语义：按来源 IP 计数，窗口结束自动回收。
 * 进程内即可满足单副本部署；多副本部署时由外层网关再限一次。
 *
 * @param {{ limit: number, windowMs: number, message?: string, maxBuckets?: number }} options
 * @returns {import('express').RequestHandler}
 */
export function createRateLimiter({ limit, windowMs, message = '当前请求过多，请稍后重试。', maxBuckets = 10000 }) {
  const buckets = new Map();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    for (const [id, bucket] of buckets) if (bucket.until <= now) buckets.delete(id);
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const bucket = buckets.get(key) || { count: 0, until: now + windowMs };
    // 上限到达后不要无限增长，避免被伪造来源 IP 拖垮内存。
    if (bucket.count >= limit || buckets.size >= maxBuckets) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.until - now) / 1000))));
      return res.status(429).json({ code: 'RATE_LIMIT', error: message });
    }
    bucket.count += 1;
    buckets.set(key, bucket);
    next();
  };
}
