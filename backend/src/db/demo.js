/* 演示数据脚本：node src/db/demo.js
 * 默认拒绝在已有资产的库上运行；如需覆盖请设置 DEMO_FORCE=true。
 * 本脚本直接写库，仅用于演示/验收环境。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { loadConfig } from '../config.js';
import { buildKnex, initDb, waitForDb } from './index.js';
import { createStorage } from '../services/storage.js';

const config = loadConfig();
const db = buildKnex(config);

function pad(n, width) {
  return String(n).padStart(width, '0');
}
function daysAgo(days, hour = 9) {
  const d = new Date(Date.now() - days * 86400000);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/* ---------- 极简 PNG 生成（无第三方依赖） ---------- */
let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(width, height, pixels) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    pixels.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 7 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function hexToRgb(hex) {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function insideRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function makePhoto(palette, seed) {
  const W = 720;
  const H = 480;
  const pixels = Buffer.alloc(W * H * 4);
  const top = hexToRgb(palette[0]);
  const bottom = hexToRgb(palette[1]);
  const body = hexToRgb(palette[2]);
  const screen = hexToRgb(palette[3]);
  const accent = hexToRgb(palette[4] || palette[3]);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const t = y / H;
      let rgb = mix(top, bottom, t);
      const diag = Math.sin((x + y + seed * 80) / 90) * 0.5 + 0.5;
      rgb = mix(rgb, accent, diag * 0.035);
      const dx = (x - W * 0.5) / (W * 0.5);
      const dy = (y - H * 0.45) / (H * 0.55);
      const vignette = Math.max(0, 1 - (dx * dx + dy * dy) * 0.55);
      rgb = mix([0, 0, 0], rgb, 0.55 + vignette * 0.45);
      const i = (y * W + x) * 4;
      pixels[i] = Math.round(rgb[0]);
      pixels[i + 1] = Math.round(rgb[1]);
      pixels[i + 2] = Math.round(rgb[2]);
      pixels[i + 3] = 255;
    }
  }
  const drawRect = (x0, y0, x1, y1, color, radius = 0) => {
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y += 1) {
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x += 1) {
        if (radius && !insideRoundRect(x, y, x0, y0, x1, y1, radius)) continue;
        const i = (y * W + x) * 4;
        pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2];
      }
    }
  };
  const boxX = 150 + seed * 12;
  const boxY = 118;
  drawRect(boxX, boxY, boxX + 420, boxY + 250, [12, 22, 42], 18);
  drawRect(boxX + 14, boxY + 14, boxX + 406, boxY + 222, body, 10);
  drawRect(boxX + 34, boxY + 38, boxX + 386, boxY + 184, screen, 6);
  drawRect(boxX + 54, boxY + 60, boxX + 226, boxY + 76, accent, 3);
  drawRect(boxX + 54, boxY + 92, boxX + 330, boxY + 104, [255, 255, 255], 2);
  drawRect(boxX + 54, boxY + 116, boxX + 292, boxY + 128, [255, 255, 255], 2);
  drawRect(boxX + 54, boxY + 146, boxX + 168, boxY + 158, accent, 2);
  drawRect(boxX + 190, boxY + 270, boxX + 380, boxY + 282, [160, 180, 210], 4);
  drawRect(0, H - 58, W, H, [8, 16, 32], 0);
  for (let k = 0; k < 4; k += 1) {
    drawRect(180 + k * 100, H - 36, 218 + k * 100, H - 24, [70, 92, 124], 6);
  }
  return encodePng(W, H, pixels);
}

/* ---------- 数据 ---------- */
const assetsSpec = [
  { name: '财务服务器', type: '主机', status: '使用中', dept: '财务部', area: '总部大楼', loc: '3F 机房', model: 'Dell PowerEdge R750', finance: 'FIN-2024-001', code: null, fields: { cpu_model: 'Intel Xeon Gold 6338 ×2', memory_gb: '256', ip_address: '10.10.20.11', storage_gb: '4800', purchase_date: '2024-03-18' }, photo: 'server', group: '财务服务器机架' },
  { name: '财务部主机 · 张伟', type: '主机', status: '使用中', dept: '财务部', area: '总部大楼', loc: '2F 办公区', model: 'Dell OptiPlex 7010', finance: 'FIN-2024-001', code: null, fields: { cpu_model: 'Intel Core i7-13700', memory_gb: '32', ip_address: '10.10.12.35', storage_gb: '1024', purchase_date: '2024-05-09' }, photo: 'desk', group: '财务部办公套装' },
  { name: '运维监控主机', type: '主机', status: '使用中', dept: '运维组', area: '总部大楼', loc: '3F 机房', model: 'Dell PowerEdge R650', finance: 'FIN-IT-001', code: null, fields: { cpu_model: 'Intel Xeon Silver 4314', memory_gb: '128', ip_address: '10.10.20.21', storage_gb: '2400', purchase_date: '2023-11-02' }, photo: 'server' },
  { name: '开发工作站 · 李娜', type: '主机', status: '使用中', dept: '开发组', area: '总部大楼', loc: '2F 办公区', model: 'ThinkCentre M90t', finance: null, code: null, fields: { cpu_model: 'Intel Core i9-13900', memory_gb: '64', ip_address: '10.10.13.88', storage_gb: '2048', purchase_date: '2024-01-12' }, photo: 'desk' },
  { name: '研发仿真工作站', type: '主机', status: '维修中', dept: '硬件组', area: '北区厂房', loc: '实验室', model: 'Dell Precision 7960', finance: 'FIN-RD-002', code: null, fields: { cpu_model: 'Intel Xeon W7-3465X', memory_gb: '128', ip_address: '10.10.30.42', storage_gb: '4096', purchase_date: '2023-08-21' }, photo: 'desk', group: '研发仿真套装' },
  { name: '市场部办公主机', type: '主机', status: '使用中', dept: '市场部', area: '总部大楼', loc: '2F 办公区', model: 'Lenovo ThinkCentre M720', finance: 'FIN-OFFICE-01', code: null, fields: { cpu_model: 'Intel Core i5-9400', memory_gb: '16', ip_address: '10.10.15.12', storage_gb: '512', purchase_date: '2021-06-30' }, photo: null },
  { name: '前台一体机', type: '主机', status: '闲置', dept: '总经办', area: '总部大楼', loc: '1F 前台', model: 'Apple iMac 24', finance: null, code: null, fields: { cpu_model: 'Apple M3', memory_gb: '16', ip_address: null, storage_gb: '512', purchase_date: '2024-09-14' }, photo: 'desk' },
  { name: '旧虚拟化服务器', type: '主机', status: '退役', dept: '信息部', area: '总部大楼', loc: '仓库', model: 'Dell PowerEdge R720', finance: null, code: null, fields: { cpu_model: 'Intel Xeon E5-2650 ×2', memory_gb: '64', ip_address: null, storage_gb: '1200', purchase_date: '2016-04-07' }, photo: 'server' },
  { name: '测试用报废主机', type: '主机', status: '报废', dept: '信息部', area: '总部大楼', loc: '仓库', model: 'HP ProDesk 400 G5', finance: null, code: null, fields: { cpu_model: 'Intel Core i5-8500', memory_gb: '8', ip_address: null, storage_gb: '256', purchase_date: '2019-03-11' }, photo: null },
  { name: '财务显示器 · 张伟', type: '显示器', status: '使用中', dept: '财务部', area: '总部大楼', loc: '2F 办公区', model: 'Dell U2723QE', finance: 'FIN-2024-001', code: null, fields: { screen_size: '27', resolution: '3840x2160', purchase_date: '2024-05-09' }, photo: 'monitor', group: '财务部办公套装' },
  { name: '开发显示器 · 李娜', type: '显示器', status: '使用中', dept: '开发组', area: '总部大楼', loc: '2F 办公区', model: 'Dell U2720Q', finance: null, code: null, fields: { screen_size: '27', resolution: '3840x2160', purchase_date: '2022-10-19' }, photo: 'monitor' },
  { name: '财务备用显示器', type: '显示器', status: '闲置', dept: '财务部', area: '总部大楼', loc: '仓库', model: 'AOC Q27P2C', finance: null, code: null, fields: { screen_size: '27', resolution: '2560x1440' }, photo: null },
  { name: '研发显示器', type: '显示器', status: '使用中', dept: '硬件组', area: '北区厂房', loc: '实验室', model: 'Dell U3223QE', finance: null, code: null, fields: { screen_size: '31.5', resolution: '3840x2160', purchase_date: '2024-02-26' }, photo: 'monitor', group: '研发仿真套装' },
  { name: '财务部打印机', type: '打印机', status: '使用中', dept: '财务部', area: '总部大楼', loc: '2F 办公区', model: 'HP Color LaserJet M479fdw', finance: 'FIN-2024-001', code: null, fields: { consumable: '激光硒鼓' }, photo: 'printer', group: '财务部办公套装' },
  { name: '研发打印机', type: '打印机', status: '使用中', dept: '研发中心', area: '北区厂房', loc: '实验室', model: 'Brother HL-L8360CDW', finance: null, code: null, fields: { consumable: '激光硒鼓' }, photo: 'printer', group: '研发仿真套装' },
  { name: '前台打印机', type: '打印机', status: '维修中', dept: '总经办', area: '总部大楼', loc: '1F 前台', model: 'HP LaserJet M405dn', finance: 'FIN-OFFICE-01', code: null, fields: { consumable: '激光硒鼓' }, photo: null },
  { name: '仓库标签打印机', type: '打印机', status: '闲置', dept: '信息部', area: '总部大楼', loc: '仓库', model: 'Zebra ZD421', finance: null, code: null, fields: { consumable: '热敏纸' }, photo: null },
  { name: '数字示波器', type: '仪器', status: '使用中', dept: '硬件组', area: '北区厂房', loc: '实验室', model: 'Tektronix MSO54', finance: 'FIN-RD-009', code: null, fields: { calibration_cycle: '12个月', purchase_date: '2023-05-16' }, photo: 'instrument' },
  { name: '频谱分析仪', type: '仪器', status: '使用中', dept: '硬件组', area: '北区厂房', loc: '实验室', model: 'Keysight N9020B', finance: null, code: null, fields: { calibration_cycle: '12个月' }, photo: 'instrument' },
  { name: '恒温恒湿试验箱', type: '仪器', status: '维修中', dept: '硬件组', area: '北区厂房', loc: '实验室', model: 'ESPEC SH-261', finance: 'FIN-RD-011', code: null, fields: { calibration_cycle: '6个月' }, photo: null },
  { name: '万用表 · 1 号', type: '仪器', status: '使用中', dept: '运维组', area: '总部大楼', loc: '3F 机房', model: 'Fluke 87V', finance: 'FIN-IT-001', code: null, fields: { calibration_cycle: '24个月' }, photo: null },
  { name: '旧信号发生器', type: '仪器', status: '退役', dept: '研发中心', area: '北区厂房', loc: '仓库', model: 'Rigol DG4162', finance: null, code: null, fields: { calibration_cycle: '过保' }, photo: null },
  { name: '校准用直流电源', type: '仪器', status: '闲置', dept: '硬件组', area: '北区厂房', loc: '实验室', model: 'Keysight E36313A', finance: null, code: null, fields: { calibration_cycle: '12个月' }, photo: 'instrument' },
  { name: '财务部主机 · 王芳', type: '主机', status: '使用中', dept: '财务部', area: '总部大楼', loc: '2F 办公区', model: 'Dell OptiPlex 7010', finance: null, code: null, fields: { cpu_model: 'Intel Core i5-13500', memory_gb: '16', ip_address: '10.10.12.41', storage_gb: '512', purchase_date: '2024-07-22' }, photo: null },
  { name: '市场部演示笔记本', type: '主机', status: '借出', dept: '市场部', area: '总部大楼', loc: '仓库', model: 'ThinkPad T14 Gen 4', finance: null, code: null, fields: { cpu_model: 'Intel Core i7-1365U', memory_gb: '32', ip_address: null, storage_gb: '1024', purchase_date: '2024-04-02' }, photo: 'desk' },
  { name: '开发显示器 · 王强', type: '显示器', status: '使用中', dept: '开发组', area: '总部大楼', loc: '2F 办公区', model: 'LG 27UP850', finance: null, code: null, fields: { screen_size: '27', resolution: '3840x2160' }, photo: 'monitor' },
  { name: '人事办公主机', type: '主机', status: '使用中', dept: '总经办', area: '总部大楼', loc: '2F 办公区', model: 'Dell OptiPlex 3000', finance: 'FIN-OFFICE-01', code: null, fields: { cpu_model: 'Intel Core i5-12500', memory_gb: '16', ip_address: '10.10.11.08', storage_gb: '512' }, photo: null },
  { name: '研发测试主机', type: '主机', status: '闲置', dept: '软件组', area: '北区厂房', loc: '实验室', model: 'HP Z2 Tower G9', finance: null, code: null, fields: { cpu_model: 'Intel Core i7-12700K', memory_gb: '32', ip_address: null, storage_gb: '1024' }, photo: null },
];

async function ensureNode(table, name, parentId = null, sortOrder = 0) {
  const q = db(table).where({ name });
  if (parentId == null) q.whereNull('parent_id'); else q.where({ parent_id: parentId });
  const row = await q.first();
  if (row) return Number(row.id);
  const [id] = await db(table).insert({ name, parent_id: parentId, sort_order: sortOrder });
  return Number(id);
}

async function ensureLocation(name, areaId, sortOrder) {
  const existing = await db('locations').where({ name, area_id: areaId }).first();
  if (existing) return Number(existing.id);
  const [id] = await db('locations').insert({
    name, area_id: areaId, parent_id: null, sort_order: sortOrder,
  });
  return Number(id);
}

async function ensureField(key, label, dataType, options = null) {
  const existing = await db('field_definitions').where({ field_key: key }).first();
  if (existing) return Number(existing.id);
  const [id] = await db('field_definitions').insert({
    field_key: key, label, data_type: dataType, options_json: options ? JSON.stringify(options) : null, is_active: true,
  });
  return Number(id);
}

async function main() {
  await waitForDb(db, console);
  await initDb(db, config, console);
  const count = await db('assets').count({ c: 'id' }).first();
  if (Number(count.c) > 0 && process.env.DEMO_FORCE !== 'true') {
    console.error(`当前数据库已有 ${count.c} 条资产，演示脚本已停止。如需强制写入，请设置 DEMO_FORCE=true 并使用专用演示库。`);
    process.exit(2);
  }
  console.log('初始化演示字典…');
  const dept = {};
  dept['总经办'] = await ensureNode('departments', '总经办', null, 10);
  dept['财务部'] = await ensureNode('departments', '财务部', null, 20);
  dept['信息部'] = await ensureNode('departments', '信息部', null, 30);
  dept['运维组'] = await ensureNode('departments', '运维组', dept['信息部'], 10);
  dept['开发组'] = await ensureNode('departments', '开发组', dept['信息部'], 20);
  dept['市场部'] = await ensureNode('departments', '市场部', null, 40);
  dept['研发中心'] = await ensureNode('departments', '研发中心', null, 50);
  dept['硬件组'] = await ensureNode('departments', '硬件组', dept['研发中心'], 10);
  dept['软件组'] = await ensureNode('departments', '软件组', dept['研发中心'], 20);

  const area = {};
  area['总部大楼'] = await ensureNode('areas', '总部大楼', null, 10);
  area['北区厂房'] = await ensureNode('areas', '北区厂房', null, 20);

  const loc = {};
  loc['3F 机房'] = await ensureLocation('3F 机房', area['总部大楼'], 10);
  loc['2F 办公区'] = await ensureLocation('2F 办公区', area['总部大楼'], 20);
  loc['1F 前台'] = await ensureLocation('1F 前台', area['总部大楼'], 30);
  loc['仓库'] = await ensureLocation('仓库', area['总部大楼'], 40);
  loc['实验室'] = await ensureLocation('实验室', area['北区厂房'], 50);

  const statusRow = await db('statuses').where({ name: '借出' }).first();
  if (!statusRow) {
    await db('statuses').insert({ name: '借出', color: '#7c3aed', sort_order: 25, is_active: true });
  }
  const statuses = Object.fromEntries((await db('statuses')).map((s) => [s.name, Number(s.id)]));
  const types = Object.fromEntries((await db('asset_types')).map((t) => [t.name, Number(t.id)]));

  const fieldIds = {
    cpu_model: await ensureField('cpu_model', 'CPU 型号', 'text'),
    memory_gb: await ensureField('memory_gb', '内存（GB）', 'number'),
    ip_address: await ensureField('ip_address', 'IP 地址', 'text'),
    storage_gb: await ensureField('storage_gb', '硬盘（GB）', 'number'),
    screen_size: await ensureField('screen_size', '屏幕尺寸（英寸）', 'number'),
    resolution: await ensureField('resolution', '分辨率', 'select', ['1920x1080', '2560x1440', '3840x2160']),
    consumable: await ensureField('consumable', '耗材类型', 'select', ['激光硒鼓', '墨盒', '热敏纸']),
    calibration_cycle: await ensureField('calibration_cycle', '校准周期', 'select', ['6个月', '12个月', '24个月', '过保']),
    purchase_date: await ensureField('purchase_date', '采购日期', 'date'),
  };
  const templates = {
    主机: [
      [fieldIds.cpu_model, true], [fieldIds.memory_gb, false], [fieldIds.ip_address, false],
      [fieldIds.storage_gb, false], [fieldIds.purchase_date, false],
    ],
    显示器: [[fieldIds.screen_size, true], [fieldIds.resolution, false], [fieldIds.purchase_date, false]],
    打印机: [[fieldIds.consumable, false]],
    仪器: [[fieldIds.calibration_cycle, false], [fieldIds.purchase_date, false]],
  };
  for (const [typeName, entries] of Object.entries(templates)) {
    const typeId = types[typeName];
    await db('type_field_templates').where({ asset_type_id: typeId }).delete();
    await db('type_field_templates').insert(entries.map(([fieldId, required], index) => ({
      asset_type_id: typeId,
      field_definition_id: fieldId,
      required,
      show_in_list: true,
      sort_order: (index + 1) * 10,
    })));
  }

  let prefix = await db('prefixes').where({ prefix: 'ZC' }).first();
  if (!prefix) {
    const [id] = await db('prefixes').insert({ prefix: 'ZC', name: '默认资产编号', next_seq: 1, pad_width: 4, is_active: true });
    prefix = await db('prefixes').where({ id }).first();
  }
  if (!(await db('prefixes').where({ prefix: 'IT' }).first())) {
    await db('prefixes').insert({ prefix: 'IT', name: 'IT 设备编号', next_seq: 1, pad_width: 4, is_active: true });
  }

  const operator = await db('users').where({ role: 'OPERATOR' }).first();
  const admin = await db('users').where({ role: 'ADMIN' }).first();
  if (!operator) throw new Error('缺少操作员账号，无法创建演示资产');
  const actor = { id: Number(operator.id), name: operator.display_name };
  const adminActor = { id: admin ? Number(admin.id) : null, name: admin ? admin.display_name : '系统管理员' };

  let seq = Number(prefix.next_seq);
  const assetIds = {};
  const assetRows = [];
  console.log(`写入 ${assetsSpec.length} 台演示资产…`);
  for (let index = 0; index < assetsSpec.length; index += 1) {
    const spec = assetsSpec[index];
    const code = `ZC${pad(seq, Number(prefix.pad_width))}`;
    seq += 1;
    const createdAt = daysAgo(120 - index * 3, 10);
    const [id] = await db('assets').insert({
      internal_code: code,
      finance_code: spec.finance || null,
      name: spec.name,
      asset_type_id: types[spec.type],
      status_id: statuses[spec.status],
      department_id: dept[spec.dept] || null,
      area_id: area[spec.area] || null,
      location_id: loc[spec.loc] || null,
      model: spec.model,
      remark: spec.remark || null,
      created_by: actor.id,
      updated_by: actor.id,
      created_at: createdAt,
      updated_at: createdAt,
    });
    const assetId = Number(id);
    assetIds[spec.name] = assetId;
    assetRows.push({ ...spec, id: assetId, code, createdAt });
    const typeTemplate = templates[spec.type].map(([fieldId]) => fieldId);
    for (const [key, value] of Object.entries(spec.fields || {})) {
      const fieldId = fieldIds[key];
      if (!fieldId || !typeTemplate.includes(fieldId) || value == null || value === '') continue;
      await db('asset_field_values').insert({ asset_id: assetId, field_definition_id: fieldId, value_text: String(value) });
    }
    await db('operation_logs').insert({
      asset_id: assetId,
      actor_id: actor.id,
      actor_name: actor.name,
      action: 'CREATE',
      changes_json: JSON.stringify({
        internalCode: code, name: spec.name, type: spec.type,
        status: spec.status, department: spec.dept, location: spec.loc,
      }),
      created_at: createdAt,
    });
  }
  await db('prefixes').where({ id: prefix.id }).update({ next_seq: seq, updated_at: daysAgo(0) });

  console.log('创建演示资产组…');
  const groupsSpec = [
    { name: '财务部办公套装', description: '财务部张伟使用的办公主机、显示器与打印机，主设备为主机。', members: ['财务部主机 · 张伟', '财务显示器 · 张伟', '财务部打印机'], primary: '财务部主机 · 张伟', dept: '财务部', area: '总部大楼', loc: '2F 办公区' },
    { name: '研发仿真套装', description: '硬件组仿真工作站及配套显示器、打印机，维修期间主设备保持不变。', members: ['研发仿真工作站', '研发显示器', '研发打印机'], primary: '研发仿真工作站', dept: '硬件组', area: '北区厂房', loc: '实验室' },
    { name: '财务服务器机架', description: '财务服务器单机入组，便于按套查看。', members: ['财务服务器'], primary: '财务服务器', dept: '财务部', area: '总部大楼', loc: '3F 机房' },
  ];
  for (const g of groupsSpec) {
    const [gid] = await db('asset_groups').insert({
      name: g.name,
      description: g.description,
      department_id: dept[g.dept] || null,
      area_id: area[g.area] || null,
      location_id: loc[g.loc] || null,
      primary_asset_id: assetIds[g.primary],
      created_by: actor.id,
      created_at: daysAgo(70),
      updated_at: daysAgo(70),
    });
    const groupId = Number(gid);
    for (const memberName of g.members) {
      const assetId = assetIds[memberName];
      await db('asset_group_members').insert({ group_id: groupId, asset_id: assetId, joined_at: daysAgo(69) });
      await db('operation_logs').insert({
        asset_id: assetId,
        actor_id: actor.id,
        actor_name: actor.name,
        action: 'GROUP_CHANGE',
        changes_json: JSON.stringify({
          operation: 'ADD', groupId, groupName: g.name,
          isPrimary: memberName === g.primary,
        }),
        created_at: daysAgo(69),
      });
    }
  }

  console.log('生成演示照片…');
  const storage = createStorage(config, console);
  await storage.ensureReady();
  const palettes = {
    server: ['#0b1d3a', '#2b6cb0', '#16233a', '#1d4ed8', '#67e8f9'],
    desk: ['#18324f', '#7c3aed', '#1e293b', '#0ea5e9', '#f0abfc'],
    monitor: ['#1e1b4b', '#2563eb', '#0f172a', '#38bdf8', '#e2e8f0'],
    printer: ['#3b2f2f', '#b45309', '#292524', '#f59e0b', '#fde68a'],
    instrument: ['#062f2b', '#0f766e', '#0f172a', '#14b8a6', '#a7f3d0'],
  };
  const photoSeeds = new Map();
  for (const row of assetRows) {
    if (!row.photo) continue;
    const palette = palettes[row.photo];
    const seed = photoSeeds.get(row.photo) || 0;
    photoSeeds.set(row.photo, seed + 1);
    const png = makePhoto(palette, seed);
    const objectKey = `demo/${row.id}-${crypto.randomUUID().slice(0, 8)}.png`;
    await storage.put(objectKey, png, 'image/png');
    const [attachmentId] = await db('attachments').insert({
      asset_id: row.id,
      kind: 'photo',
      file_name: `${row.name}.png`,
      object_key: objectKey,
      content_type: 'image/png',
      size: png.length,
      uploaded_by: actor.id,
      created_at: daysAgo(60),
    });
    await db('operation_logs').insert({
      asset_id: row.id,
      actor_id: actor.id,
      actor_name: actor.name,
      action: 'ATTACH_ADD',
      changes_json: JSON.stringify({ fileName: `${row.name}.png`, attachmentId: Number(attachmentId) }),
      created_at: daysAgo(60),
    });
  }

  console.log('补充状态与归属履历…');
  const statusLogs = [
    ['研发仿真工作站', '使用中', '维修中', 24],
    ['前台打印机', '使用中', '维修中', 12],
    ['旧虚拟化服务器', '使用中', '退役', 48],
    ['测试用报废主机', '维修中', '报废', 20],
    ['市场部演示笔记本', '使用中', '借出', 8],
  ];
  for (const [name, from, to, ago] of statusLogs) {
    const row = assetRows.find((r) => r.name === name);
    if (!row) continue;
    await db('operation_logs').insert({
      asset_id: row.id,
      actor_id: actor.id,
      actor_name: actor.name,
      action: 'STATUS_CHANGE',
      changes_json: JSON.stringify({
        from: { id: statuses[from], name: from },
        to: { id: statuses[to], name: to },
      }),
      created_at: daysAgo(ago),
    });
  }
  const updateTargets = [
    ['财务部主机 · 张伟', 'model', '型号', 'Dell OptiPlex 7000', 'Dell OptiPlex 7010', 30],
    ['财务服务器', 'ip_address', 'IP 地址', '10.10.20.10', '10.10.20.11', 16],
    ['数字示波器', 'calibration_cycle', '校准周期', '6个月', '12个月', 9],
  ];
  for (const [name, field, label, before, after, ago] of updateTargets) {
    const row = assetRows.find((r) => r.name === name);
    if (!row) continue;
    await db('operation_logs').insert({
      asset_id: row.id,
      actor_id: adminActor.id,
      actor_name: adminActor.name,
      action: 'UPDATE',
      changes_json: JSON.stringify({ fields: [{ field, label, before, after }] }),
      created_at: daysAgo(ago),
    });
  }

  console.log('\n演示数据完成：');
  console.log(`  资产 ${assetRows.length} 台 / 资产组 ${groupsSpec.length} 个 / 照片 ${assetRows.filter((r) => r.photo).length} 张`);
  console.log(`  初始账号：admin / ${config.adminPassword}（管理员），operator / ${config.operatorPassword}（操作员）`);
  await db.destroy();
}

main().catch(async (err) => {
  console.error(err);
  try { await db.destroy(); } catch { /* ignore */ }
  process.exit(1);
});
