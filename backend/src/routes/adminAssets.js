import {
  ok, assetFilterQuery, bulkUpdateSchema, createAssetSchema, idParams, updateAssetSchema,
} from './schemas.js';
import { badRequest, parse } from '../lib/utils.js';
import {
  bulkUpdateAssets, createAsset, deleteAsset, getAssetDetail, updateAsset,
} from '../services/assetService.js';
import { buildImportTemplate, exportAssets, importAssets } from '../services/importService.js';
import { exportInstitutionReport, getReportDefinition } from '../services/assetExportReports.js';

function stamp() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

export async function adminAssetRoutes(app) {
  const operator = app.requireRole('OPERATOR');

  app.post('/api/admin/assets', { preHandler: operator }, async (request, reply) => {
    const data = parse(createAssetSchema, request.body);
    const asset = await createAsset(app.db, request.user, data);
    reply.code(201);
    return ok(asset);
  });

  app.patch('/api/admin/assets/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(updateAssetSchema, request.body);
    return ok(await updateAsset(app.db, request.user, id, data));
  });

  app.delete('/api/admin/assets/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteAsset(app.db, request.user, id));
  });

  app.post('/api/admin/assets/bulk-update', { preHandler: operator }, async (request) => {
    const data = parse(bulkUpdateSchema, request.body);
    return ok(await bulkUpdateAssets(app.db, request.user, data));
  });

  app.get('/api/admin/assets/import-template', {
    preHandler: operator,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const buffer = await buildImportTemplate(app.db);
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('资产导入模板.xlsx')}`);
    return reply.send(buffer);
  });

  app.post('/api/admin/assets/import', {
    preHandler: operator,
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  }, async (request) => {
    const file = await request.file();
    if (!file) throw badRequest('请选择要导入的 Excel 文件');
    if (!/\.xlsx$/i.test(file.filename || '')) throw badRequest('请上传 .xlsx 格式的 Excel 文件');
    const buffer = await file.toBuffer();
    let prefixId;
    if (request.query.prefixId !== undefined && request.query.prefixId !== '') {
      prefixId = Number(request.query.prefixId);
      if (!Number.isInteger(prefixId) || prefixId <= 0) throw badRequest('编号前缀无效');
    }
    let codeTypeId;
    if (request.query.codeTypeId !== undefined && request.query.codeTypeId !== '') {
      codeTypeId = Number(request.query.codeTypeId);
      if (!Number.isInteger(codeTypeId) || codeTypeId <= 0) throw badRequest('编号类型无效');
    }
    const result = await importAssets(app.db, request.user, buffer, { prefixId, codeTypeId });
    return ok(result);
  });

  app.get('/api/admin/assets/export', { preHandler: operator }, async (request, reply) => {
    const query = parse(assetFilterQuery, request.query);
    const format = request.query?.format;
    let buffer;
    let count;
    let filename;
    if (format) {
      const definition = getReportDefinition(String(format));
      ({ buffer, count } = await exportInstitutionReport(app.db, query));
      filename = `${definition.label}_${stamp()}.xlsx`;
    } else {
      ({ buffer, count } = await exportAssets(app.db, query));
      filename = `资产台账_${stamp()}.xlsx`;
    }
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    reply.header('X-Export-Count', String(count));
    reply.header('Access-Control-Expose-Headers', 'Content-Disposition, X-Export-Count');
    return reply.send(buffer);
  });

  app.get('/api/admin/assets/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await getAssetDetail(app.db, id));
  });
}
