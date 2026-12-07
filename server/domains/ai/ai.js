import express from 'express';
import fetch from 'node-fetch';
import { readSSE } from '../../shared/stream/sse.js';
import { createRateLimiter } from '../../shared/rateLimit/rateLimiter.js';
import { analyzeAndStructureResponse } from './structure.js';
import { itineraryHandler } from './itinerary.js';
import { optimizeRoute } from '../../../src/utils/routeOptimization.js';

/**
 * AI 客服聊天域的 HTTP 路由。
 *
 * 该域是唯一会消耗上游真实配额的功能，因此限流、超时与"只按状态码分类"的错误屏蔽都放在这一层，
 * 对外只暴露 /chat 与 /models 两个端点。
 *
 * @param {{ config: object, fetchImpl?: typeof fetch }} options
 * @returns {import('express').Router}
 */
export function createAiRouter({ config, fetchImpl = fetch, metrics }) {
  const router = express.Router();
  router.post('/optimize-day', createRateLimiter({ limit: 30, windowMs: 60000, message: '规划计算过于频繁，请稍后重试' }), (req, res) => {
    try {
      if (!Array.isArray(req.body?.activities)) return res.status(400).json({ code: 'VALIDATION', error: '缺少活动' });
      const result = optimizeRoute(req.body.activities, req.body.matrix);
      res.json({ ...result, feasible: Boolean(result.proposal), basis: 'caller-supplied-travel-estimates' });
    } catch { res.status(400).json({ code: 'VALIDATION', error: '需要2至20项未完成活动及完整的整数分钟交通矩阵' }); }
  });
  // 每次上游调用都消耗真实配额与额度，不能让浏览器无限刷；按来源 IP 做固定窗口计数。
  const rateLimit = createRateLimiter({
    limit: config.aiRateLimit,
    windowMs: 60 * 1000,
    message: '当前请求过多，请稍后重试。'
  });
  router.post('/itinerary', rateLimit, itineraryHandler({ config, fetchImpl, metrics: values => {
    metrics?.observe('ai_calls_total', values.calls);
    metrics?.observe('ai_tokens_total', values.tokens);
    if (!values.usageKnown) metrics?.observe('ai_unknown_usage_total');
    metrics?.observe('ai_generation_ms_total', values.durationMs);
    if (values.failed) metrics?.observe('ai_validation_failures_total');
  } }));

  /**
   * 转发 AI 请求，统一返回 JSON 和结构化信息。
   */
  router.post('/chat', rateLimit, async (req, res) => {
    let cleanup = () => {};
    let timedOut = false;
    let disconnected = false;
    try {
      const { message, model = 'open-source-llm', systemPrompt = '你是一个专业的旅行客服AI助手，需要帮助用户解决旅行相关的问题。其他的日常问题也可以回答', structured = true, stream = false } = req.body || {};
      if (typeof message !== 'string' || !message.trim() || [...message.trim()].length > 2000) {
        return res.status(400).json({ code: 'VALIDATION', error: '消息内容需为1至2000个字符' });
      }
      if (!config.aiModelApiKey) {
        return res.status(503).json({ code: 'AI_NOT_CONFIGURED', error: 'AI服务尚未配置，请联系管理员。' });
      }
      const actualModel = typeof model === 'string' && Object.hasOwn(config.models, model)
        ? config.models[model] : config.models['open-source-llm'];
      const controller = new AbortController();
      const cancel = () => { if (!res.writableEnded) { disconnected = true; controller.abort(); } };
      req.on('aborted', cancel);
      res.on('close', cancel);
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, config.timeoutMs);
      cleanup = () => { clearTimeout(timer); req.off('aborted', cancel); res.off('close', cancel); };
      if (res.destroyed) { cancel(); return; }

      const response = await fetchImpl(config.aiModelApiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.aiModelApiKey },
        body: JSON.stringify({
          model: actualModel,
          messages: [
            { role: 'system', content: typeof systemPrompt === 'string' ? systemPrompt : JSON.stringify(systemPrompt) },
            { role: 'user', content: message.trim() }
          ],
          max_tokens: req.body?.purpose === 'itinerary' ? 12000 : 500, temperature: 0.7, stream: stream === true
        }),
        signal: controller.signal
      });
      if (!response.ok) {
        // 只根据状态码分类，不把上游原文或敏感诊断返回浏览器。
        response.body?.destroy();
        const failure = response.status === 401 || response.status === 403
          ? { status: 401, code: 'AI_AUTH_FAILED', error: 'AI服务认证失败，请联系管理员。' }
          : response.status === 404
            ? { status: 404, code: 'AI_ENDPOINT_INVALID', error: 'AI服务地址配置有误，请联系管理员。' }
            : response.status === 429
              ? { status: 429, code: 'RATE_LIMIT', error: '当前请求过多，请稍后重试。' }
              : { status: 502, code: 'SERVICE_UNAVAILABLE', error: 'AI服务暂时不可用，请稍后重试。' };
        return res.status(failure.status).json({ code: failure.code, error: failure.error });
      }
      if (stream === true) {
        if (!response.headers.get('content-type')?.includes('text/event-stream')) {
          response.body?.destroy();
          throw new SyntaxError('Expected SSE');
        }
        res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
        res.flushHeaders();
        const emit = data => res.write(`data: ${JSON.stringify(data)}\n\n`);
        let text = '', completed = false;
        for await (const raw of readSSE(response.body)) {
          if (raw === '[DONE]') { completed = true; break; }
          const data = JSON.parse(raw);
          if (data.error) throw new Error('Upstream stream failure');
          const delta = data.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta) { text += delta; emit({ delta }); }
        }
        if (!completed || !text.trim()) throw new SyntaxError('Incomplete reply');
        emit({ done: true, structuredInfo: structured ? analyzeAndStructureResponse(text) : null });
        res.end();
        return;
      }
      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text;
      if (typeof text !== 'string' || !text.trim()) {
        return res.status(502).json({ code: 'INVALID_RESPONSE', error: 'AI服务返回的数据格式异常，请稍后重试。' });
      }
      if (!disconnected && !res.destroyed) res.json({
        ...data, structuredInfo: structured ? analyzeAndStructureResponse(text) : null
      });
    } catch (error) {
      if (disconnected || res.destroyed) return;
      const failure = timedOut
        ? { status: 504, code: 'TIMEOUT', error: 'AI服务响应超时，请稍后重试。' }
        : error instanceof SyntaxError
          ? { status: 502, code: 'INVALID_RESPONSE', error: 'AI服务返回的数据格式异常，请稍后重试。' }
          : { status: 502, code: 'SERVICE_UNAVAILABLE', error: 'AI服务暂时不可用，请稍后重试。' };
      if (res.headersSent) res.end(`data: ${JSON.stringify({ code: failure.code, error: failure.error })}\n\n`);
      else res.status(failure.status).json({ code: failure.code, error: failure.error });
    } finally { cleanup(); }
  });

  // 获取可用模型列表
  router.get('/models', (req, res) => {
    res.json({ models: Object.keys(config.models) });
  });

  return router;
}
