import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const bool = (v, fallback = false) => {
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
};
const int = (v, fallback) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
};

// 未注入 APP_VERSION 时（本地直接 node src/server.js）退回仓库 VERSION 大版本，
// 避免 /api/health 显示空版本；正式部署始终由构建参数覆盖。
function fallbackVersion() {
  try {
    const major = fs.readFileSync(path.resolve(process.cwd(), 'VERSION'), 'utf8').trim();
    if (/^\d+$/.test(major)) return `${new Date().getFullYear()}-v${major}`;
  } catch { /* 忽略：没有 VERSION 文件 */ }
  return '';
}

export function loadConfig(overrides = {}) {
  const env = process.env;
  const isProd = (env.NODE_ENV || 'development') === 'production';
  const config = {
    nodeEnv: env.NODE_ENV || 'development',
    isProd,
    host: env.HOST || '0.0.0.0',
    port: int(env.PORT, 3000),
    logLevel: env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
    // 由 Docker 构建注入（APP_VERSION 构建参数），用于确认服务器实际运行的镜像版本。
    buildVersion: env.APP_VERSION || fallbackVersion(),

    dbClient: env.DB_CLIENT || 'mysql',
    dbHost: env.DB_HOST || '127.0.0.1',
    dbPort: int(env.DB_PORT, 3306),
    dbUser: env.DB_USER || 'asset',
    dbPassword: env.DB_PASSWORD || 'asset',
    dbName: env.DB_NAME || 'asset_management',
    sqliteFile: env.SQLITE_FILE || path.resolve('data/asset-management.sqlite'),
    dbPoolMin: int(env.DB_POOL_MIN, 0),
    dbPoolMax: int(env.DB_POOL_MAX, 10),

    jwtSecret: env.JWT_SECRET || (isProd ? '' : 'dev-only-insecure-jwt-secret-change-me'),
    jwtExpiresIn: env.JWT_EXPIRES_IN || '12h',

    adminUsername: (env.ADMIN_USERNAME || 'admin').toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD || (isProd ? '' : 'Admin@123456'),
    adminDisplayName: env.ADMIN_DISPLAY_NAME || '系统管理员',
    operatorUsername: (env.OPERATOR_USERNAME || 'operator').toLowerCase(),
    operatorPassword: env.OPERATOR_PASSWORD || (isProd ? '' : 'Operator@123456'),
    operatorDisplayName: env.OPERATOR_DISPLAY_NAME || '资产操作员',

    minioEndpoint: env.MINIO_ENDPOINT || '127.0.0.1',
    minioPort: int(env.MINIO_PORT, 9000),
    minioUseSSL: bool(env.MINIO_USE_SSL, false),
    minioAccessKey: env.MINIO_ACCESS_KEY || 'minioadmin',
    minioSecretKey: env.MINIO_SECRET_KEY || 'minioadmin',
    minioBucket: env.MINIO_BUCKET || 'asset-files',
    storageDriver: env.STORAGE_DRIVER || (isProd ? 'minio' : 'local'),
    localStorageDir: env.LOCAL_STORAGE_DIR || path.resolve('data/uploads'),
    uploadMaxBytes: int(env.UPLOAD_MAX_MB, 10) * 1024 * 1024,

    corsOrigins: (env.CORS_ORIGIN || (isProd ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
      .split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: bool(env.TRUST_PROXY, true),
    publicRateLimit: int(env.PUBLIC_RATE_LIMIT_PER_MIN, 300),
    loginRateLimit: int(env.LOGIN_RATE_LIMIT_PER_MIN, 10),
    seedDefaultPrefix: env.SEED_DEFAULT_PREFIX || 'ZC',
    seedDemo: bool(env.SEED_DEMO, false),
    ...overrides,
  };

  if (config.isProd) {
    if (!config.jwtSecret || config.jwtSecret.length < 16) {
      throw new Error('生产环境必须配置 JWT_SECRET（至少 16 位）');
    }
    if (!config.adminPassword || config.adminPassword.length < 8) {
      throw new Error('生产环境必须配置 ADMIN_PASSWORD（至少 8 位）');
    }
    if (!config.operatorPassword || config.operatorPassword.length < 8) {
      throw new Error('生产环境必须配置 OPERATOR_PASSWORD（至少 8 位）');
    }
    if (config.adminUsername === config.operatorUsername) {
      throw new Error('ADMIN_USERNAME 与 OPERATOR_USERNAME 不能相同');
    }
    if (!config.dbPassword || config.dbPassword.length < 8) {
      throw new Error('生产环境必须配置至少 8 位的 DB_PASSWORD');
    }
    if (!config.minioAccessKey || config.minioAccessKey === 'minioadmin' || !config.minioSecretKey || config.minioSecretKey === 'minioadmin' || config.minioSecretKey.length < 8) {
      throw new Error('生产环境必须配置独立的 MINIO_ACCESS_KEY / MINIO_SECRET_KEY（不能使用 minioadmin）');
    }
    const placeholders = [
      ['JWT_SECRET', config.jwtSecret],
      ['ADMIN_PASSWORD', config.adminPassword],
      ['OPERATOR_PASSWORD', config.operatorPassword],
      ['DB_PASSWORD', config.dbPassword],
      ['MINIO_ACCESS_KEY', config.minioAccessKey],
      ['MINIO_SECRET_KEY', config.minioSecretKey],
    ];
    for (const [name, value] of placeholders) {
      if (!value || value.includes('请替换') || value.includes('change-me')) {
        throw new Error(`生产环境 ${name} 仍是示例占位值，请修改后再启动`);
      }
    }
  }
  if (!['mysql', 'sqlite', 'better-sqlite3'].includes(config.dbClient)) {
    throw new Error(`不支持的 DB_CLIENT: ${config.dbClient}`);
  }
  if (!['minio', 'local'].includes(config.storageDriver)) {
    throw new Error(`不支持的 STORAGE_DRIVER: ${config.storageDriver}`);
  }
  return config;
}
