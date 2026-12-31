import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { loadConfig } from '../src/config.js';
import { buildKnex, initDb } from '../src/db/index.js';
import { createStorage } from '../src/services/storage.js';
import { createApp } from '../src/app.js';
import { importAssets } from '../src/services/importService.js';
import { importAreaLocations } from '../src/services/areaLocationExcel.js';
import { TINY_PNG } from '../src/services/floorPlanService.js';

let ctx;

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-feature-test-'));
  const config = loadConfig({
    nodeEnv: 'test',
    isProd: false,
    logLevel: 'silent',
    dbClient: 'sqlite',
    sqliteFile: path.join(dir, 'test.sqlite'),
    storageDriver: 'local',
    localStorageDir: path.join(dir, 'uploads'),
    jwtSecret: 'vitest-feature-secret-123456',
    adminUsername: 'admin',
    adminPassword: 'Admin@123456',
    operatorUsername: 'operator',
    operatorPassword: 'Operator@123456',
    publicRateLimit: 10000,
    loginRateLimit: 1000,
  });
  const db = buildKnex(config);
  await initDb(db, config, { info: () => {}, warn: () => {} });
  const storage = createStorage(config, { info: () => {}, warn: () => {}, error: () => {} });
  await storage.ensureReady();
  const app = await createApp({ config, db, storage, logger: false });
  await app.ready();
  ctx = { dir, config, db, storage, app };
  return ctx;
}

async function call(method, url, { token, payload, headers } = {}) {
  const response = await ctx.app.inject({
    method, url, payload,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(headers || {}) },
  });
  let body = response.body;
  if ((response.headers['content-type'] || '').includes('json')) {
    try { body = JSON.parse(response.body); } catch { /* ignore */ }
  }
  return { status: response.statusCode, body, headers: response.headers, raw: response.rawPayload };
}

async function login(username, password) {
  const res = await call('POST', '/api/auth/login', { payload: { username, password } });
  if (res.status !== 200) throw new Error(`login failed: ${res.body?.error?.message}`);
  return res.body.data;
}

async function firstPrefixId() {
  const row = await ctx.db('prefixes').where({ is_active: true }).first();
  return Number(row.id);
}

async function createAsset(token, payload = {}) {
  const res = await call('POST', '/api/admin/assets', {
    token,
    payload: {
      mode: 'auto',
      prefixId: await firstPrefixId(),
      name: `测试资产-${Math.random().toString(36).slice(2, 8)}`,
      typeId: 1,
      statusId: 1,
      ...payload,
    },
  });
  if (res.status !== 201) throw new Error(`create asset failed ${res.status}: ${res.body?.error?.message}`);
  return res.body.data;
}

beforeEach(async () => {
  await setup();
});

afterEach(async () => {
  try { await ctx.app.close(); } catch { /* ignore */ }
  try { await ctx.db.destroy(); } catch { /* ignore */ }
  try { fs.rmSync(ctx.dir, { recursive: true, force: true }); } catch { /* ignore */ }
});

describe('可扩展编号前缀', () => {
  it('支持 BG-DN- 前缀、只填后缀、自动流水衔接', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const prefix = await call('POST', '/api/admin/prefixes', {
      token,
      payload: { prefix: 'bg-dn-', name: '办公电脑', padWidth: 4, nextSeq: 44, isActive: true },
    });
    expect(prefix.status).toBe(201);
    expect(prefix.body.data.prefix).toBe('BG-DN-');
    const prefixId = prefix.body.data.id;

    const bySuffix = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'suffix', prefixId, internalCodeSuffix: '44',
        name: '后缀编号资产', typeId: 1, statusId: 1,
      },
    });
    expect(bySuffix.status).toBe(201);
    expect(bySuffix.body.data.internalCode).toBe('BG-DN-0044');

    const autoNext = await createAsset(token, { name: '自动编号衔接', prefixId });
    expect(autoNext.internalCode).toBe('BG-DN-0045');

    // 内部编号允许重复：与自动生成的后缀编号相同也能保存
    const duplicate = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'manual', internalCode: 'bg-dn-0044',
        name: '重复编号', typeId: 1, statusId: 1,
      },
    });
    expect(duplicate.status).toBe(201);
    expect(duplicate.body.data.internalCode).toBe('BG-DN-0044');

    const deletePrefix = await call('DELETE', `/api/admin/prefixes/${prefixId}`, { token });
    expect(deletePrefix.status).toBe(409);
  });
});

describe('可扩展资产类型', () => {
  it('可新增、停用、删除；停用后不能新建但可编辑已有资产', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const created = await call('POST', '/api/admin/asset-types', {
      token, payload: { name: '网络设备', sortOrder: 60 },
    });
    expect(created.status).toBe(201);
    expect(created.body.data.isActive).toBe(true);
    expect(created.body.data.code).toMatch(/^TYPE\d+$/);
    const typeId = created.body.data.id;

    const asset = await createAsset(token, { name: '核心交换机', typeId });
    expect(asset.type.name).toBe('网络设备');

    await call('PATCH', `/api/admin/asset-types/${typeId}`, { token, payload: { isActive: false } });
    const disabledCreate = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await firstPrefixId(),
        name: '停用类型新资产', typeId, statusId: 1,
      },
    });
    expect(disabledCreate.status).toBe(400);

    const editExisting = await call('PATCH', `/api/admin/assets/${asset.id}`, {
      token, payload: { typeId, name: '核心交换机-改名' },
    });
    expect(editExisting.status).toBe(200);
    expect(editExisting.body.data.type.name).toBe('网络设备');

    expect((await call('DELETE', `/api/admin/asset-types/${typeId}`, { token })).status).toBe(409);

    const unused = await call('POST', '/api/admin/asset-types', { token, payload: { name: '临时类型' } });
    expect((await call('DELETE', `/api/admin/asset-types/${unused.body.data.id}`, { token })).status).toBe(200);

    const meta = await call('GET', '/api/public/meta');
    expect(meta.body.data.assetTypes.find((type) => type.id === typeId).isActive).toBe(false);
  });
});

describe('位置归属区域', () => {
  it('位置必须属于区域，资产区域/位置必须一致，删除受引用保护', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const areaA = await call('POST', '/api/admin/areas', { token, payload: { name: '生物分析中心' } });
    const areaB = await call('POST', '/api/admin/areas', { token, payload: { name: '北区厂房' } });
    const areaAId = areaA.body.data.id;
    const areaBId = areaB.body.data.id;

    expect((await call('POST', '/api/admin/locations', {
      token, payload: { name: '2002室' },
    })).status).toBe(400);

    const locA = await call('POST', '/api/admin/locations', {
      token, payload: { name: '2002室', areaId: areaAId },
    });
    expect(locA.status).toBe(201);
    expect(locA.body.data.areaId).toBe(areaAId);

    expect((await call('POST', '/api/admin/locations', {
      token, payload: { name: '2002室', areaId: areaAId },
    })).status).toBe(409);

    const sameNameOtherArea = await call('POST', '/api/admin/locations', {
      token, payload: { name: '2002室', areaId: areaBId },
    });
    expect(sameNameOtherArea.status).toBe(201);

    const valid = await createAsset(token, {
      name: '生物分析中心主机', areaId: areaAId, locationId: locA.body.data.id,
    });
    expect(valid.area.name).toBe('生物分析中心');
    expect(valid.location.name).toBe('2002室');

    const mismatch = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await firstPrefixId(), name: '错位资产',
        typeId: 1, statusId: 1, areaId: areaBId, locationId: locA.body.data.id,
      },
    });
    expect(mismatch.status).toBe(400);

    const locationWithoutArea = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await firstPrefixId(), name: '无区域位置',
        typeId: 1, statusId: 1, locationId: locA.body.data.id,
      },
    });
    expect(locationWithoutArea.status).toBe(400);

    expect((await call('DELETE', `/api/admin/locations/${locA.body.data.id}`, { token })).status).toBe(409);
    expect((await call('DELETE', `/api/admin/areas/${areaAId}`, { token })).status).toBe(409);

    expect((await call('PATCH', `/api/admin/locations/${locA.body.data.id}`, {
      token, payload: { areaId: areaBId },
    })).status).toBe(409);

    const groupMismatch = await call('POST', '/api/admin/groups', {
      token, payload: { name: '错位资产组', areaId: areaBId, locationId: locA.body.data.id },
    });
    expect(groupMismatch.status).toBe(400);
    const group = await call('POST', '/api/admin/groups', {
      token, payload: { name: '区域资产组', areaId: areaAId, locationId: locA.body.data.id },
    });
    expect(group.status).toBe(201);
    const groupAreaOnly = await call('PATCH', `/api/admin/groups/${group.body.data.id}`, {
      token, payload: { areaId: areaBId },
    });
    expect(groupAreaOnly.status).toBe(200);
    expect(groupAreaOnly.body.data.location).toBeNull();

    const areaOnlyUpdate = await call('PATCH', `/api/admin/assets/${valid.id}`, {
      token, payload: { areaId: areaBId },
    });
    expect(areaOnlyUpdate.status).toBe(200);
    expect(areaOnlyUpdate.body.data.location).toBeNull();

    const bulkAsset = await createAsset(token, {
      name: '批量区域资产', areaId: areaAId, locationId: locA.body.data.id,
    });
    const bulk = await call('POST', '/api/admin/assets/bulk-update', {
      token, payload: { ids: [bulkAsset.id], areaId: areaBId },
    });
    expect(bulk.status).toBe(200);
    const afterBulk = await call('GET', `/api/public/assets/${bulkAsset.id}`);
    expect(afterBulk.body.data.area.id).toBe(areaBId);
    expect(afterBulk.body.data.location).toBeNull();
  });
});

describe('Excel 编号后缀导入', () => {
  it('只填数字后缀时按导入页前缀生成完整编号', async () => {
    const session = await login('operator', 'Operator@123456');
    const { token } = session;
    const prefix = await call('POST', '/api/admin/prefixes', {
      token, payload: { prefix: 'BG-DN-', name: '办公电脑', padWidth: 4, nextSeq: 1 },
    });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('资产导入');
    sheet.addRow(['内部编号', '内部编号后缀', '资产名称', '资产类型', '资产状态']);
    sheet.addRow(['', '0044', '后缀导入主机', '主机', '使用中']);
    sheet.addRow(['', '0045', '后缀导入主机二', '主机', '使用中']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const result = await importAssets(
      ctx.db,
      { id: session.user.id, displayName: session.user.displayName },
      buffer,
      { prefixId: prefix.body.data.id },
    );
    if (result.success !== 2) console.log('IMPORT RESULT', JSON.stringify(result.errors.slice(0, 4)));
    expect(result.success).toBe(2);
    expect(result.failed).toBe(0);
    const list = await call('GET', `/api/public/assets?keyword=${encodeURIComponent('后缀导入主机')}`);
    expect(list.body.data.items.map((item) => item.internalCode).sort()).toEqual(['BG-DN-0044', 'BG-DN-0045']);
  });
});

describe('位置门牌号', () => {
  it('门牌号可选，在位置、资产详情和列表中返回，并可清空', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const area = await call('POST', '/api/admin/areas', {
      token, payload: { name: '门牌号测试区域' },
    });
    const location = await call('POST', '/api/admin/locations', {
      token,
      payload: { name: '2002室', areaId: area.body.data.id, doorNo: 'A-03' },
    });
    if (location.status !== 201) console.log('DBG500', JSON.stringify(location.body));
    expect(location.status).toBe(201);
    expect(location.body.data.doorNo).toBe('A-03');

    const asset = await createAsset(token, {
      name: '门牌号资产',
      areaId: area.body.data.id,
      locationId: location.body.data.id,
    });
    const detail = await call('GET', `/api/public/assets/${asset.id}`);
    expect(detail.body.data.location).toEqual({
      id: location.body.data.id, name: '2002室', doorNo: 'A-03',
    });

    const list = await call('GET', `/api/public/assets?keyword=${encodeURIComponent('门牌号资产')}`);
    expect(list.body.data.items[0].location.doorNo).toBe('A-03');

    const cleared = await call('PATCH', `/api/admin/locations/${location.body.data.id}`, {
      token, payload: { doorNo: null },
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.doorNo).toBeNull();
    const meta = await call('GET', '/api/public/meta');
    expect(meta.body.data.locations.find((row) => row.id === location.body.data.id).doorNo).toBeNull();
  });
});

describe('区域位置 Excel 批量维护', () => {
  function buildWorkbook(areaRows, locationRows) {
    const workbook = new ExcelJS.Workbook();
    const areaSheet = workbook.addWorksheet('区域');
    areaSheet.addRow(['区域ID', '区域名称', '上级区域', '排序', '操作']);
    areaRows.forEach((row) => areaSheet.addRow(row));
    if (locationRows) {
      const locationSheet = workbook.addWorksheet('位置');
      locationSheet.addRow(['位置ID', '区域名称', '位置名称', '门牌号', '排序', '操作']);
      locationRows.forEach((row) => locationSheet.addRow(row));
    }
    return workbook;
  }

  it('可新增区域与位置、更新门牌号、删除未被引用的记录', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const template = await call('GET', '/api/admin/area-locations/template', { token });
    expect(template.status).toBe(200);
    expect(template.headers['content-type']).toContain('spreadsheetml');

    const workbook = buildWorkbook([
      ['', '园区A', '', 10, ''],
      ['', '1号楼', '园区A', 10, ''],
      ['', '仓库', '园区A', 20, ''],
    ], [
      ['', '园区A / 1号楼', '101室', 'A-01', 10, ''],
      ['', '园区A / 1号楼', '102室', '', 20, '新增'],
      ['', '园区A', '设备间', 'B-02', 30, ''],
    ]);
    const result = await importAreaLocations(ctx.db, Buffer.from(await workbook.xlsx.writeBuffer()));
    expect(result.areas).toMatchObject({ created: 3, updated: 0, deleted: 0, failed: 0 });
    expect(result.locations).toMatchObject({ created: 3, updated: 0, deleted: 0, failed: 0 });

    const meta = await call('GET', '/api/public/meta');
    const loc101 = meta.body.data.locations.find((row) => row.name === '101室');
    expect(loc101.doorNo).toBe('A-01');
    expect(meta.body.data.areas.find((row) => row.name === '1号楼').parentId).toBe(
      meta.body.data.areas.find((row) => row.name === '园区A').id,
    );

    const exported = await call('GET', '/api/admin/area-locations/export', { token });
    expect(exported.status).toBe(200);
    const exportedWorkbook = new ExcelJS.Workbook();
    await exportedWorkbook.xlsx.load(exported.raw);
    expect(exportedWorkbook.getWorksheet('区域').rowCount).toBe(4);
    expect(exportedWorkbook.getWorksheet('位置').rowCount).toBe(4);
    const locationRows = [];
    exportedWorkbook.getWorksheet('位置').eachRow((row) => {
      locationRows.push(row.values.slice(1));
    });
    expect(locationRows.find((row) => row[2] === '101室')?.[3]).toBe('A-01');
    const roundTrip = await importAreaLocations(ctx.db, exported.raw);
    expect(roundTrip.errors).toEqual([]);
    expect(roundTrip.locations.failed).toBe(0);

    const second = buildWorkbook([
      ['', '仓库', '园区A', 20, '删除'],
    ], [
      [String(loc101.id), '园区A / 1号楼', '101室', 'A-02', 10, '更新'],
      ['', '园区A', '设备间', '', 30, '删除'],
    ]);
    const updated = await importAreaLocations(ctx.db, Buffer.from(await second.xlsx.writeBuffer()));
    expect(updated.areas.deleted).toBe(1);
    expect(updated.locations.updated).toBe(1);
    expect(updated.locations.deleted).toBe(1);

    const after = await call('GET', '/api/public/meta');
    expect(after.body.data.areas.some((row) => row.name === '仓库')).toBe(false);
    expect(after.body.data.locations.some((row) => row.name === '设备间')).toBe(false);
    expect(after.body.data.locations.find((row) => row.id === loc101.id).doorNo).toBe('A-02');
  });

  it('删除仍被位置或资产引用的区域会失败且不影响其他行', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const area = await call('POST', '/api/admin/areas', { token, payload: { name: '受保护区域' } });
    const location = await call('POST', '/api/admin/locations', {
      token, payload: { name: '机房', areaId: area.body.data.id },
    });
    await createAsset(token, {
      name: '引用资产',
      areaId: area.body.data.id,
      locationId: location.body.data.id,
    });
    const workbook = buildWorkbook([
      [String(area.body.data.id), '受保护区域', '', 10, '删除'],
      ['', '可用区域', '', 20, ''],
    ], []);
    const result = await importAreaLocations(ctx.db, Buffer.from(await workbook.xlsx.writeBuffer()));
    expect(result.areas.failed).toBe(1);
    expect(result.areas.created).toBe(1);
    expect(result.errors[0].message).toContain('位置');
    const meta = await call('GET', '/api/public/meta');
    expect(meta.body.data.areas.some((row) => row.name === '受保护区域')).toBe(true);
    expect(meta.body.data.areas.some((row) => row.name === '可用区域')).toBe(true);
  });
});

describe('平面图与位置标注', () => {
  async function uploadPlan(token, { areaId, title = '一层平面图', file, published }) {
    const boundary = '----floorplan-test';
    const parts = [
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\n${title}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="areaId"\r\n\r\n${areaId}\r\n`),
      ...(published === undefined ? [] : [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="isPublished"\r\n\r\n${published}\r\n`)]),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="plan.png"\r\nContent-Type: image/png\r\n\r\n`),
      file,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ];
    return call('POST', '/api/admin/floorplans', {
      token,
      payload: Buffer.concat(parts),
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
  }

  it('管理员不能上传平面图，操作员可以；发布前匿名不可见，发布后可按位置跳转', async () => {
    const op = await login('operator', 'Operator@123456');
    const admin = await login('admin', 'Admin@123456');
    const area = await call('POST', '/api/admin/areas', { token: op.token, payload: { name: '平面图区A' } });
    const areaId = area.body.data.id;
    const location = await call('POST', '/api/admin/locations', {
      token: op.token, payload: { name: '平面图-库房', areaId },
    });
    expect(location.status).toBe(201);
    const locationId = location.body.data.id;

    expect((await uploadPlan(admin.token, { areaId, file: TINY_PNG })).status).toBe(403);
    const plan = await uploadPlan(op.token, { areaId, file: TINY_PNG });
    expect(plan.status).toBe(201);
    expect(plan.body.data.markers).toEqual([]);
    expect(plan.body.data.isPublished).toBe(false);
    const planId = plan.body.data.id;
    // 表单里的 isPublished 是字符串，需正确解析为布尔
    const publishedPlan = await uploadPlan(op.token, { areaId, title: '一层平面图（直接发布）', file: TINY_PNG, published: 'true' });
    expect(publishedPlan.status).toBe(201);
    expect(publishedPlan.body.data.isPublished).toBe(true);
    await call('DELETE', `/api/admin/floorplans/${publishedPlan.body.data.id}`, { token: op.token });

    expect((await call('GET', '/api/public/floorplans', {})).body.data).toEqual([]);
    expect((await call('GET', `/api/public/floorplans/${planId}`, {})).status).toBe(404);

    const marker = await call('POST', `/api/admin/floorplans/${planId}/markers`, {
      token: op.token, payload: { locationId, x: 0.25, y: 0.5 },
    });
    expect(marker.status).toBe(201);
    expect(marker.body.data.locationId).toBe(locationId);
    expect(marker.body.data.label).toBe('平面图-库房');

    const outside = await call('POST', `/api/admin/floorplans/${planId}/markers`, {
      token: op.token, payload: { label: '越界', x: 1.5, y: 0.5 },
    });
    expect(outside.status).toBe(400);
    const dupLabel = await call('POST', `/api/admin/floorplans/${planId}/markers`, {
      token: op.token, payload: { label: '平面图-库房', x: 0.3, y: 0.3 },
    });
    expect(dupLabel.status).toBe(409);

    await call('PATCH', `/api/admin/floorplans/${planId}`, { token: op.token, payload: { isPublished: true } });
    const published = await call('GET', `/api/public/floorplans/${planId}`, {});
    expect(published.status).toBe(200);
    expect(published.body.data.markers).toHaveLength(1);
    const image = await call('GET', `/api/public/floorplans/${planId}/image`, {});
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toContain('image/png');
    // 底图要能直接在 <img> 中显示，不能被当成附件下载。
    expect(image.headers['content-disposition']).toContain('inline');

    // 管理端底图由 <img> 直接加载，无法带 Authorization 头，需支持 ?token= 鉴权。
    const adminImage = await call('GET', `/api/admin/floorplans/${planId}/image?token=${encodeURIComponent(op.token)}`, {});
    expect(adminImage.status).toBe(200);
    expect(adminImage.headers['content-type']).toContain('image/png');
    const badToken = await call('GET', `/api/admin/floorplans/${planId}/image?token=not-a-token`, {});
    expect(badToken.status).toBe(401);
    const noToken = await call('GET', `/api/admin/floorplans/${planId}/image`, {});
    expect(noToken.status).toBe(401);
    // 查询参数令牌只对图片/附件读取接口生效，普通接口仍必须用 Bearer 头
    const planViaQuery = await call('GET', `/api/admin/floorplans?token=${encodeURIComponent(op.token)}`, {});
    expect(planViaQuery.status).toBe(401);
    const historyViaQuery = await call('GET', `/api/secure/assets/1/history?token=${encodeURIComponent(op.token)}`, {});
    expect(historyViaQuery.status).toBe(401);

    const resolved = await call('GET', `/api/public/locations/${locationId}/floorplans`, {});
    expect(resolved.body.data).toHaveLength(1);
    expect(resolved.body.data[0]).toMatchObject({ floorPlanId: planId, markerId: marker.body.data.id });
  });

  it('新建位置时可同时放置标注；删除平面图会连带删除标注', async () => {
    const op = await login('operator', 'Operator@123456');
    const area = await call('POST', '/api/admin/areas', { token: op.token, payload: { name: '平面图区B' } });
    const areaId = area.body.data.id;
    const plan = await uploadPlan(op.token, { areaId, title: '二层', file: TINY_PNG });
    expect(plan.status).toBe(201);
    const planId = plan.body.data.id;

    const created = await call('POST', '/api/admin/locations', {
      token: op.token,
      payload: {
        name: '二层-样本室', areaId,
        floorPlanMarkers: [{ id: planId, label: '样本室', x: 0.4, y: 0.6 }],
      },
    });
    if (created.status !== 201) console.log('DBG500', JSON.stringify(created.body));
    expect(created.status).toBe(201);
    expect(created.body.data.floorPlanMarkers).toHaveLength(1);

    const detail = await call('GET', `/api/admin/floorplans/${planId}`, { token: op.token });
    expect(detail.body.data.markers[0]).toMatchObject({ label: '样本室', locationId: created.body.data.id });
    // 面向上架：该位置下可以关联资产
    const asset = await createAsset(op.token, { name: '平面图资产', areaId, locationId: created.body.data.id });
    const refreshed = await call('GET', `/api/admin/floorplans/${planId}`, { token: op.token });
    expect(refreshed.body.data.markers[0].assetCount).toBe(1);
    expect(asset.location.id).toBe(created.body.data.id);

    await call('DELETE', `/api/admin/floorplans/${planId}`, { token: op.token });
    expect(Number((await ctx.db('floor_plan_markers').count({ c: '*' }).first()).c)).toBe(0);
    expect(Number((await ctx.db('attachments').where({ kind: 'floorplan' }).count({ c: '*' }).first()).c)).toBe(0);
  });

  it('标注可直接关联到具体资产（一台资产一个点）', async () => {
    const op = await login('operator', 'Operator@123456');
    const area = await call('POST', '/api/admin/areas', { token: op.token, payload: { name: '资产标注区' } });
    const areaId = area.body.data.id;
    const room = await call('POST', '/api/admin/locations', { token: op.token, payload: { name: '资产标注室', areaId } });
    const plan = await uploadPlan(op.token, { areaId, title: '资产标注图', file: TINY_PNG });
    const planId = plan.body.data.id;
    const asset = await createAsset(op.token, { name: '被标注的资产', areaId, locationId: room.body.data.id });

    // 可标注资产列表：该区域在用资产、排除已标注的
    const placeable = await call('GET', `/api/admin/floorplans/${planId}/assets`, { token: op.token });
    expect(placeable.status).toBe(200);
    expect(placeable.body.data.map((a) => a.id)).toContain(asset.id);

    // 直接标注资产
    const marker = await call('POST', `/api/admin/floorplans/${planId}/markers`, {
      token: op.token, payload: { assetId: asset.id, x: 0.25, y: 0.35 },
    });
    expect(marker.status).toBe(201);
    expect(marker.body.data).toMatchObject({
      kind: 'asset',
      assetId: asset.id,
      label: '被标注的资产',
    });
    expect(marker.body.data.asset).toMatchObject({ internalCode: asset.internalCode, name: '被标注的资产' });

    // 已标注的资产不再出现在可选列表
    const afterPlace = await call('GET', `/api/admin/floorplans/${planId}/assets`, { token: op.token });
    expect(afterPlace.body.data.map((a) => a.id)).not.toContain(asset.id);

    // 同一资产重复标注：更新原坐标而不是新增第二个点
    const again = await call('POST', `/api/admin/floorplans/${planId}/markers`, {
      token: op.token, payload: { assetId: asset.id, x: 0.6, y: 0.7 },
    });
    expect(again.status).toBe(201);
    expect(again.body.data.id).toBe(marker.body.data.id);
    expect(again.body.data.x).toBe(0.6);
    expect(Number((await ctx.db('floor_plan_markers').where({ floor_plan_id: planId }).count({ c: '*' }).first()).c)).toBe(1);

    // 资产详情里带上“这台资产在平面图上的点”
    const detail = await call('GET', `/api/public/assets/${asset.id}`, {});
    const own = detail.body.data.floorPlanMarkers.filter((m) => m.kind === 'asset');
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ floorPlanId: planId, markerId: marker.body.data.id });

    // 其他区域的资产不能标到这张图上
    const otherArea = await call('POST', '/api/admin/areas', { token: op.token, payload: { name: '别的区域' } });
    const otherAsset = await createAsset(op.token, { name: '别的区域的资产', areaId: otherArea.body.data.id });
    const wrong = await call('POST', `/api/admin/floorplans/${planId}/markers`, {
      token: op.token, payload: { assetId: otherAsset.id, x: 0.1, y: 0.1 },
    });
    expect(wrong.status).toBe(400);

    // 发布后匿名端也能看到资产标注
    await call('PATCH', `/api/admin/floorplans/${planId}`, { token: op.token, payload: { isPublished: true } });
    const pub = await call('GET', `/api/public/floorplans/${planId}`, {});
    const pubAsset = pub.body.data.markers.find((m) => m.kind === 'asset');
    expect(pubAsset).toMatchObject({ assetId: asset.id, label: '被标注的资产' });
    expect(pubAsset.asset.internalCode).toBe(asset.internalCode);
    expect(pubAsset.asset).not.toHaveProperty('deletedAt');
  });
});


describe('扩展字段关联资产（仪器电脑 ↔ C类仪器）', () => {
  async function prepare(token) {
    // C类仪器 类型 + 两台仪器；仪器电脑 类型 + 模板里的“仪器编号”字段
    const instrumentType = (await call('POST', '/api/admin/asset-types', { token, payload: { name: 'C类仪器' } })).body.data.id;
    const computerType = (await call('POST', '/api/admin/asset-types', { token, payload: { name: '仪器电脑' } })).body.data.id;
    const in1 = await createAsset(token, { name: '液相色谱仪', typeId: instrumentType, mode: 'manual', internalCode: 'IN-21-15-266' });
    const in2 = await createAsset(token, { name: '质谱仪', typeId: instrumentType, mode: 'manual', internalCode: 'IN-21-15-267' });
    const field = await call('POST', '/api/admin/fields', {
      token,
      payload: {
        key: 'instrument_code', label: '仪器编号', dataType: 'text',
        refAssetTypeId: instrumentType, refFieldKey: 'internal_code',
      },
    });
    expect(field.status).toBe(201);
    const fieldId = field.body.data.id;
    expect(field.body.data.refAssetTypeId).toBe(instrumentType);
    expect(field.body.data.refFieldKey).toBe('internal_code');
    const tpl = await call('PUT', `/api/admin/types/${computerType}/fields`, {
      token, payload: { fields: [{ fieldId, required: true }] },
    });
    expect(tpl.status).toBe(200);
    return { instrumentType, computerType, in1, in2, fieldId };
  }

  it('录入时从下拉选仪器，存 ID 展示编号；仪器改编号后自动跟随', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const { computerType, in1, fieldId } = await prepare(token);

    // 下拉候选只包含目标类型下的在用资产
    const options = await call('GET', `/api/admin/fields/${fieldId}/ref-options`, { token });
    expect(options.status).toBe(200);
    expect(options.body.data.items.map((i) => i.code).sort()).toEqual(['IN-21-15-266', 'IN-21-15-267']);

    const created = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await firstPrefixId(), name: '带仪器的电脑',
        typeId: computerType, statusId: 1,
        customFields: [{ fieldId, value: String(in1.id) }],
      },
    });
    expect(created.status).toBe(201);
    const field = created.body.data.customFields.find((f) => f.fieldId === fieldId);
    expect(field.value).toBe('IN-21-15-266');
    expect(field.refIds).toBe(String(in1.id));

    // 仪器改编号：电脑上的“仪器编号”自动变成新编号，无需再维护
    await call('PATCH', `/api/admin/assets/${in1.id}`, { token, payload: { internalCode: 'IN-21-15-999' } });
    const detail = await call('GET', `/api/public/assets/${created.body.data.id}`);
    expect(detail.body.data.customFields.find((f) => f.fieldId === fieldId).value).toBe('IN-21-15-999');
  });

  it('拒绝非目标类型的资产；删除被引用仪器后自动清空关联', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const { computerType, in1, fieldId } = await prepare(token);

    const other = await createAsset(token, { name: '主机甲' }); // 资产类型“主机”
    const wrong = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await firstPrefixId(), name: '错选类型',
        typeId: computerType, statusId: 1,
        customFields: [{ fieldId, value: String(other.id) }],
      },
    });
    expect(wrong.status).toBe(400);

    const created = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await firstPrefixId(), name: '待清理的电脑',
        typeId: computerType, statusId: 1,
        customFields: [{ fieldId, value: String(in1.id) }],
      },
    });
    expect(created.status).toBe(201);
    await call('DELETE', `/api/admin/assets/${in1.id}`, { token });
    const detail = await call('GET', `/api/public/assets/${created.body.data.id}`);
    expect(detail.body.data.customFields.find((f) => f.fieldId === fieldId).value).toBeNull();
  });

  it('Excel 导入可直接填仪器编号，自动换算成关联资产', async () => {
    const session = await login('operator', 'Operator@123456');
    const { token } = session;
    const { computerType } = await prepare(token);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('资产导入');
    sheet.addRow(['资产名称', '资产类型', '资产状态', '仪器编号']);
    sheet.addRow(['导入的仪器电脑', '仪器电脑', '使用中', 'IN-21-15-267']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const result = await importAssets(
      ctx.db,
      { id: session.user.id, displayName: session.user.displayName },
      buffer,
      { prefixId: await firstPrefixId() },
    );
    expect(result.errors).toEqual([]);
    expect(result.success).toBe(1);
    const list = await call('GET', `/api/public/assets?keyword=${encodeURIComponent('导入的仪器电脑')}`);
    const asset = list.body.data.items[0];
    expect(asset.type.id).toBe(computerType);
    expect(asset.customFields[0].value).toBe('IN-21-15-267');
  });
});

describe('编号重复时的关联导入', () => {
  async function prepareDuplicate(token) {
    const instrumentType = (await call('POST', '/api/admin/asset-types', { token, payload: { name: '重复号仪器' } })).body.data.id;
    const computerType = (await call('POST', '/api/admin/asset-types', { token, payload: { name: '重复号电脑' } })).body.data.id;
    // 两台仪器用了同一个历史编号（旧账中的同号情况）
    const a = await createAsset(token, { name: '一号光谱仪', typeId: instrumentType, mode: 'manual', internalCode: 'DUP-001' });
    const b = await createAsset(token, { name: '二号光谱仪', typeId: instrumentType, mode: 'manual', internalCode: 'DUP-001' });
    const field = await call('POST', '/api/admin/fields', {
      token,
      payload: { key: 'dup_instrument', label: '重复号关联仪器', dataType: 'text', refAssetTypeId: instrumentType, refFieldKey: 'internal_code' },
    });
    await call('PUT', `/api/admin/types/${computerType}/fields`, {
      token, payload: { fields: [{ fieldId: field.body.data.id }] },
    });
    return { instrumentType, computerType, first: a, second: b };
  }

  function workbookWith(code) {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('资产导入');
    sheet.addRow(['资产名称', '资产类型', '资产状态', '重复号关联仪器']);
    sheet.addRow(['关联电脑', '重复号电脑', '使用中', code]);
    return wb;
  }

  it('同号多台时提示可选序号；用“编号#2”可精确指定', async () => {
    const session = await login('operator', 'Operator@123456');
    const { token } = session;
    const { second } = await prepareDuplicate(token);
    const prefixId = await firstPrefixId();
    const actor = { id: session.user.id, displayName: session.user.displayName };

    // 只写编号：无法判断是哪一台，报错并列出候选
    const ambiguous = await importAssets(ctx.db, actor, Buffer.from(await workbookWith('DUP-001').xlsx.writeBuffer()), { prefixId });
    expect(ambiguous.success).toBe(0);
    expect(ambiguous.errors[0].message).toContain('对应 2 台资产');
    expect(ambiguous.errors[0].message).toContain('#1 一号光谱仪');
    expect(ambiguous.errors[0].message).toContain('#2 二号光谱仪');

    // 写“编号#2”精确指定第二台
    const picked = await importAssets(ctx.db, actor, Buffer.from(await workbookWith('DUP-001#2').xlsx.writeBuffer()), { prefixId });
    expect(picked.errors).toEqual([]);
    expect(picked.success).toBe(1);
    const list = await call('GET', `/api/public/assets?keyword=${encodeURIComponent('关联电脑')}`);
    const listed = list.body.data.items[0];
    expect(listed.customFields[0].value).toBe('DUP-001');
    // 内部唯一标识是资产 ID，编号重复也不会指错；详情接口额外返回原始 ID 供表单回显。
    const detail = await call('GET', `/api/public/assets/${listed.id}`);
    expect(detail.body.data.customFields[0].refIds).toBe(String(second.id));
    expect(detail.body.data.customFields[0].value).toBe('DUP-001');
  });

  it('序号越界时给出范围内提示', async () => {
    const session = await login('operator', 'Operator@123456');
    const { token } = session;
    await prepareDuplicate(token);
    const result = await importAssets(
      ctx.db,
      { id: session.user.id, displayName: session.user.displayName },
      Buffer.from(await workbookWith('DUP-001#9').xlsx.writeBuffer()),
      { prefixId: await firstPrefixId() },
    );
    expect(result.success).toBe(0);
    expect(result.errors[0].message).toContain('#1~#2');
  });
});
