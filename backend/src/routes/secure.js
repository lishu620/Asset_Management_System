import { ok, idParams, paginationQuery } from './schemas.js';
import { parse } from '../lib/utils.js';
import { listAssetHistory } from '../services/logService.js';
import { getAttachment, sendAttachment } from '../services/attachmentService.js';

export async function secureRoutes(app) {
  app.get('/api/secure/assets/:id/history', {
    preHandler: app.authenticate,
  }, async (request) => {
    const { id } = parse(idParams, request.params);
    const query = parse(paginationQuery, request.query);
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const data = await listAssetHistory(app.db, id, {
      page,
      pageSize,
      offset: (page - 1) * pageSize,
    });
    return ok(data);
  });

  app.get('/api/secure/attachments/:id/content', {
    preHandler: app.authenticate,
  }, async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const row = await getAttachment(app.db, id);
    return sendAttachment(reply, app.storage, row, { cache: false });
  });
}
