import {
  assetTypeSchema, assetTypeUpdateSchema, codeTypeRenameSchema, codeTypeSchema, codeTypeUpdateSchema, createLocationSchema,
  locationMarkerSchema, locationMarkersSchema,
  ok, fieldSchema, fieldUpdateSchema, idParams,
  nodeSchema, nodeUpdateSchema, prefixSchema, prefixUpdateSchema, statusSchema,
  statusUpdateSchema, typeTemplateSchema,
} from './schemas.js';
import { parse, badRequest } from '../lib/utils.js';
import {
  createCodeType, createField, createNode, createPrefix, createStatus, createType, deleteCodeType,
  deleteField, deleteNode, deletePrefix, deleteStatus, deleteType, getTypeTemplate, listCodeTypes,
  listFields, listNodes, listPrefixes, listStatuses, listTypes, placePlanMarkers,
  renameCodeTypeWithPrefix, replaceTypeTemplate, updateCodeType,
  updateField, updateNode, updatePrefix, updateStatus, updateType,
} from '../services/dictionaryService.js';
import {
  buildAreaLocationTemplate, exportAreaLocations, importAreaLocations,
} from '../services/areaLocationExcel.js';
import {
  bindLocationMarker, getFloorPlansForLocations, linkMarkersToLocation, setLocationMarkers,
} from '../services/floorPlanService.js';

function stamp() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

const TREE_TABLES = ['departments', 'areas', 'locations'];

export async function dictionaryRoutes(app) {
  const operator = app.requireRole('OPERATOR');
  const routeOpts = { preHandler: operator };

  app.get('/api/admin/statuses', routeOpts, async () => {
    return ok(await listStatuses(app.db, { withCounts: true }));
  });

  app.get('/api/admin/code-types', routeOpts, async () => {
    return ok(await listCodeTypes(app.db, { withCounts: true }));
  });
  app.post('/api/admin/code-types', routeOpts, async (request, reply) => {
    const data = parse(codeTypeSchema, request.body);
    reply.code(201);
    return ok(await createCodeType(app.db, data));
  });
  app.patch('/api/admin/code-types/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(codeTypeUpdateSchema, request.body);
    return ok(await updateCodeType(app.db, id, data));
  });
  app.post('/api/admin/code-types/:id/rename-prefix', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(codeTypeRenameSchema, request.body);
    return ok(await renameCodeTypeWithPrefix(app.db, id, data));
  });
  app.delete('/api/admin/code-types/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteCodeType(app.db, id));
  });

  app.get('/api/admin/asset-types', routeOpts, async () => {
    return ok(await listTypes(app.db, { withCounts: true }));
  });
  app.post('/api/admin/asset-types', routeOpts, async (request, reply) => {
    const data = parse(assetTypeSchema, request.body);
    reply.code(201);
    return ok(await createType(app.db, data));
  });
  app.patch('/api/admin/asset-types/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(assetTypeUpdateSchema, request.body);
    return ok(await updateType(app.db, id, data));
  });
  app.delete('/api/admin/asset-types/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteType(app.db, id));
  });
  app.post('/api/admin/statuses', routeOpts, async (request, reply) => {
    const data = parse(statusSchema, request.body);
    reply.code(201);
    return ok(await createStatus(app.db, data));
  });
  app.patch('/api/admin/statuses/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(statusUpdateSchema, request.body);
    return ok(await updateStatus(app.db, id, data));
  });
  app.delete('/api/admin/statuses/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteStatus(app.db, id));
  });

  for (const table of TREE_TABLES) {
    app.get(`/api/admin/${table}`, routeOpts, async () => {
      return ok(await listNodes(app.db, table));
    });
    app.post(`/api/admin/${table}`, routeOpts, async (request, reply) => {
      if (table === 'locations') {
        const { floorPlanMarkers, ...node } = parse(createLocationSchema, request.body);
        const data = parse(nodeSchema, node);
        const created = await createNode(app.db, table, data);
        const linked = await linkMarkersToLocation(app.db, created.id);
        if (!floorPlanMarkers?.length && linked === 0) {
          reply.code(201);
          return ok(created);
        }
        if (floorPlanMarkers?.length) {
          const markers = await placePlanMarkers(app.db, request.user, floorPlanMarkers, created.id, created.areaId);
          reply.code(201);
          return ok({ ...created, floorPlanMarkers: markers });
        }
        reply.code(201);
        return ok(created);
      }
      const data = parse(nodeSchema, request.body);
      reply.code(201);
      return ok(await createNode(app.db, table, data));
    });
    app.patch(`/api/admin/${table}/:id`, routeOpts, async (request) => {
      const { id } = parse(idParams, request.params);
      const data = parse(nodeUpdateSchema, request.body);
      const updated = await updateNode(app.db, table, id, data);
      if (table === 'locations') await linkMarkersToLocation(app.db, id);
      return ok(updated);
    });
    if (table === 'locations') {
      app.get('/api/admin/locations/:id/floor-plan-markers', routeOpts, async (request) => {
        const { id } = parse(idParams, request.params);
        const map = await getFloorPlansForLocations(app.db, [id]);
        return ok(map.get(Number(id)) || []);
      });
      app.put('/api/admin/locations/:id/floor-plan-markers', routeOpts, async (request) => {
        const { id } = parse(idParams, request.params);
        const { markers } = parse(locationMarkersSchema, request.body);
        return ok(await setLocationMarkers(app.db, request.user, id, markers));
      });
      app.post('/api/admin/locations/:id/floor-plan-markers', routeOpts, async (request, reply) => {
        const { id } = parse(idParams, request.params);
        const data = parse(locationMarkerSchema, request.body);
        reply.code(201);
        return ok(await bindLocationMarker(app.db, request.user, id, data));
      });
    }
    app.delete(`/api/admin/${table}/:id`, routeOpts, async (request) => {
      const { id } = parse(idParams, request.params);
      return ok(await deleteNode(app.db, table, id));
    });
  }

  app.get('/api/admin/area-locations/template', {
    ...routeOpts,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const buffer = await buildAreaLocationTemplate();
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('区域位置导入模板.xlsx')}`);
    return reply.send(buffer);
  });

  app.get('/api/admin/area-locations/export', {
    ...routeOpts,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const { buffer, areaCount, locationCount } = await exportAreaLocations(app.db);
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`区域位置_${stamp()}.xlsx`)}`);
    reply.header('X-Export-Areas', String(areaCount));
    reply.header('X-Export-Locations', String(locationCount));
    return reply.send(buffer);
  });

  app.post('/api/admin/area-locations/import', {
    ...routeOpts,
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  }, async (request) => {
    const file = await request.file();
    if (!file) throw badRequest('请选择要导入的 Excel 文件');
    if (!/\.xlsx$/i.test(file.filename || '')) throw badRequest('请上传 .xlsx 格式的 Excel 文件');
    const buffer = await file.toBuffer();
    return ok(await importAreaLocations(app.db, buffer));
  });

  app.get('/api/admin/prefixes', routeOpts, async () => {
    return ok(await listPrefixes(app.db));
  });
  app.post('/api/admin/prefixes', routeOpts, async (request, reply) => {
    const data = parse(prefixSchema, request.body);
    reply.code(201);
    return ok(await createPrefix(app.db, data));
  });
  app.patch('/api/admin/prefixes/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(prefixUpdateSchema, request.body);
    return ok(await updatePrefix(app.db, id, data));
  });
  app.delete('/api/admin/prefixes/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deletePrefix(app.db, id));
  });

  app.get('/api/admin/fields', routeOpts, async () => {
    return ok(await listFields(app.db));
  });
  app.post('/api/admin/fields', routeOpts, async (request, reply) => {
    const data = parse(fieldSchema, request.body);
    reply.code(201);
    return ok(await createField(app.db, data));
  });
  app.patch('/api/admin/fields/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(fieldUpdateSchema, request.body);
    return ok(await updateField(app.db, id, data));
  });
  app.delete('/api/admin/fields/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteField(app.db, id));
  });

  app.get('/api/admin/types/:id/fields', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getTypeTemplate(app.db, id));
  });
  app.put('/api/admin/types/:id/fields', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(typeTemplateSchema, request.body);
    return ok(await replaceTypeTemplate(app.db, id, data.fields));
  });
}
