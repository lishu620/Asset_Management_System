import ExcelJS from 'exceljs';
import { badRequest, normalizeInternalCode, trimOrNull } from '../lib/utils.js';
import { getTypeTemplate } from './dictionaryService.js';
import { createAsset, listAssetsForExport } from './assetService.js';
import { expandRefValues, isRefField } from './refFieldService.js';

// Excel 里关联资产字段填的是目标资产编号：按配置的来源字段换算成资产 ID。
// 编号允许重复：同一编号对应多台时，可写成“编号#2”指定第 2 台（按资产 ID 升序），
// 系统的唯一标识始终是资产内部 ID，编号只用于人工识别。
async function resolveRefCodeValue(db, field, rawText, rowNumber) {
  const conf = { typeId: Number(field.ref_asset_type_id ?? field.refAssetTypeId), key: String(field.ref_field_key ?? field.refFieldKey ?? 'internal_code') };
  const matched = /^(.*?)#(\d+)$/.exec(String(rawText).trim());
  const codeText = matched ? matched[1].trim() : String(rawText).trim();
  const pickIndex = matched ? Number(matched[2]) : null;

  let query = db('assets as a')
    .whereNull('a.deleted_at')
    .where('a.asset_type_id', conf.typeId);
  if (conf.key === 'finance_code') query = query.where('a.finance_code', codeText);
  else if (conf.key === 'internal_code') query = query.where('a.internal_code', codeText);
  else {
    // 扩展字段：ref_field_key 是字段标识，先换成 field_definition_id。
    const def = await db('field_definitions').where({ field_key: conf.key }).first();
    if (!def) throw badRequest(`第 ${rowNumber} 行：“${field.label}”关联的扩展字段不存在`);
    query = query
      .join('asset_field_values as v', 'v.asset_id', 'a.id')
      .where('v.field_definition_id', Number(def.id))
      .where('v.value_text', codeText);
  }
  const rows = await query.select('a.id', 'a.name').orderBy('a.id');
  if (!rows.length) {
    throw badRequest(`第 ${rowNumber} 行：“${field.label}”填写的编号“${codeText}”找不到对应资产，请先在系统中录入该资产`);
  }
  if (pickIndex !== null) {
    if (pickIndex < 1 || pickIndex > rows.length) {
      throw badRequest(`第 ${rowNumber} 行：“${field.label}”编号“${codeText}”共有 ${rows.length} 台，请把 #${pickIndex} 改成 #1~#${rows.length} 之间的序号`);
    }
    return String(rows[pickIndex - 1].id);
  }
  if (rows.length > 1) {
    // 编号重复时给出每条候选及对应序号，方便直接填“编号#序号”。
    const list = rows.map((r, i) => `#${i + 1} ${r.name}`).join('；');
    throw badRequest(`第 ${rowNumber} 行：“${field.label}”编号“${codeText}”对应 ${rows.length} 台资产（${list}），请写成“${codeText}#序号”指定其中一台`);
  }
  return String(rows[0].id);
}

const BASE_HEADERS = ['内部编号', '资产名称', '资产类型', '资产状态', '部门', '区域', '位置', '型号', '财务编号', '备注'];
const IMPORT_BASE_HEADERS = [
  '内部编号', '内部编号后缀', '资产名称', '资产类型', '资产状态',
  '部门', '区域', '位置', '型号', '财务编号', '备注',
];

const HEADER_ALIASES = {
  编号: '内部编号',
  资产编号: '内部编号',
  内部编码: '内部编号',
  名称: '资产名称',
  资产: '资产名称',
  类型: '资产类型',
  状态: '资产状态',
  所属部门: '部门',
  使用部门: '部门',
  存放区域: '区域',
  存放位置: '位置',
  规格型号: '型号',
  财务号: '财务编号',
  财务编码: '财务编号',
  编号后缀: '内部编号后缀',
  资产编号后缀: '内部编号后缀',
  编号后四位: '内部编号后缀',
  说明: '备注',
};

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

function excelSafe(value) {
  if (value == null) return '';
  const s = String(value);
  if (/^[=+\-@]/.test(s)) return `'${s}`;
  return s;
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

async function loadFieldDefinitions(db) {
  return db('field_definitions').where({ is_active: true }).orderBy('id');
}

export async function buildImportTemplate(db) {
  const fields = await loadFieldDefinitions(db);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '资产管理系统';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('资产导入', { views: [{ state: 'frozen', ySplit: 1 }] });
  const headers = [...IMPORT_BASE_HEADERS, ...fields.map((f) => f.label)];
  sheet.addRow(headers);
  styleHeader(sheet.getRow(1));
  sheet.columns = headers.map((header, index) => ({
    header,
    key: `c${index}`,
    width: Math.max(12, Math.min(32, header.length * 2 + 6)),
    style: index <= 10 ? { numFmt: '@' } : undefined,
  }));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  sheet.getColumn(1).width = 18;
  sheet.getColumn(3).width = 26;
  sheet.getColumn(7).width = 20;

  const statuses = await db('statuses').where({ is_active: true }).orderBy('sort_order');
  const types = await db('asset_types').where({ is_active: true }).orderBy('sort_order');
  const addListValidation = (columnLetter, values) => {
    const list = values.filter((v) => !/[,,"]/.test(v));
    if (!list.length || list.join(',').length > 250) return;
    for (let row = 2; row <= 501; row += 1) {
      sheet.getCell(`${columnLetter}${row}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`"${list.join(',')}"`],
      };
    }
  };
  addListValidation('C', types.map((t) => t.name));
  addListValidation('D', statuses.map((s) => s.name));

  const help = workbook.addWorksheet('填写说明');
  help.columns = [{ width: 24 }, { width: 100 }];
  const lines = [
    ['字段', '说明'],
    ['内部编号', '选填。留空时按所选前缀自动生成；允许字母、数字、下划线、中划线、点、斜杠、括号和中文，1-64 位，不能有空格。系统不强制编号唯一，重复的编号照常导入（旧账中可能有同号资产）。'],
    ['内部编号后缀', '选填。与“内部编号”二选一。只填数字时，系统拼接所选前缀并按补零位数生成，例如前缀 BG-DN- + 0044 = BG-DN-0044。'],
    ['资产名称', '必填。'],
    ['资产类型', '必填，填写系统中已启用的资产类型名称。'],
    ['资产状态', '必填，填写状态名称（如 使用中、闲置、维修中、退役、报废），需为已启用状态。'],
    ['部门', '选填，填写系统中已有部门名称；同名部门需先在系统中区分。'],
    ['区域 / 位置', '选填。位置必须填写在对应区域下；填写位置时区域不能为空。'],
    ['型号 / 财务编号 / 备注', '选填。财务编号可重复、可留空。'],
    ['扩展字段', '表头与系统中扩展字段名称一致时自动导入；仅对该资产类型模板中的字段生效。'],
    ['关联资产字段', '若扩展字段配置了“关联资产”（如“仪器编号”关联“C类仪器”），该列请填写目标资产的内部编号。编号允许重复：同一编号有多台时写成“编号#2”指定第 2 台（按录入先后排序），系统内部仍以资产 ID 区分，不会混淆。'],
    ['照片', '照片请在系统内编辑资产时上传，Excel 不包含照片。'],
    ['限制', '单次最多导入 1000 行；有错误的行会跳过，其余行正常导入。'],
  ];
  lines.forEach((line) => help.addRow(line));
  help.getRow(1).font = { bold: true };
  help.getColumn(2).alignment = { wrapText: true, vertical: 'top' };
  help.eachRow((row) => { row.height = 28; });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function importAssets(db, actor, buffer, { prefixId } = {}) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw badRequest('无法解析 Excel 文件，请使用下载的模板');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 1) throw badRequest('Excel 内容为空');
  if (sheet.rowCount - 1 > 1000) throw badRequest('单次最多导入 1000 行资产');

  const headerRow = sheet.getRow(1);
  const headerMap = new Map();
  const customColumns = [];
  const fieldDefs = await loadFieldDefinitions(db);
  const fieldsByLabel = new Map();
  const duplicateLabels = new Set();
  for (const f of fieldDefs) {
    const labelKey = normalizeHeader(f.label);
    if (fieldsByLabel.has(labelKey)) duplicateLabels.add(labelKey);
    fieldsByLabel.set(labelKey, f);
  }

  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const raw = normalizeHeader(cell.value);
    const header = HEADER_ALIASES[raw] || raw;
    if (IMPORT_BASE_HEADERS.includes(header)) {
      if (headerMap.has(header)) throw badRequest(`Excel 表头重复：${header}`);
      headerMap.set(header, colNumber);
    } else if (fieldsByLabel.has(header)) {
      if (duplicateLabels.has(header)) throw badRequest(`存在同名的扩展字段“${header}”，请先在系统中调整字段名称`);
      customColumns.push({ colNumber, field: fieldsByLabel.get(header) });
    }
  });

  for (const required of ['资产名称', '资产类型', '资产状态']) {
    if (!headerMap.has(required)) throw badRequest(`缺少必填列：${required}`);
  }

  const [types, statuses, departments, areas, locations] = await Promise.all([
    db('asset_types').select('id', 'name', 'is_active'),
    db('statuses').select('id', 'name', 'is_active'),
    db('departments').select('id', 'name'),
    db('areas').select('id', 'name'),
    db('locations').select('id', 'name', 'area_id'),
  ]);
  const buildNameMap = (rows) => {
    const map = new Map();
    const ambiguous = new Set();
    for (const row of rows) {
      const name = String(row.name).trim();
      if (map.has(name)) ambiguous.add(name);
      else map.set(name, row);
    }
    return { map, ambiguous };
  };
  const typeMap = buildNameMap(types);
  const statusMap = buildNameMap(statuses);
  const deptMap = buildNameMap(departments);
  const areaMap = buildNameMap(areas);
  const locationByArea = new Map();
  const locationAmbiguous = new Set();
  for (const row of locations) {
    if (row.area_id == null) continue;
    const key = `${Number(row.area_id)}:${String(row.name).trim().toLowerCase()}`;
    if (locationByArea.has(key)) locationAmbiguous.add(key);
    else locationByArea.set(key, row);
  }

  const resolveName = (lookup, value, label, rowNumber) => {
    const name = trimOrNull(value);
    if (!name) return null;
    if (lookup.ambiguous.has(name)) throw badRequest(`第 ${rowNumber} 行：${label}“${name}”存在多个同名节点，请先在系统中区分名称`);
    const row = lookup.map.get(name);
    if (!row) throw badRequest(`第 ${rowNumber} 行：${label}“${name}”不存在，请先在系统中维护`);
    return row;
  };

  const templateFieldIds = new Map();
  const getTemplateIds = async (typeId) => {
    if (!templateFieldIds.has(typeId)) {
      const fields = await getTypeTemplate(db, typeId);
      templateFieldIds.set(typeId, new Set(fields.map((f) => Number(f.id))));
    }
    return templateFieldIds.get(typeId);
  };

  const errors = [];
  const created = [];
  let total = 0;
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const values = new Map();
    let hasValue = false;
    headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
      const text = excelCellText(row.getCell(col));
      if (text) hasValue = true;
      values.set(col, text);
    });
    if (!hasValue) continue;
    total += 1;
    try {
      const name = values.get(headerMap.get('资产名称')) || '';
      const typeName = values.get(headerMap.get('资产类型')) || '';
      const statusName = values.get(headerMap.get('资产状态')) || '';
      if (!name) throw badRequest('资产名称不能为空');
      const type = resolveName(typeMap, typeName, '资产类型', rowNumber);
      if (!type) throw badRequest('资产类型不能为空');
      if (!(type.is_active === true || type.is_active === 1)) throw badRequest(`资产类型“${type.name}”已停用`);
      const status = resolveName(statusMap, statusName, '资产状态', rowNumber);
      if (!status) throw badRequest('资产状态不能为空');
      if (!(status.is_active === true || status.is_active === 1)) throw badRequest(`资产状态“${status.name}”已停用`);
      const department = resolveName(deptMap, values.get(headerMap.get('部门')), '部门', rowNumber);
      const area = resolveName(areaMap, values.get(headerMap.get('区域')), '区域', rowNumber);
      const locationName = trimOrNull(values.get(headerMap.get('位置')));
      let location = null;
      if (locationName) {
        if (!area) throw badRequest(`第 ${rowNumber} 行：填写位置时必须填写区域`);
        const key = `${Number(area.id)}:${String(locationName).toLowerCase()}`;
        if (locationAmbiguous.has(key)) {
          throw badRequest(`第 ${rowNumber} 行：区域“${area.name}”下存在多个同名位置“${locationName}”，请先在系统中区分名称`);
        }
        location = locationByArea.get(key) || null;
        if (!location) throw badRequest(`第 ${rowNumber} 行：区域“${area.name}”下不存在位置“${locationName}”，请先在系统中维护`);
      }
      const internalCode = trimOrNull(values.get(headerMap.get('内部编号')));
      const internalCodeSuffix = trimOrNull(values.get(headerMap.get('内部编号后缀')));
      if (internalCode && internalCodeSuffix) {
        throw badRequest('“内部编号”与“内部编号后缀”只能填写其中一项');
      }
      if (internalCodeSuffix && !/^\d{1,10}$/.test(internalCodeSuffix)) {
        throw badRequest('内部编号后缀只能是 1-10 位数字');
      }
      if (internalCodeSuffix && !prefixId) {
        throw badRequest('填写内部编号后缀时必须在导入页选择编号前缀');
      }
      const mode = internalCodeSuffix ? 'suffix' : (internalCode ? 'manual' : 'auto');
      const allowedFields = await getTemplateIds(type.id);
      const customFields = [];
      for (const { colNumber, field } of customColumns) {
        let value = trimOrNull(values.get(colNumber));
        if (value && allowedFields.has(Number(field.id))) {
          // 关联资产字段：Excel 里填的是目标资产编号，这里换算成资产 ID 再提交。
          if (isRefField(field)) value = await resolveRefCodeValue(db, field, value, rowNumber);
          customFields.push({ fieldId: Number(field.id), value });
        }
      }
      const asset = await createAsset(db, actor, {
        mode,
        prefixId: internalCode ? undefined : prefixId,
        internalCode: internalCode || undefined,
        internalCodeSuffix: internalCodeSuffix || undefined,
        name,
        typeId: type.id,
        statusId: status.id,
        departmentId: department?.id ?? null,
        areaId: area?.id ?? null,
        locationId: location?.id ?? null,
        model: trimOrNull(values.get(headerMap.get('型号'))),
        financeCode: trimOrNull(values.get(headerMap.get('财务编号'))),
        remark: trimOrNull(values.get(headerMap.get('备注'))),
        customFields,
      });
      created.push({
        row: rowNumber,
        internalCode: asset.internalCode,
        name: asset.name,
      });
    } catch (err) {
      errors.push({ row: rowNumber, message: err.message || '导入失败' });
    }
  }
  return { total, success: created.length, failed: errors.length, errors, created };
}

export async function exportAssets(db, filters) {
  const rows = await listAssetsForExport(db, filters);
  const fields = await loadFieldDefinitions(db);
  const assetIds = rows.map((r) => Number(r.id));
  const valueMap = new Map();
  if (assetIds.length) {
    const values = await db('asset_field_values')
      .whereIn('asset_id', assetIds)
      .select('asset_id', 'field_definition_id', 'value_text');
    for (const v of values) {
      const key = `${v.asset_id}:${v.field_definition_id}`;
      valueMap.set(key, v.value_text);
    }
  }
  // 关联资产字段导出时写成编号文本，而不是内部 ID。
  const refFields = fields.filter(isRefField);
  if (refFields.length && assetIds.length) {
    const entries = [];
    for (const assetId of assetIds) {
      for (const field of refFields) {
        entries.push({ assetId, fieldId: Number(field.id), value: valueMap.get(`${assetId}:${field.id}`) });
      }
    }
    const display = await expandRefValues(db, refFields.map((f) => ({
      id: Number(f.id), ref_field_key: f.ref_field_key, ref_asset_type_id: f.ref_asset_type_id,
    })), entries);
    for (const [key, text] of display) valueMap.set(key, text);
  }
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '资产管理系统';
  const sheet = workbook.addWorksheet('资产台账', { views: [{ state: 'frozen', ySplit: 1 }] });
  const headers = [...BASE_HEADERS, ...fields.map((f) => f.label)];
  sheet.addRow(headers);
  styleHeader(sheet.getRow(1));
  sheet.columns = headers.map((header, index) => ({
    header,
    key: `col${index}`,
    width: Math.max(12, Math.min(32, header.length * 2 + 6)),
    style: { numFmt: '@' },
  }));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  for (const row of rows) {
    sheet.addRow([
      excelSafe(row.internal_code),
      excelSafe(row.name),
      excelSafe(row.type_name),
      excelSafe(row.status_name),
      excelSafe(row.department_name),
      excelSafe(row.area_name),
      excelSafe(row.location_name),
      excelSafe(row.model),
      excelSafe(row.finance_code),
      excelSafe(row.remark),
      ...fields.map((f) => excelSafe(valueMap.get(`${row.id}:${f.id}`))),
    ]);
  }
  return { buffer: Buffer.from(await workbook.xlsx.writeBuffer()), count: rows.length };
}
