import { ok, idParams, clientRequestIdSchema } from './schemas.js';
import { badRequest, parse } from '../lib/utils.js';
import { deleteAttachment, uploadAttachment } from '../services/attachmentService.js';

export async function attachmentRoutes(app) {
  const operator = app.requireRole('OPERATOR');

  app.post('/api/admin/attachments', {
    preHandler: operator,
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, async (request) => {
    const file = await request.file();
    if (!file) throw badRequest('请选择要上传的文件');
    const kind = request.query.kind || 'photo';
    if (!['photo', 'file'].includes(kind)) throw badRequest('附件类型无效');
    let assetId = null;
    if (request.query.assetId !== undefined && request.query.assetId !== '') {
      assetId = Number(request.query.assetId);
      if (!Number.isInteger(assetId) || assetId <= 0) throw badRequest('资产 ID 无效');
    }
    let clientRequestId = null;
    if (request.query.clientRequestId !== undefined && request.query.clientRequestId !== '') {
      clientRequestId = parse(clientRequestIdSchema, request.query.clientRequestId);
    }
    const attachment = await uploadAttachment(
      { db: app.db, storage: app.storage, config: app.config },
      request.user,
      file,
      { kind, assetId, clientRequestId },
    );
    return ok(attachment);
  });

  app.delete('/api/admin/attachments/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteAttachment({ db: app.db, storage: app.storage }, request.user, id));
  });
}
