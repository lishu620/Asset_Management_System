import { loadConfig } from './config.js';
import { buildKnex, initDb, waitForDb } from './db/index.js';
import { createStorage, waitForStorage } from './services/storage.js';
import { createApp } from './app.js';

async function main() {
  const config = loadConfig();
  const db = buildKnex(config);
  await waitForDb(db, console);
  await initDb(db, config, console);

  const storage = createStorage(config, console);
  if (config.storageDriver === 'minio') {
    await waitForStorage(storage, console);
  } else {
    await storage.ensureReady();
  }

  const app = await createApp({ config, db, storage });
  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    try { await app.close(); } catch (err) { app.log.error({ err }, 'error closing app'); }
    try { await db.destroy(); } catch (err) { app.log.error({ err }, 'error closing db'); }
    process.exit(0);
  };
  process.on('SIGINT', () => { shutdown('SIGINT'); });
  process.on('SIGTERM', () => { shutdown('SIGTERM'); });

  await app.listen({ host: config.host, port: config.port });
  app.log.info(`资产管理系统 API 已启动: http://${config.host}:${config.port}`);
}

main().catch((err) => {
  console.error('[server] 启动失败:', err);
  process.exit(1);
});
