/**
 * Node 后端组装入口。
 *
 * server.js 只负责"启动"（加载 .env、监听端口、打印提示），
 * 这里是可被测试直接 import 的纯工厂：不监听端口、不读 .env，一切依赖由调用方传入。
 * 新增后端业务域时，只需在 domains/ 下新增工厂并在 createApp 里挂一行。
 */
import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import { readServerConfig } from './shared/config/serverConfig.js';
import { createAuthRouter } from './shared/auth/auth.js';
import { requestBodyErrorHandler } from './shared/errors/requestBodyError.js';
import { createAiRouter } from './domains/ai/ai.js';
import { createCollaborationRouter } from './domains/collaboration/collaboration.js';
import { amapProxy } from './domains/map/amapProxy.js';
import { shareRouter } from './domains/shares/travelShares.js';
import { createWeatherRouter } from './domains/weather/weather.js';
import { createMetrics } from './shared/metrics/metrics.js';

/** 协作账号、成员关系与协商内容的默认落盘目录（已在 .gitignore 中）。 */
export const DEFAULT_COLLABORATION_DIR = fileURLToPath(new URL('../logs/runtime/collaboration', import.meta.url));

/**
 * 组装 Express 应用。
 *
 * @param {object} [options]
 * @param {object} [options.config] 已解析的服务配置，缺省时按 process.env 解析
 * @param {Record<string, string | undefined>} [options.env] 供配置解析与各域读取的环境变量
 * @param {(app: import('express').Express) => void} [options.extend] 测试或扩展用的追加挂载钩子
 * @returns {import('express').Express}
 */
export function createApp({ config = readServerConfig(), env = process.env, extend, store } = {}) {
  const app = express();
  const metrics = createMetrics(env.MONITOR_SECRET);
  app.use(metrics.middleware);
  app.get('/api/internal/metrics', metrics.endpoint);
  const collaborationDirectory = env.COLLAB_DATA_DIR?.trim() || DEFAULT_COLLABORATION_DIR;

  // 中间件配置
  app.use(cors());
  // Browser clients send ordinary JSON; reject compressed bodies before inflation.
  // 共享每日行程（最多 31 天 × 30 项）比普通请求大，因此放宽到 512KB。
  app.use(express.json({ inflate: false, limit: '512kb' }));
  app.use('/_AMapService', amapProxy({
    key: env.VITE_AMAP_KEY?.trim(),
    securityCode: env.AMAP_SECURITY_JS_CODE?.trim(),
    log: env.AMAP_DIAGNOSTICS === '1' ? metadata => console.log('MAP_PROXY', JSON.stringify(metadata)) : undefined
  }));
  app.use('/api/ai', createAiRouter({ config, metrics }));
  app.use('/api/auth', createAuthRouter({ directory: collaborationDirectory, store }));
  app.use('/api/collaboration', createCollaborationRouter({
    store,
    directory: collaborationDirectory,
    chatSecret: env.CHAT_AUTH_SECRET?.trim() || '',
    chatInternalUrl: env.CHAT_INTERNAL_URL?.trim() || 'http://127.0.0.1:8080',
    chatAdminSecret: env.CHAT_ADMIN_SECRET?.trim() || ''
  }));
  app.use('/api/travel-shares', shareRouter({ directory: env.TRAVEL_SHARES_DIR }));
  app.use('/api/weather', createWeatherRouter({ endpoint: env.WEATHER_API_ENDPOINT?.trim() || undefined }));

  // 健康检查端点
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // 无效 JSON 和请求体过大也返回与业务接口一致的 JSON 错误。
  app.use(requestBodyErrorHandler);

  if (extend) extend(app);
  return app;
}
