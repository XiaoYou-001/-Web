export function readServerConfig(env = process.env) {
  const port = Number(env.PORT ?? 3001);
  const timeoutMs = Number(env.AI_REQUEST_TIMEOUT_MS ?? 30000);
  const endpoint = env.AI_API_ENDPOINT || 'https://glai2.wuxidata.com.cn:4001/v1/chat/completions';
  const url = new URL(endpoint);

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT 必须为 0 到 65535 之间的整数');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 300000) {
    throw new Error('AI_REQUEST_TIMEOUT_MS 必须为 1 到 300000 之间的整数');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('AI_API_ENDPOINT 必须是无内嵌凭证的 HTTP 或 HTTPS 地址');
  }

  return {
    port,
    timeoutMs,
    aiRateLimit: readPositiveInt(env.AI_RATE_LIMIT_PER_MINUTE, 30, 'AI_RATE_LIMIT_PER_MINUTE'),
    aiModelApiEndpoint: endpoint,
    aiModelApiKey: env.GLAI2_API_KEY?.trim() || '',
    models: {
      'open-source-llm': 'deepseek-v4-flash',
      'deepseek-v4-flash': 'deepseek-v4-flash'
    }
  };
}

function readPositiveInt(raw, fallback, name) {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || value > 10000) {
    throw new Error(`${name} 必须为 1 到 10000 之间的整数`);
  }
  return value;
}
