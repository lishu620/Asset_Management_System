import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { ApiError } from './lib/utils.js';
import { isDuplicateError } from './db/index.js';
import { registerAuth } from './middleware/auth.js';
import { publicRoutes } from './routes/public.js';
import { authRoutes } from './routes/auth.js';
import { secureRoutes } from './routes/secure.js';
import { adminAssetRoutes } from './routes/adminAssets.js';
import { attachmentRoutes } from './routes/attachments.js';
import { dictionaryRoutes } from './routes/dictionaries.js';
import { groupRoutes } from './routes/groups.js';
import { userRoutes } from './routes/users.js';
import { floorPlanRoutes } from './routes/floorPlans.js';
import { ok } from './routes/schemas.js';

export async function createApp({ config, db, storage, logger }) {
  const app = Fastify({
    logger: logger === undefined
      ? {
          level: config.logLevel,
          redact: ['req.headers.authorization', 'req.headers.cookie'],
        }
      : logger,
    trustProxy: config.trustProxy,
    bodyLimit: 2 * 1024 * 1024,
    routerOptions: { ignoreTrailingSlash: true },
  });

  app.decorate('config', config);
  app.decorate('db', db);
  app.decorate('storage', storage);

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  if (config.corsOrigins.length) {
    await app.register(cors, {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (config.corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 86400,
    });
  }

  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => ({
      ok: false,
      error: { code: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' },
    }),
  });

  await app.register(multipart, {
    limits: {
      fileSize: config.uploadMaxBytes,
      files: 1,
      fields: 10,
      fieldSize: 1024 * 1024,
    },
  });

  await registerAuth(app);

  app.get('/api/health', async () => {
    await app.db.raw('select 1 as ok');
    return ok({ status: 'up', version: config.buildVersion || null, time: new Date().toISOString() });
  });

  await publicRoutes(app);
  await authRoutes(app);
  await secureRoutes(app);
  await adminAssetRoutes(app);
  await attachmentRoutes(app);
  await dictionaryRoutes(app);
  await groupRoutes(app);
  await userRoutes(app);
  await floorPlanRoutes(app);

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      ok: false,
      error: { code: 'NOT_FOUND', message: `接口不存在：${request.method} ${request.url}` },
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      reply.code(error.status).send({
        ok: false,
        error: { code: error.code, message: error.message, details: error.details },
      });
      return;
    }
    if (error.statusCode === 429) {
      reply.code(429).send({
        ok: false,
        error: { code: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' },
      });
      return;
    }
    if (error.code === 'FST_REQ_FILE_TOO_LARGE' || error.statusCode === 413) {
      reply.code(413).send({
        ok: false,
        error: {
          code: 'FILE_TOO_LARGE',
          message: `上传文件不能超过 ${Math.round(config.uploadMaxBytes / 1024 / 1024)}MB`,
        },
      });
      return;
    }
    if (error.validation) {
      reply.code(400).send({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: '请求参数不合法', details: error.validation },
      });
      return;
    }
    if (isDuplicateError(error)) {
      reply.code(409).send({
        ok: false,
        error: { code: 'DUPLICATE', message: '数据重复，请检查编号或名称是否已存在' },
      });
      return;
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      reply.code(error.statusCode).send({
        ok: false,
        error: { code: error.code || 'BAD_REQUEST', message: error.message || '请求不合法' },
      });
      return;
    }
    request.log.error({ err: error }, 'unhandled error');
    reply.code(500).send({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: config.isProd ? '服务器内部错误，请联系管理员' : `服务器内部错误：${error.message}`,
      },
    });
  });

  return app;
}
