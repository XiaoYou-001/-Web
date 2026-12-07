import { itineraryPrompt, validatePlanRequest, normalizeItinerary, inspectItinerary, repairItinerary } from '../../../src/utils/itineraryConstraints.js'

export function itineraryHandler({ config, fetchImpl, metrics = () => {} }) {
  return async (req, res) => {
    const start = Date.now(), controller = new AbortController()
    let timeout = false, calls = 0, tokens = 0, usageKnown = true, failed = true
    const cancel = () => { if (!res.writableEnded) controller.abort() }
    req.on('aborted', cancel); res.on('close', cancel)
    const timer = setTimeout(() => { timeout = true; controller.abort() }, config.timeoutMs)
    try {
      const input = req.body || {}
      try { validatePlanRequest(input) } catch (error) { return res.status(400).json({ code: 'VALIDATION', error: error.message }) }
      const plan = Object.fromEntries(['destination', 'startDate', 'endDate', 'budget', 'persons', 'preferences', 'pace'].map(key => [key, input[key]]))
      if (!config.aiModelApiKey) return res.status(503).json({ code: 'AI_NOT_CONFIGURED', error: 'AI服务尚未配置' })
      let feedback = '', result, report
      for (let attempt = 0; attempt < 3; attempt++) {
        calls++
        const response = await fetchImpl(config.aiModelApiEndpoint, {
          method: 'POST', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.aiModelApiKey },
          body: JSON.stringify({ model: config.models['open-source-llm'], temperature: 0.2, max_tokens: 12000,
            messages: [{ role: 'system', content: itineraryPrompt }, { role: 'user', content: JSON.stringify(plan) + feedback }] })
        })
        if (!response.ok) { response.body?.destroy(); return res.status(response.status === 429 ? 429 : 502).json({ code: 'SERVICE_UNAVAILABLE', error: '行程生成服务暂时不可用' }) }
        const data = await response.json()
        if (Number.isFinite(data.usage?.total_tokens) && data.usage.total_tokens >= 0) tokens += data.usage.total_tokens
        else usageKnown = false
        if (data.choices?.[0]?.finish_reason === 'length') return res.status(502).json({ code: 'INVALID_RESPONSE', error: '模型输出达到长度限制，请缩短行程后重试' })
        try {
          const content = data.choices?.[0]?.message?.content
          result = normalizeItinerary(JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')), plan)
          result = repairItinerary(result)
          report = inspectItinerary(result, plan)
          if (!report.issues.length) break
          feedback = '\n请修复以下约束冲突，不能虚构数据：' + JSON.stringify(report.issues) + '\n上次行程：' + JSON.stringify(result)
        } catch { result = null; report = null; feedback = '\n上次结果格式错误，请严格按指定结构返回完整日期。' }
      }
      if (!result) return res.status(502).json({ code: 'INVALID_RESPONSE', error: '模型返回的行程不完整或格式不正确' })
      if (report.issues.length) return res.status(422).json({ code: 'PLAN_CONFLICT', error: '行程仍有预算或时间冲突，请调整要求后重试', issues: report.issues, proposal: result })
      failed = false
      res.json({ ...result, validation: report, generation: { calls, tokens: usageKnown ? tokens : null, durationMs: Date.now() - start } })
    } catch {
      if (!res.destroyed) res.status(timeout ? 504 : 502).json({ code: timeout ? 'TIMEOUT' : 'SERVICE_UNAVAILABLE', error: timeout ? '行程生成超时' : '行程生成失败' })
    } finally {
      metrics({ calls, tokens, usageKnown, durationMs: Date.now() - start, failed })
      clearTimeout(timer); req.off('aborted', cancel); res.off('close', cancel)
    }
  }
}
