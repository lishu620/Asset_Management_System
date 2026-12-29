import crypto from 'node:crypto';
import path from 'node:path';
import { badRequest, notFound, toIso } from '../lib/utils.js';
import { isDuplicateError } from '../db/index.js';
import { writeLog } from './logService.js';

const PHOTO_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/pjpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/bmp', 'bmp'],
]);

function safeFileName(name) {
  const base = path.basename(String(name || 'file')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'file').slice(0, 200);
}

function mapAttachment(row) {
  return {
    id: Number(row.id),
    assetId: row.asset_id == null ? null : Number(row.asset_id),
    kind: row.kind,
    fileName: row.file_name,
    contentType: row.content_type,
    size: Number(row.size),
    createdAt: toIso(row.created_at),
    url: row.kind === 'photo' && row.asset_id != null ? `/api/public/attachments/${row.id}/content` : null,
  };
}

export async function uploadAttachment(ctx, actor, file, { kind = 'photo', assetId = null, clientRequestId = null } = {}) {
  const { db, storage, config } = ctx;
  if (!['photo', 'file'].includes(kind)) throw badRequest('附件类型无效');
  const fileName = safeFileName(file.filename);
  const buffer = await file.toBuffer();
  if (!buffer.length) throw badRequest('上传文件为空');
  if (buffer.length > config.uploadMaxBytes) {
    throw badRequest(`文件不能超过 ${Math.round(config.uploadMaxBytes / 1024 / 1024)}MB`);
  }
  const requestId = clientRequestId ? String(clientRequestId) : null;
  if (requestId) {
    const existing = await db('attachments').where({ client_request_id: requestId }).first();
    if (existing) {
      if (Number(existing.uploaded_by) !== Number(actor.id)) {
        throw badRequest('离线同步标识已被其他用户使用');
      }
      return mapAttachment(existing);
    }
  }
  let contentType = String(file.mimetype || 'application/octet-stream').toLowerCase();
  let ext = PHOTO_TYPES.get(contentType) || null;
  if (kind === 'photo') {
    if (!ext) throw badRequest('照片仅支持 JPG、PNG、WebP、GIF、BMP 格式');
  } else {
    const rawExt = path.extname(fileName).replace('.', '').toLowerCase();
    ext = /^[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : 'bin';
  }

  let boundAsset = null;
  if (assetId !== null && assetId !== undefined && assetId !== '') {
    boundAsset = await db('assets').where({ id: Number(assetId) }).whereNull('deleted_at').first();
    if (!boundAsset) throw badRequest('资产不存在或已删除');
  }

  const now = new Date();
  const objectKey = `${kind}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${ext}`;
  await storage.put(objectKey, buffer, kind === 'photo' ? contentType : 'application/octet-stream');

  let id;
  try {
    [id] = await db('attachments').insert({
      asset_id: boundAsset ? Number(boundAsset.id) : null,
      client_request_id: requestId,
      kind,
      file_name: fileName,
      object_key: objectKey,
      content_type: contentType,
      size: buffer.length,
      uploaded_by: actor.id,
    });
  } catch (err) {
    await storage.remove(objectKey).catch(() => {});
    if (requestId && isDuplicateError(err)) {
      const existing = await db('attachments').where({ client_request_id: requestId }).first();
      if (existing) {
        if (Number(existing.uploaded_by) !== Number(actor.id)) {
          throw badRequest('离线同步标识已被其他用户使用');
        }
        return mapAttachment(existing);
      }
    }
    throw err;
  }
  if (boundAsset) {
    await writeLog(db, {
      assetId: Number(boundAsset.id), actorId: actor.id, actorName: actor.displayName,
      action: 'ATTACH_ADD', changes: { fileName, attachmentId: Number(id), kind },
    });
  }
  const row = await db('attachments').where({ id }).first();
  return mapAttachment(row);
}

export async function deleteAttachment(ctx, actor, id) {
  const { db, storage } = ctx;
  const row = await db('attachments').where({ id }).first();
  if (!row) throw notFound('附件不存在');
  await db.transaction(async (trx) => {
    await trx('attachments').where({ id }).delete();
    if (row.asset_id) {
      await writeLog(trx, {
        assetId: Number(row.asset_id), actorId: actor.id, actorName: actor.displayName,
        action: 'ATTACH_REMOVE', changes: { fileName: row.file_name, attachmentId: Number(id), kind: row.kind },
      });
    }
  });
  await storage.remove(row.object_key).catch(() => {});
  return { deleted: true };
}

export async function getAttachment(db, id, { publicOnly = false } = {}) {
  const row = await db('attachments').where({ id }).first();
  if (!row) throw notFound('附件不存在');
  if (publicOnly) {
    if (row.kind !== 'photo' || row.asset_id == null) throw notFound('附件不存在');
    const asset = await db('assets').where({ id: row.asset_id }).whereNull('deleted_at').first('id');
    if (!asset) throw notFound('附件不存在');
  }
  return row;
}

export async function sendAttachment(reply, storage, row, { cache = true } = {}) {
  let contentType = row.content_type;
  if (row.kind === 'file') contentType = 'application/octet-stream';
  reply.header('Content-Type', contentType || 'application/octet-stream');
  reply.header('X-Content-Type-Options', 'nosniff');
  const encoded = encodeURIComponent(row.file_name || 'file');
  if (row.kind === 'photo' || row.kind === 'floorplan') {
    // 照片与平面图底图直接内联渲染；平面图底图是 <img> 的来源，不能作为附件下载。
    reply.header('Content-Disposition', `inline; filename*=UTF-8''${encoded}`);
    reply.header('Cache-Control', cache ? 'public, max-age=300' : 'private, no-store');
  } else {
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encoded}`);
    reply.header('Cache-Control', 'private, no-store');
  }
  const stream = await storage.getStream(row.object_key);
  return reply.send(stream);
}

export { mapAttachment };
