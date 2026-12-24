import ExcelJS from 'exceljs';
import { badRequest, trimOrNull } from '../lib/utils.js';
import { createNode, deleteNode, updateNode } from './dictionaryService.js';

const AREA_SHEET = '区域';
const LOCATION_SHEET = '位置';
const AREA_HEADERS = ['区域ID', '区域名称', '上级区域', '排序', '操作'];
const LOCATION_HEADERS = ['位置ID', '区域名称', '位置名称', '门牌号', '排序', '操作'];
const HEADER_ALIASES = {
  区域: '区域名称',
  位置: '位置名称',
  门牌: '门牌号',
  门牌号码: '门牌号',
  排序值: '排序',
  动作: '操作',
  上级: '上级区域',
};
const MAX_ROWS = 5000;

function normalizeHeader(value) {
  return String(value || '').replace(/\*+/g, '').trim().replace(/\s+/g, '');
}

function excelCellText(cell) {
  if (!cell || cell.value == null) return '';
  const value = cell.value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((r) => r.text).join('').trim();
    if (value.text != null) return String(value.text).trim();
    if (value.result != null) return String(value.result).trim();
    return String(cell.text ?? '').trim();
  }
  return String(value).trim();
}

function styleHeader(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      bottom: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      left: { style: 'thin', color: { argb: 'FFD0D7E2' } },
      right: { style: 'thin', color: { argb: 'FFD0D7E2' } },
    };
  });
}

function addSheet(workbook, name, headers, widths = [], { validate = false } = {}) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addRow(headers);
  styleHeader(sheet.getRow(1));
  sheet.columns = headers.map((header, index) => ({
    header,
    key: `c${index}`,
    width: widths[index] || Math.max(12, Math.min(32, header.length * 2 + 6)),
    style: { numFmt: '@' },
  }));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  const actionIndex = headers.indexOf('操作');
  if (validate && actionIndex >= 0) {
    const actionColumn = String.fromCharCode(65 + actionIndex);
    for (let row = 2; row <= 1001; row += 1) {
      sheet.getCell(`${actionColumn}${row}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: ['"新增,更新,删除"'],
      };
    }
  }
  return sheet;
}

function addHelpSheet(workbook) {
  const help = workbook.addWorksheet('填写说明');
  help.columns = [{ width: 22 }, { width: 108 }];
  const lines = [
    ['工作表', '说明'],
    ['区域', '维护区域。区域名称必填；“上级区域”填写上级区域的完整路径（多级用 / 分隔），根区域留空。'],
    ['位置', '维护位置。区域名称必填，可填区域完整路径；“位置名称”必填；“门牌号”选填。'],
    ['区域ID / 位置ID', '选填。从系统导出的文件会自动带出，用于精确更新或删除；手工新增时留空。'],
    ['操作', '选填。留空表示“存在则更新、不存在则新增”；也可填 新增、更新、删除。'],
    ['删除', '删除同样受引用保护：区域下仍有位置、或区域/位置已被资产/资产组引用时，该行会失败并返回原因。'],
    ['排序', '选填，整数，数值越小越靠前。'],
    ['区域路径示例', '园区A / 1号楼 / 3层；位置表“区域名称”可填完整路径，也可在区域名称唯一时只填名称。'],
    ['限制', '单个工作表最多 5000 行；有错误的行会跳过，其余行继续处理。'],
  ];
  lines.forEach((line) => help.addRow(line));
  help.getRow(1).font = { bold: true };
  help.getColumn(2).alignment = { wrapText: true, vertical: 'top' };
  help.eachRow((row) => { row.height = 28; });
}

function normalizePath(value) {
  return String(value || '')
    .split(/[\/\\>＞／]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/')
    .toLowerCase();
}

function pathSegments(value) {
  return String(value || '')
    .split(/[\/\\>＞／]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

async function loadAreaState(db) {
  const rows = await db('areas').select('id', 'name', 'parent_id', 'sort_order');
  const byId = new Map(rows.map((row) => [Number(row.id), {
    id: Number(row.id),
    name: row.name,
    parentId: row.parent_id == null ? null : Number(row.parent_id),
  }]));
  const pathOf = (id, seen = new Set()) => {
    const row = byId.get(Number(id));
    if (!row) return '';
    if (seen.has(row.id)) return row.name;
    seen.add(row.id);
    const parentPath = row.parentId == null ? '' : pathOf(row.parentId, seen);
    return parentPath ? `${parentPath} / ${row.name}` : row.name;
  };
  const byPath = new Map();
  for (const row of rows) {
    const path = pathOf(row.id);
    row.path = path;
    byPath.set(normalizePath(path), {
      id: Number(row.id),
      name: row.name,
      parentId: row.parent_id == null ? null : Number(row.parent_id),
      path,
    });
  }
  return { rows, byId, byPath, pathOf };
}

function resolveArea(state, value, { allowRoot = false } = {}) {
  const text = trimOrNull(value);
  if (!text) {
    if (allowRoot) return null;
    throw badRequest('区域名称不能为空');
  }
  const normalized = normalizePath(text);
  const exact = state.byPath.get(normalized);
  if (exact) return exact;
  const segments = pathSegments(text);
  if (segments.length === 1) {
    const name = segments[0].toLowerCase();
    const matches = state.rows.filter((row) => String(row.name).trim().toLowerCase() === name);
    if (matches.length === 1) return state.byPath.get(normalizePath(matches[0].path));
    if (matches.length > 1) {
      throw badRequest(`区域名称“${text}”存在于多个上级下，请填写完整路径（如：园区A / 1号楼）`);
    }
  }
  throw badRequest(`区域“${text}”不存在，请先在上方“区域”工作表维护`);
}

function readHeaderMap(sheet, required, optional = []) {
  const headerRow = sheet.getRow(1);
  const map = new Map();
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const raw = normalizeHeader(cell.value);
    const header = HEADER_ALIASES[raw] || raw;
    if ([...required, ...optional].includes(header)) {
      if (map.has(header)) throw badRequest(`${sheet.name} 工作表表头重复：${header}`);
      map.set(header, colNumber);
    }
  });
  for (const header of required) {
    if (!map.has(header)) throw badRequest(`${sheet.name} 工作表缺少必填列：${header}`);
  }
  return map;
}

function parseSort(value, labelRow) {
  const text = trimOrNull(value);
  if (!text) return undefined;
  const n = Number(text);
  if (!Number.isInteger(n) || n < 0 || n > 99999) {
    throw new Error(`第 ${labelRow} 行：排序必须是 0-99999 的整数`);
  }
  return n;
}

function parseAction(value, rowNumber) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return 'upsert';
  if (['新增', '添加', 'create', 'add'].includes(text)) return 'create';
  if (['更新', '修改', 'update'].includes(text)) return 'update';
  if (['删除', 'delete', 'remove'].includes(text)) return 'delete';
  throw new Error(`第 ${rowNumber} 行：操作只能填写 新增、更新、删除 或留空`);
}

function parseId(value, label, rowNumber) {
  const text = trimOrNull(value);
  if (!text) return null;
  const n = Number(text);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`第 ${rowNumber} 行：${label}无效`);
  return n;
}

function rowValues(sheet, headerRow, rowNumber) {
  const row = sheet.getRow(rowNumber);
  const values = new Map();
  let hasValue = false;
  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    const text = excelCellText(row.getCell(col));
    if (text) hasValue = true;
    values.set(col, text);
  });
  return { values, hasValue };
}

function cellValue(values, headerMap, header) {
  const col = headerMap.get(header);
  return col == null ? '' : (values.get(col) || '');
}

async function importAreaSheet(db, sheet, summary, { deferDeletes = false } = {}) {
  const headerMap = readHeaderMap(sheet, ['区域名称'], ['区域ID', '上级区域', '排序', '操作']);
  const hasParent = headerMap.has('上级区域');
  const hasSort = headerMap.has('排序');
  const hasAction = headerMap.has('操作');
  const headerRow = sheet.getRow(1);
  const pendingDeletes = [];
  let state = await loadAreaState(db);

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const { values, hasValue } = rowValues(sheet, headerRow, rowNumber);
    if (!hasValue) continue;
    summary.areas.total += 1;
    try {
      const rawId = parseId(cellValue(values, headerMap, '区域ID'), '区域ID', rowNumber);
      const name = trimOrNull(cellValue(values, headerMap, '区域名称'));
      const rawParent = cellValue(values, headerMap, '上级区域');
      const action = parseAction(hasAction ? cellValue(values, headerMap, '操作') : '', rowNumber);
      const sortOrder = hasSort ? parseSort(cellValue(values, headerMap, '排序'), rowNumber) : undefined;

      let target = rawId ? state.byId.get(rawId) || null : null;
      if (rawId && !target) throw new Error(`第 ${rowNumber} 行：区域ID ${rawId} 不存在`);
      let parentId = target ? target.parentId : null;
      let parentProvided = false;
      if (hasParent) {
        parentProvided = true;
        if (trimOrNull(rawParent)) {
          const parent = resolveArea(state, rawParent);
          if (target && parent.id === target.id) throw new Error(`第 ${rowNumber} 行：上级区域不能是自身`);
          parentId = parent.id;
        } else {
          parentId = null;
        }
      }
      if (!target && name) {
        target = state.rows.find((row) => (
          (row.parent_id == null ? null : Number(row.parent_id)) === parentId
          && String(row.name).trim().toLowerCase() === name.toLowerCase()
        )) || null;
      }

      if (action === 'delete') {
        if (!target) throw new Error(`第 ${rowNumber} 行：未找到要删除的区域`);
        if (deferDeletes) {
          pendingDeletes.push({ rowNumber, id: target.id });
          continue;
        }
        await deleteNode(db, 'areas', target.id);
        summary.areas.deleted += 1;
        state = await loadAreaState(db);
        continue;
      }
      if (!name) throw new Error(`第 ${rowNumber} 行：区域名称不能为空`);
      if (action === 'create' && target) throw new Error(`第 ${rowNumber} 行：区域“${name}”已存在，不能重复新增`);
      if (action === 'update' && !target) throw new Error(`第 ${rowNumber} 行：区域“${name}”不存在，无法更新`);

      if (target) {
        const patch = { name };
        if (parentProvided) patch.parentId = parentId;
        if (sortOrder !== undefined) patch.sortOrder = sortOrder;
        await updateNode(db, 'areas', target.id, patch);
        summary.areas.updated += 1;
      } else {
        await createNode(db, 'areas', { name, parentId, sortOrder: sortOrder ?? 0 });
        summary.areas.created += 1;
      }
      state = await loadAreaState(db);
    } catch (err) {
      summary.areas.failed += 1;
      summary.errors.push({ sheet: AREA_SHEET, row: rowNumber, message: err.message || '导入失败' });
    }
  }
  return pendingDeletes;
}

async function importLocationSheet(db, sheet, summary) {
  const headerMap = readHeaderMap(sheet, ['区域名称', '位置名称'], ['位置ID', '门牌号', '排序', '操作']);
  const hasDoorNo = headerMap.has('门牌号');
  const hasSort = headerMap.has('排序');
  const hasAction = headerMap.has('操作');
  const headerRow = sheet.getRow(1);
  let areaState = await loadAreaState(db);
  let locations = await db('locations').select('id', 'name', 'area_id');

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const { values, hasValue } = rowValues(sheet, headerRow, rowNumber);
    if (!hasValue) continue;
    summary.locations.total += 1;
    try {
      const rawId = parseId(cellValue(values, headerMap, '位置ID'), '位置ID', rowNumber);
      const rawName = trimOrNull(cellValue(values, headerMap, '位置名称'));
      const rawArea = trimOrNull(cellValue(values, headerMap, '区域名称'));
      const doorNo = hasDoorNo ? trimOrNull(cellValue(values, headerMap, '门牌号')) : undefined;
      const action = parseAction(hasAction ? cellValue(values, headerMap, '操作') : '', rowNumber);
      const sortOrder = hasSort ? parseSort(cellValue(values, headerMap, '排序'), rowNumber) : undefined;

      let target = rawId ? locations.find((row) => Number(row.id) === rawId) || null : null;
      if (rawId && !target) throw new Error(`第 ${rowNumber} 行：位置ID ${rawId} 不存在`);
      if (!target && rawName) {
        if (!rawArea) throw new Error(`第 ${rowNumber} 行：填写位置时必须填写区域名称`);
        const area = resolveArea(areaState, rawArea);
        target = locations.find((row) => (
          Number(row.area_id) === Number(area.id)
          && String(row.name).trim().toLowerCase() === rawName.toLowerCase()
        )) || null;
      }

      if (action === 'delete') {
        if (!target) throw new Error(`第 ${rowNumber} 行：未找到要删除的位置`);
        await deleteNode(db, 'locations', target.id);
        summary.locations.deleted += 1;
        locations = await db('locations').select('id', 'name', 'area_id');
        continue;
      }
      if (!rawName) throw new Error(`第 ${rowNumber} 行：位置名称不能为空`);

      let areaId = target?.area_id == null ? null : Number(target.area_id);
      if (rawArea) {
        const area = resolveArea(areaState, rawArea);
        areaId = Number(area.id);
      } else if (!target) {
        throw new Error(`第 ${rowNumber} 行：填写位置时必须填写区域名称`);
      }
      if (action === 'create' && target) throw new Error(`第 ${rowNumber} 行：位置“${rawName}”已存在，不能重复新增`);
      if (action === 'update' && !target) throw new Error(`第 ${rowNumber} 行：位置“${rawName}”不存在，无法更新`);

      if (target) {
        const patch = { name: rawName, areaId };
        if (hasDoorNo) patch.doorNo = doorNo;
        if (sortOrder !== undefined) patch.sortOrder = sortOrder;
        await updateNode(db, 'locations', target.id, patch);
        summary.locations.updated += 1;
      } else {
        await createNode(db, 'locations', {
          name: rawName,
          areaId,
          doorNo: hasDoorNo ? doorNo : null,
          sortOrder: sortOrder ?? 0,
        });
        summary.locations.created += 1;
      }
      locations = await db('locations').select('id', 'name', 'area_id');
    } catch (err) {
      summary.locations.failed += 1;
      summary.errors.push({ sheet: LOCATION_SHEET, row: rowNumber, message: err.message || '导入失败' });
    }
  }
}

async function addData(db, workbook) {
  const areaSheet = workbook.getWorksheet(AREA_SHEET);
  const locationSheet = workbook.getWorksheet(LOCATION_SHEET);
  const areaState = await loadAreaState(db);
  const areas = areaState.rows
    .slice()
    .sort((a, b) => (Number(a.sort_order) - Number(b.sort_order)) || (Number(a.id) - Number(b.id)));
  for (const area of areas) {
    const parentPath = area.parent_id == null ? '' : areaState.pathOf(area.parent_id);
    areaSheet.addRow([Number(area.id), area.name, parentPath, Number(area.sort_order), '']);
  }
  const locations = await db('locations')
    .leftJoin('areas', 'locations.area_id', 'areas.id')
    .select(
      'locations.id', 'locations.name', 'locations.door_no', 'locations.sort_order',
      'locations.area_id', 'areas.id as joined_area_id',
    )
    .orderBy([{ column: 'locations.sort_order' }, { column: 'locations.id' }]);
  for (const location of locations) {
    const area = location.area_id == null ? null : areaState.byId.get(Number(location.area_id));
    const areaPath = area ? areaState.pathOf(area.id) : '';
    locationSheet.addRow([
      Number(location.id),
      areaPath,
      location.name,
      location.door_no || '',
      Number(location.sort_order),
      '',
    ]);
  }
}

function buildWorkbook({ validate = false } = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '资产管理系统';
  workbook.created = new Date();
  addSheet(workbook, AREA_SHEET, AREA_HEADERS, [12, 24, 30, 10, 12], { validate });
  addSheet(workbook, LOCATION_SHEET, LOCATION_HEADERS, [12, 30, 24, 16, 10, 12], { validate });
  addHelpSheet(workbook);
  return workbook;
}

export async function buildAreaLocationTemplate() {
  const workbook = buildWorkbook({ validate: true });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function exportAreaLocations(db) {
  const workbook = buildWorkbook();
  await addData(db, workbook);
  const areaCount = Number((await db('areas').count({ c: '*' }).first()).c);
  const locationCount = Number((await db('locations').count({ c: '*' }).first()).c);
  return {
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    areaCount,
    locationCount,
  };
}

export async function importAreaLocations(db, buffer) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw badRequest('无法解析 Excel 文件，请使用下载的模板');
  }
  const areaSheet = workbook.getWorksheet(AREA_SHEET) || workbook.getWorksheet('Areas');
  if (!areaSheet) throw badRequest('Excel 缺少“区域”工作表，请使用下载的模板');
  if (areaSheet.rowCount - 1 > MAX_ROWS) throw badRequest(`“区域”工作表最多导入 ${MAX_ROWS} 行`);
  const locationSheet = workbook.getWorksheet(LOCATION_SHEET) || workbook.getWorksheet('Locations');
  if (locationSheet && locationSheet.rowCount - 1 > MAX_ROWS) {
    throw badRequest(`“位置”工作表最多导入 ${MAX_ROWS} 行`);
  }

  const summary = {
    areas: { total: 0, created: 0, updated: 0, deleted: 0, failed: 0 },
    locations: { total: 0, created: 0, updated: 0, deleted: 0, failed: 0 },
    errors: [],
  };
  const pendingAreaDeletes = await importAreaSheet(db, areaSheet, summary, { deferDeletes: true });
  if (locationSheet) await importLocationSheet(db, locationSheet, summary);
  for (const item of pendingAreaDeletes) {
    try {
      await deleteNode(db, 'areas', item.id);
      summary.areas.deleted += 1;
    } catch (err) {
      summary.areas.failed += 1;
      summary.errors.push({ sheet: AREA_SHEET, row: item.rowNumber, message: err.message || '删除失败' });
    }
  }
  return summary;
}