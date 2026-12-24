import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Client as MinioClient } from 'minio';
import { ApiError } from '../lib/utils.js';

export function createStorage(config, logger = console) {
  if (config.storageDriver === 'local') {
    const root = path.resolve(config.localStorageDir);
    fs.mkdirSync(root, { recursive: true });
    return {
      driver: 'local',
      async ensureReady() {},
      async put(objectKey, buffer) {
        const target = path.join(root, objectKey);
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.writeFile(target, buffer);
      },
      async getStream(objectKey) {
        const target = path.join(root, objectKey);
        if (!fs.existsSync(target)) throw new ApiError(404, 'FILE_NOT_FOUND', '文件不存在');
        return fs.createReadStream(target);
      },
      async remove(objectKey) {
        await fsp.rm(path.join(root, objectKey), { force: true });
      },
    };
  }

  const client = new MinioClient({
    endPoint: config.minioEndpoint,
    port: config.minioPort,
    useSSL: config.minioUseSSL,
    accessKey: config.minioAccessKey,
    secretKey: config.minioSecretKey,
  });
  let ready = false;
  async function ensureReady() {
    if (ready) return;
    const exists = await client.bucketExists(config.minioBucket);
    if (!exists) {
      await client.makeBucket(config.minioBucket);
      logger.info?.(`[storage] created bucket ${config.minioBucket}`);
    }
    ready = true;
  }
  return {
    driver: 'minio',
    ensureReady,
    async put(objectKey, buffer, contentType) {
      await ensureReady();
      await client.putObject(config.minioBucket, objectKey, buffer, buffer.length, {
        'Content-Type': contentType || 'application/octet-stream',
      });
    },
    async getStream(objectKey) {
      await ensureReady();
      try {
        return await client.getObject(config.minioBucket, objectKey);
      } catch (err) {
        if (err && (err.code === 'NoSuchKey' || err.code === 'NotFound')) {
          throw new ApiError(404, 'FILE_NOT_FOUND', '文件不存在');
        }
        throw err;
      }
    },
    async remove(objectKey) {
      await ensureReady();
      await client.removeObject(config.minioBucket, objectKey);
    },
  };
}

export async function waitForStorage(storage, logger = console, attempts = 15, delayMs = 2000) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await storage.ensureReady();
      return;
    } catch (err) {
      logger.warn?.(`[storage] waiting for object storage (${i}/${attempts}): ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  logger.error?.('[storage] object storage unavailable, uploads will fail until it is ready');
}
