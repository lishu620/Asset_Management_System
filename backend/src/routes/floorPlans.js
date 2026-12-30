import { z } from 'zod';
import {
  floorPlanSchema, floorPlanUpdateSchema, idParams, markerSchema, markerUpdateSchema, ok,
} from './schemas.js';
import { badRequest, parse } from '../lib/utils.js';
import {
  addMarker, createFloorPlan, deleteFloorPlan, deleteMarker, getFloorPlan, getPlanImage,
  listFloorPlans, listPlaceableAssets, listPublishedPlans, getPublishedPlan, getFloorPlansForLocation,
  updateFloorPlan, updateMarker,
} from '../services/floorPlanService.js';
import { sendAttachment } from '../services/attachmentService.js';

export async function floorPlanRoutes(app) {
  const operator = app.requireRole('OPERATOR');
  const planParams = idParams.extend({ planId: z.coerce.number().int().positive() });

  // ---- 匿名可读（仅已发布）----
  app.get('/api/public/floorplans', async () => ok(await listPublishedPlans(app.db)));

  app.get('/api/public/floorplans/:id', async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getPublishedPlan(app.db, id));
  });

  app.get('/api/public/floorplans/:id/image', async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const row = await getPlanImage(app.db, id, { publishedOnly: true });
    return sendAttachment(reply, app.storage, { ...row, kind: 'floorplan' }, { cache: true });
  });

  app.get('/api/public/locations/:id/floorplans', async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getFloorPlansForLocation(app.db, id));
  });

  // ---- 操作员维护 ----
  app.get('/api/admin/floorplans', { preHandler: operator }, async () => ok(await listFloorPlans(app.db)));

  app.get('/api/admin/floorplans/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getFloorPlan(app.db, id));
  });

  app.get('/api/admin/floorplans/:id/image', { preHandler: operator }, async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const row = await getPlanImage(app.db, id);
    return sendAttachment(reply, app.storage, { ...row, kind: 'floorplan' }, { cache: false });
  });

  // 图上“选资产”用：返回该平面图所在区域下、尚未在这张图上标注过的资产。
  app.get('/api/admin/floorplans/:id/assets', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await listPlaceableAssets(app.db, id, request.query || {}));
  });

  // multipart 的文件字段必须在遍历中立即读入 buffer，否则 for-await 会停在文件 part 上。
  app.post('/api/admin/floorplans', {
    preHandler: operator,
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const fields = {};
    let file = null;
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        if (file) throw badRequest('只能上传一张平面图图片');
        file = {
          filename: part.filename,
          mimetype: part.mimetype,
          buffer: await part.toBuffer(),
        };
      } else if (part.fieldname && part.value != null) {
        fields[part.fieldname] = String(part.value);
      }
    }
    const data = parse(floorPlanSchema, fields);
    if (!file) throw badRequest('请选择平面图图片（PNG / JPG / WebP）');
    reply.code(201);
    return ok(await createFloorPlan(app, request.user, { ...data, file }));
  });

  app.patch('/api/admin/floorplans/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(floorPlanUpdateSchema, request.body);
    return ok(await updateFloorPlan(app.db, id, data));
  });

  app.delete('/api/admin/floorplans/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteFloorPlan(app, id));
  });

  app.post('/api/admin/floorplans/:id/markers', { preHandler: operator }, async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const data = parse(markerSchema, request.body);
    reply.code(201);
    return ok(await addMarker(app.db, request.user, id, data));
  });

  app.patch('/api/admin/floorplans/:planId/markers/:id', { preHandler: operator }, async (request) => {
    const { planId, id } = parse(planParams, request.params);
    const data = parse(markerUpdateSchema, request.body);
    return ok(await updateMarker(app.db, planId, id, data));
  });

  app.delete('/api/admin/floorplans/:planId/markers/:id', { preHandler: operator }, async (request) => {
    const { planId, id } = parse(planParams, request.params);
    return ok(await deleteMarker(app.db, planId, id));
  });
}
