/**
 * Node 后端进程入口：只做"启动"这一件事。
 *
 * 依赖注入、路由挂载等组装逻辑全部在 server/app.js 的 createApp()，
 * 这样测试可以直接拿到 app 而不必启动进程或读取 .env。
 */
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { createApp } from './server/app.js';
import { readServerConfig } from './server/shared/config/serverConfig.js';
import { createPostgresStore } from './server/shared/storage/postgres.js';

try {
  loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const config = readServerConfig();
const store = process.env.DATABASE_URL ? createPostgresStore(process.env.DATABASE_URL) : undefined;
if (store) await store.initialize();
const app = createApp({ config, store });

const server = app.listen(config.port, () => {
  const port = server.address().port;
  console.log(`Node.js后端服务器已启动，监听端口 ${port}`);
  console.log(`- 健康检查: http://localhost:${port}/api/health`);
  console.log(`- 模型列表: http://localhost:${port}/api/ai/models`);
  console.log(`- AI聊天接口: http://localhost:${port}/api/ai/chat (JSON 和结构化输出)`);
  if (!config.aiModelApiKey) {
    console.warn('未配置 GLAI2_API_KEY，AI 聊天接口暂不可用。');
  }
});
