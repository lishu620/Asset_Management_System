import { ok, assetFilterQuery, idParams, paginationQuery } from './schemas.js';
import { parse } from '../lib/utils.js';
import { getPublicMeta } from '../services/dictionaryService.js';
import { getAssetDetail, listAssets, listFinanceGroups } from '../services/assetService.js';
import { getGroupDetail, listGroups } from '../services/groupService.js';
import { getStats } from '../services/statsService.js';
import { getAttachment, sendAttachment } from '../services/attachmentService.js';

export async function publicRoutes(app) {
  const publicLimit = {
    rateLimit: { max: app.config.publicRateLimit, timeWindow: '1 minute' },
  };
  const contentLimit = {
    rateLimit: { max: app.config.publicRateLimit * 3, timeWindow: '1 minute' },
  };

  app.get('/api/public/meta', { config: publicLimit }, async () => {
    return ok(await getPublicMeta(app.db));
  });

  app.get('/api/public/assets', { config: publicLimit }, async (request) => {
    const query = parse(assetFilterQuery, request.query);
    return ok(await listAssets(app.db, query));
  });

  app.get('/api/public/finance-groups', { config: publicLimit }, async (request) => {
    const query = parse(paginationQuery, request.query);
    return ok(await listFinanceGroups(app.db, query));
  });

  app.get('/api/public/groups', { config: publicLimit }, async (request) => {
    const query = parse(paginationQuery, request.query);
    return ok(await listGroups(app.db, query));
  });

  app.get('/api/public/groups/:id', { config: publicLimit }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getGroupDetail(app.db, id));
  });

  app.get('/api/public/stats', { config: publicLimit }, async () => {
    return ok(await getStats(app.db));
  });

  app.get('/api/public/assets/:id', { config: publicLimit }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getAssetDetail(app.db, id));
  });

  app.get('/api/public/attachments/:id/content', { config: contentLimit }, async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const row = await getAttachment(app.db, id, { publicOnly: true });
    return sendAttachment(reply, app.storage, row, { cache: true });
  });
}
