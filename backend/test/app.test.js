import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { loadConfig } from '../src/config.js';
import { buildKnex, initDb } from '../src/db/index.js';
import { createStorage } from '../src/services/storage.js';
import { createApp } from '../src/app.js';
import { uploadAttachment } from '../src/services/attachmentService.js';
import { importAssets } from '../src/services/importService.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==',
  'base64',
);

let ctx;

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-test-'));
  const config = loadConfig({
    nodeEnv: 'test',
    isProd: false,
    logLevel: 'silent',
    dbClient: 'sqlite',
    sqliteFile: path.join(dir, 'test.sqlite'),
    storageDriver: 'local',
    localStorageDir: path.join(dir, 'uploads'),
    jwtSecret: 'vitest-secret-at-least-16-chars',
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

async function call(method, url, { token, payload } = {}) {
  const response = await ctx.app.inject({
    method,
    url,
    payload,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const contentType = response.headers['content-type'] || '';
  let body = response.body;
  if (contentType.includes('application/json')) {
    try { body = JSON.parse(response.body); } catch { body = response.body; }
  }
  return { status: response.statusCode, body, headers: response.headers, raw: response.rawPayload };
}

async function login(username, password) {
  const res = await call('POST', '/api/auth/login', { payload: { username, password } });
  if (res.status !== 200) throw new Error(`login failed ${res.status}: ${res.body?.error?.message}`);
  return res.body.data;
}

async function prefixId() {
  const row = await ctx.db('prefixes').where({ is_active: true }).first();
  return Number(row.id);
}

async function createAsset(token, payload = {}) {
  const res = await call('POST', '/api/admin/assets', {
    token,
    payload: {
      mode: 'auto',
      prefixId: await prefixId(),
      name: `测试资产-${Math.random().toString(36).slice(2, 8)}`,
      typeId: 1,
      codeTypeId: 1,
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

describe('权限与匿名访问', () => {
  it('匿名只读、履历需登录、管理员不能写资产', async () => {
    const { token: opToken } = await login('operator', 'Operator@123456');
    const asset = await createAsset(opToken, { name: '权限测试主机' });

    const meta = await call('GET', '/api/public/meta');
    expect(meta.status).toBe(200);
    expect(meta.body.data.statuses.length).toBeGreaterThanOrEqual(5);

    const detail = await call('GET', `/api/public/assets/${asset.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.internalCode).toBe(asset.internalCode);
    expect(detail.body.data.createdAt).toBeUndefined();

    expect((await call('GET', `/api/secure/assets/${asset.id}/history`)).status).toBe(401);

    const admin = await login('admin', 'Admin@123456');
    expect(admin.user.permissions.assetWrite).toBe(false);
    expect((await call('GET', `/api/secure/assets/${asset.id}/history`, { token: admin.token })).status).toBe(200);
    expect((await call('PATCH', `/api/admin/assets/${asset.id}`, {
      token: admin.token, payload: { name: '管理员改名' },
    })).status).toBe(403);
    expect((await call('POST', '/api/admin/assets', {
      token: admin.token, payload: { name: 'x', typeId: 1, codeTypeId: 1, statusId: 1 },
    })).status).toBe(403);

    const badLogin = await call('POST', '/api/auth/login', { payload: { username: 'operator', password: 'wrong-password' } });
    expect(badLogin.status).toBe(401);
  });
});

describe('编号规则', () => {
  it('自动编号、手工编号唯一、删除后编号可重新使用', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const auto = await createAsset(token, { name: '自动编号资产' });
    expect(auto.internalCode).toMatch(/^ZC\d{4}$/);

    const manual = await createAsset(token, { mode: 'manual', internalCode: 'legacy001', name: '手工编号资产' });
    expect(manual.internalCode).toBe('LEGACY001');

    expect((await call('POST', '/api/admin/assets', {
      token,
      payload: { mode: 'manual', internalCode: 'LEGACY001', name: '重复编号', typeId: 1, codeTypeId: 1, statusId: 1 },
    })).status).toBe(409);

    expect((await call('DELETE', `/api/admin/assets/${manual.id}`, { token })).status).toBe(200);
    const reused = await call('POST', '/api/admin/assets', {
      token,
      payload: { mode: 'manual', internalCode: 'LEGACY001', name: '删除后复用', typeId: 1, codeTypeId: 1, statusId: 1 },
    });
    expect(reused.status).toBe(201);
    expect(reused.body.data.internalCode).toBe('LEGACY001');

    expect((await call('GET', `/api/public/assets/${manual.id}`)).status).toBe(404);
  });
});

describe('编号类型', () => {
  it('同一字符串编号可在不同编号类型下复用，同类型内仍唯一', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const created = await call('POST', '/api/admin/code-types', {
      token, payload: { name: '仪器编号-EQ', isActive: false },
    });
    expect(created.status).toBe(201);
    const instrumentType = created.body.data.id;
    expect((await call('PATCH', `/api/admin/code-types/${instrumentType}`, { token, payload: { isActive: true } })).status).toBe(200);

    const computerCode = await createAsset(token, {
      mode: 'manual', internalCode: 'SHARED-001', codeTypeId: 1,
    });
    expect(computerCode.internalCode).toBe('SHARED-001');
    expect(computerCode.codeType.name).toBe('电脑编号');

    const instrumentCode = await createAsset(token, {
      mode: 'manual', internalCode: 'SHARED-001', codeTypeId: instrumentType,
    });
    expect(instrumentCode.internalCode).toBe('SHARED-001');
    expect(instrumentCode.codeType.id).toBe(instrumentType);

    const duplicate = await call('POST', '/api/admin/assets', {
      token,
      payload: { mode: 'manual', internalCode: 'SHARED-001', codeTypeId: instrumentType, name: '重复', typeId: 1, statusId: 1 },
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.message).toContain('仪器编号');

    const filtered = await call('GET', `/api/public/assets?codeTypeIds=${instrumentType}`, {});
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.items.every((a) => a.codeType.id === instrumentType)).toBe(true);
    expect(filtered.body.data.total).toBe(1);

    const used = await call('DELETE', `/api/admin/code-types/${instrumentType}`, { token });
    expect(used.status).toBe(409);
    const stopped = await call('PATCH', `/api/admin/code-types/${instrumentType}`, { token, payload: { isActive: false } });
    expect(stopped.status).toBe(200);
    const blocked = await call('POST', '/api/admin/assets', {
      token,
      payload: { mode: 'auto', prefixId: await prefixId(), codeTypeId: instrumentType, name: '停用类型', typeId: 1, statusId: 1 },
    });
    expect(blocked.status).toBe(400);
  });

  it('放宽后的编号规则：允许括号、点、斜杠和中文，拒绝空格', async () => {
    const { token } = await login('operator', 'Operator@123456');
    for (const code of ['IN-20-06-069(计算)', 'BG-DN-0015（11）', 'A/B.01', '仪器主机IN-16-10-008']) {
      const asset = await createAsset(token, { mode: 'manual', internalCode: code });
      expect(asset.internalCode).toBe(code);
    }
    const spaced = await call('POST', '/api/admin/assets', {
      token,
      payload: { mode: 'manual', internalCode: 'BAD CODE', codeTypeId: 1, name: '空格', typeId: 1, statusId: 1 },
    });
    expect(spaced.status).toBe(400);
  });
});

describe('动态状态', () => {
  it('状态可增删停用，被引用时禁止删除，可多选筛选', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const createdStatus = await call('POST', '/api/admin/statuses', {
      token, payload: { name: '借出', color: '#7C3AED', sortOrder: 25 },
    });
    expect(createdStatus.status).toBe(201);
    const statusId = createdStatus.body.data.id;

    const asset = await createAsset(token, { name: '借出资产', statusId });
    expect(asset.status.name).toBe('借出');

    expect((await call('DELETE', `/api/admin/statuses/${statusId}`, { token })).status).toBe(409);
    expect((await call('PATCH', `/api/admin/statuses/${statusId}`, { token, payload: { isActive: false } })).status).toBe(200);

    const disabledUse = await call('POST', '/api/admin/assets', {
      token,
      payload: { mode: 'auto', prefixId: await prefixId(), name: '停用状态', typeId: 1, statusId },
    });
    expect(disabledUse.status).toBe(400);

    const filtered = await call('GET', `/api/public/assets?statusIds=${statusId},1`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.total).toBe(1);
    expect(filtered.body.data.items[0].status.name).toBe('借出');

    const meta = await call('GET', '/api/public/meta');
    expect(meta.body.data.statuses.find((s) => s.name === '借出').isActive).toBe(false);
  });
});

describe('财务编号与统计', () => {
  it('财务编号可重复、可空，并可按财务编号分组', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const a = await createAsset(token, { name: '财务A', financeCode: 'FIN-001' });
    const b = await createAsset(token, { name: '财务B', financeCode: 'FIN-001' });
    await createAsset(token, { name: '无财务号' });

    const groups = await call('GET', '/api/public/finance-groups');
    expect(groups.status).toBe(200);
    expect(groups.body.data.total).toBe(1);
    expect(groups.body.data.items[0].financeCode).toBe('FIN-001');
    expect(groups.body.data.items[0].count).toBe(2);
    expect(groups.body.data.items[0].assets.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());

    const stats = await call('GET', '/api/public/stats');
    expect(stats.body.data.totalAssets).toBe(3);
    expect(stats.body.data.financeGroupCount).toBe(1);
    expect(stats.body.data.byStatus.reduce((sum, s) => sum + s.count, 0)).toBe(3);
  });
});

describe('资产组', () => {
  it('资产只能入一组、唯一主设备、删除时自动移出', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const host = await createAsset(token, { name: '组内主机', typeId: 1 });
    const monitor = await createAsset(token, { name: '组内显示器', typeId: 2 });
    const groupRes = await call('POST', '/api/admin/groups', {
      token, payload: { name: '测试套装', description: '测试' },
    });
    const groupId = groupRes.body.data.id;

    const withHost = await call('POST', `/api/admin/groups/${groupId}/members`, { token, payload: { assetId: host.id } });
    expect(withHost.status).toBe(200);
    expect(withHost.body.data.primaryAssetId).toBe(host.id);

    await call('POST', `/api/admin/groups/${groupId}/members`, { token, payload: { assetId: monitor.id } });
    const primary = await call('POST', `/api/admin/groups/${groupId}/primary`, { token, payload: { assetId: monitor.id } });
    expect(primary.body.data.primaryAssetId).toBe(monitor.id);

    const other = await call('POST', '/api/admin/groups', { token, payload: { name: '另一组' } });
    const conflict = await call('POST', `/api/admin/groups/${other.body.data.id}/members`, {
      token, payload: { assetId: host.id },
    });
    expect(conflict.status).toBe(409);

    const detail = await call('GET', `/api/public/assets/${monitor.id}`);
    expect(detail.body.data.group.name).toBe('测试套装');
    expect(detail.body.data.group.isPrimary).toBe(true);

    await call('DELETE', `/api/admin/assets/${monitor.id}`, { token });
    const groupAfter = await call('GET', `/api/public/groups/${groupId}`);
    expect(groupAfter.body.data.members.length).toBe(1);
    expect(groupAfter.body.data.primaryAssetId).toBeNull();
  });
});

describe('批量修改', () => {
  it('只修改选中资产，不联动资产组', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const a = await createAsset(token, { name: '批量A' });
    const b = await createAsset(token, { name: '批量B' });
    const c = await createAsset(token, { name: '批量C' });

    const res = await call('POST', '/api/admin/assets/bulk-update', {
      token, payload: { ids: [a.id, b.id], statusId: 2 },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.updated).toBe(2);

    const list = await call('GET', '/api/public/assets?statusIds=2');
    expect(list.body.data.items.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    const untouched = await call('GET', `/api/public/assets/${c.id}`);
    expect(untouched.body.data.status.id).toBe(1);

    const history = await call('GET', `/api/secure/assets/${a.id}/history`, { token });
    expect(history.body.data.items.some((item) => item.action === 'STATUS_CHANGE')).toBe(true);
  });
});

describe('附件', () => {
  it('待绑定照片可随资产创建绑定，公开可读，软删除后不可读', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const me = await call('GET', '/api/auth/me', { token });
    const actor = { id: me.body.data.id, displayName: me.body.data.displayName };
    const pending = await uploadAttachment(
      { db: ctx.db, storage: ctx.storage, config: ctx.config },
      actor,
      { filename: 'photo.png', mimetype: 'image/png', toBuffer: async () => PNG },
      { kind: 'photo' },
    );
    expect(pending.assetId).toBeNull();

    const res = await call('POST', '/api/admin/assets', {
      token,
      payload: {
        mode: 'auto', prefixId: await prefixId(), name: '带照片资产',
        typeId: 1, codeTypeId: 1, statusId: 1, photoAttachmentIds: [pending.id],
      },
    });
    expect(res.status).toBe(201);
    const photoUrl = `/api/public/attachments/${pending.id}/content`;
    const image = await call('GET', photoUrl);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toContain('image/png');
    expect(image.raw.length).toBe(PNG.length);

    await call('DELETE', `/api/admin/assets/${res.body.data.id}`, { token });
    expect((await call('GET', photoUrl)).status).toBe(404);
  });
});

describe('离线同步幂等', () => {
  it('同一离线请求号重复创建返回同一资产，照片上传同样幂等', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const me = await call('GET', '/api/auth/me', { token });
    const actor = { id: me.body.data.id, displayName: me.body.data.displayName };
    const clientRequestId = crypto.randomUUID();
    const payload = {
      mode: 'auto', prefixId: await prefixId(), name: '离线幂等测试资产',
      typeId: 1, codeTypeId: 1, statusId: 1, clientRequestId,
    };
    const first = await call('POST', '/api/admin/assets', { token, payload });
    const second = await call('POST', '/api/admin/assets', { token, payload });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(second.body.data.internalCode).toBe(first.body.data.internalCode);
    const list = await call('GET', `/api/public/assets?keyword=${encodeURIComponent('离线幂等测试资产')}`);
    expect(list.body.data.total).toBe(1);

    const photoRequestId = `${clientRequestId}:photo1`;
    const photo1 = await uploadAttachment(
      { db: ctx.db, storage: ctx.storage, config: ctx.config },
      actor,
      { filename: 'offline.png', mimetype: 'image/png', toBuffer: async () => PNG },
      { kind: 'photo', assetId: first.body.data.id, clientRequestId: photoRequestId },
    );
    const photo2 = await uploadAttachment(
      { db: ctx.db, storage: ctx.storage, config: ctx.config },
      actor,
      { filename: 'offline.png', mimetype: 'image/png', toBuffer: async () => PNG },
      { kind: 'photo', assetId: first.body.data.id, clientRequestId: photoRequestId },
    );
    expect(photo2.id).toBe(photo1.id);
    const detail = await call('GET', `/api/admin/assets/${first.body.data.id}`, { token });
    expect(detail.body.data.photos.length).toBe(1);
  });
});

describe('用户管理', () => {
  it('管理员可创建/停用用户，但不能停用自己或移除最后一个管理员', async () => {
    const admin = await login('admin', 'Admin@123456');
    const created = await call('POST', '/api/admin/users', {
      token: admin.token,
      payload: { username: 'operator2', displayName: '二线操作员', password: 'Operator@654321', role: 'OPERATOR' },
    });
    expect(created.status).toBe(201);

    const adminOnly = await call('GET', '/api/admin/users?role=ADMIN', { token: admin.token });
    expect(adminOnly.status).toBe(200);
    expect(adminOnly.body.data.items.every((user) => user.role === 'ADMIN')).toBe(true);

    const operatorToken = await login('operator', 'Operator@123456');
    expect((await call('POST', '/api/admin/users', {
      token: operatorToken.token,
      payload: { username: 'violation', password: '12345678', role: 'ADMIN' },
    })).status).toBe(403);

    await call('PATCH', `/api/admin/users/${created.body.data.id}`, {
      token: admin.token, payload: { isActive: false },
    });
    expect((await call('POST', '/api/auth/login', { payload: { username: 'operator2', password: 'Operator@654321' } })).status).toBe(403);

    expect((await call('PATCH', `/api/admin/users/${admin.user.id}`, { token: admin.token, payload: { isActive: false } })).status).toBe(403);
    expect((await call('PATCH', `/api/admin/users/${admin.user.id}`, { token: admin.token, payload: { role: 'OPERATOR' } })).status).toBe(403);
  });
});

describe('导入导出', () => {
  it('模板可下载、Excel 导入逐行报告、导出返回 xlsx', async () => {
    const session = await login('operator', 'Operator@123456');
    const { token } = session;
    const template = await call('GET', '/api/admin/assets/import-template', { token });
    expect(template.status).toBe(200);
    expect(template.raw.length).toBeGreaterThan(5000);

    const field = await call('POST', '/api/admin/fields', {
      token, payload: { key: 'cpu_model', label: 'CPU 型号', dataType: 'text' },
    });
    expect(field.status).toBe(201);
    await call('PUT', '/api/admin/types/1/fields', {
      token, payload: { fields: [{ fieldId: field.body.data.id, required: true }] },
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('资产导入');
    sheet.addRow(['内部编号', '资产名称', '资产类型', '资产状态', '部门', '区域', '位置', '型号', '财务编号', '备注', 'CPU 型号']);
    sheet.addRow(['', '导入主机一', '主机', '使用中', '', '', '', 'Model X', 'FIN-IMP', '导入测试', 'Xeon 4310']);
    sheet.addRow(['', '导入坏行', '主机', '不存在的状态', '', '', '', '', '', '', 'Xeon 4310']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const result = await importAssets(
      ctx.db,
      { id: session.user.id, displayName: session.user.displayName },
      buffer,
      { prefixId: await prefixId() },
    );
    expect(result.total).toBe(2);
    expect(result.success).toBe(1);
    expect(result.failed).toBe(1);
    const list = await call('GET', `/api/public/assets?keyword=${encodeURIComponent('导入主机一')}`);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items[0].financeCode).toBe('FIN-IMP');

    const admin = await login('admin', 'Admin@123456');
    const deniedTemplate = await call('GET', '/api/admin/assets/import-template', { token: admin.token });
    expect(deniedTemplate.status).toBe(403);

    const exportRes = await call('GET', '/api/admin/assets/export', { token });
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('spreadsheetml');
    expect(exportRes.raw.length).toBeGreaterThan(5000);

    const adminExport = await call('GET', '/api/admin/assets/export', { token: admin.token });
    expect(adminExport.status).toBe(403);
  });

  it('机构台账格式导出：按资产类型分表，位置重名时加区域前缀', async () => {
    const { token } = await login('operator', 'Operator@123456');
    const typeRes = await call('GET', '/api/admin/asset-types', { token });
    const types = new Map(typeRes.body.data.map((t) => [t.name, t.id]));
    const statusRes = await call('GET', '/api/admin/statuses', { token });
    const statusId = statusRes.body.data[0].id;
    const areas = [];
    for (const name of ['甲区', '乙区']) {
      const r = await call('POST', '/api/admin/areas', { token, payload: { name } });
      areas.push(r.body.data.id);
    }
    const locationIds = {};
    for (const [areaId, name] of [[areas[0], '库房'], [areas[1], '库房'], [areas[1], '独有房间']]) {
      const r = await call('POST', '/api/admin/locations', { token, payload: { name, areaId } });
      expect(r.status).toBe(201);
      locationIds[`${areaId}:${name}`] = r.body.data.id;
    }
    const create = async (payload) => {
      const codeTypeId = (await call('GET', '/api/admin/code-types', { token })).body.data[0].id;
      const r = await call('POST', '/api/admin/assets', { token, payload: { statusId, codeTypeId, ...payload } });
      return r;
    };
    expect((await create({ name: '电脑甲', typeId: types.get('主机'), mode: 'manual', internalCode: 'IT-PC-001', areaId: areas[0], locationId: locationIds[`${areas[0]}:库房`] })).status).toBe(201);
    expect((await create({ name: '电脑乙', typeId: types.get('主机'), mode: 'manual', internalCode: 'IT-PC-002', areaId: areas[1], locationId: locationIds[`${areas[1]}:库房`] })).status).toBe(201);
    expect((await create({ name: '打印机丙', typeId: types.get('打印机'), mode: 'manual', internalCode: 'IT-PR-001', areaId: areas[1], locationId: locationIds[`${areas[1]}:独有房间`] })).status).toBe(201);
    expect((await create({ name: '仪器丁', typeId: types.get('仪器'), mode: 'manual', internalCode: 'IT-IN-001' })).status).toBe(201);

    const res = await call('GET', '/api/admin/assets/export?format=institution-2026', { token });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain(encodeURIComponent('机构台账'));

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.raw);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['电脑类', '打印机', '显示器', '其他资产']);
    const headers = workbook.getWorksheet('电脑类').getRow(1).values.slice(1);
    expect(headers).toEqual(['编号', '资产名称', '资产类型', '资产状态', '部门', '区域', '位置', '门牌号', '型号', '财务编号', '备注']);

    const computerRows = [];
    workbook.getWorksheet('电脑类').eachRow((row, i) => { if (i > 1) computerRows.push(row.values.slice(1)); });
    const locationByCode = new Map(computerRows.map((r) => [r[0], r[6]]));
    expect(locationByCode.get('IT-PC-001')).toBe('甲区-库房');
    expect(locationByCode.get('IT-PC-002')).toBe('乙区-库房');
    const printerRows = [];
    workbook.getWorksheet('打印机').eachRow((row, i) => { if (i > 1) printerRows.push(row.values.slice(1)); });
    expect(printerRows.map((r) => r[6])).toEqual(['独有房间']);
    expect(workbook.getWorksheet('其他资产').rowCount).toBe(2);
    expect(workbook.getWorksheet('显示器').rowCount).toBe(1);

    const bad = await call('GET', '/api/admin/assets/export?format=nope', { token });
    expect(bad.status).toBe(400);
  });
});
