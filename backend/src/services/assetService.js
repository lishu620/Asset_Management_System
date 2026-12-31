import {
  INTERNAL_CODE_RULE_MESSAGE, badRequest, conflict, dbDate, isValidInternalCode, notFound,
  normalizeInternalCode, parsePagination, toIso, trimOrNull,
} from '../lib/utils.js';
import { isDuplicateError } from '../db/index.js';
import {
  assertAssetType, assertRefExists, assertStatusUsable, getTypeTemplate,
} from './dictionaryService.js';
import { writeLog } from './logService.js';
import { attachPlanMarkers } from './floorPlanService.js';
import { clearReferencesTo, expandRefValues, isRefField, resolveRefValue } from './refFieldService.js';

const SORT_COLUMNS = new Set(['internal_code', 'name', 'finance_code', 'created_at', 'updated_at']);

const assetJoins = (db) => db('assets as a')
  .leftJoin('asset_types as t', 'a.asset_type_id', 't.id')
  .leftJoin('statuses as s', 'a.status_id', 's.id')
  .leftJoin('departments as d', 'a.department_id', 'd.id')
  .leftJoin('areas as ar', 'a.area_id', 'ar.id')
  .leftJoin('locations as l', 'a.location_id', 'l.id')
  .leftJoin('asset_group_members as m', 'm.asset_id', 'a.id')
  .leftJoin('asset_groups as g', 'm.group_id', 'g.id');

const assetSelect = [
  'a.id', 'a.internal_code', 'a.finance_code', 'a.name', 'a.model', 'a.remark',
  'a.asset_type_id', 'a.status_id', 'a.department_id', 'a.area_id', 'a.location_id',
  'a.created_at', 'a.updated_at', 'a.deleted_at',
  't.name as type_name', 't.code as type_code',
  's.name as status_name', 's.color as status_color', 's.is_active as status_is_active',
  'd.name as department_name', 'ar.name as area_name', 'l.name as location_name',
  'l.door_no as location_door_no',
  'g.id as group_id', 'g.name as group_name', 'g.primary_asset_id as group_primary_asset_id',
];

async function resolveDescendantIds(db, table, id) {
  if (id == null || id === '') return null;
  const rootId = Number(id);
  if (!Number.isInteger(rootId) || rootId <= 0) throw badRequest('筛选节点无效');
  const rows = await db(table).select('id', 'parent_id');
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (row.parent_id != null && ids.has(Number(row.parent_id)) && !ids.has(Number(row.id))) {
        ids.add(Number(row.id));
        changed = true;
      }
    }
  }
  return [...ids];
}

export async function applyAssetFilters(query, db, filters = {}) {
  query.whereNull('a.deleted_at');
  if (filters.keyword) {
    const kw = `%${String(filters.keyword).trim()}%`;
    query.where((builder) => {
      builder.where('a.internal_code', 'like', kw)
        .orWhere('a.name', 'like', kw)
        .orWhere('a.finance_code', 'like', kw)
        .orWhere('a.model', 'like', kw);
    });
  }
  if (filters.statusIds?.length) query.whereIn('a.status_id', filters.statusIds);
  if (filters.typeIds?.length) query.whereIn('a.asset_type_id', filters.typeIds);
  if (filters.financeCode) query.where('a.finance_code', filters.financeCode);
  if (filters.groupId) query.where('m.group_id', filters.groupId);
  if (filters.departmentId) {
    const ids = await resolveDescendantIds(db, 'departments', filters.departmentId);
    if (ids) query.whereIn('a.department_id', ids);
  }
  if (filters.areaId) {
    const ids = await resolveDescendantIds(db, 'areas', filters.areaId);
    if (ids) query.whereIn('a.area_id', ids);
  }
  if (filters.locationId) {
    const ids = await resolveDescendantIds(db, 'locations', filters.locationId);
    if (ids) query.whereIn('a.location_id', ids);
  }
  // 注意：Knex 查询构造器是 thenable，直接 return 会在 await 时被执行；
  // 外层必须解构 { q } 后自行链式查询。
  return { q: query };
}

function mapAssetRow(row, customFields = [], coverAttachmentId = null) {
  return {
    id: Number(row.id),
    internalCode: row.internal_code,
    financeCode: row.finance_code,
    name: row.name,
    model: row.model,
    remark: row.remark,
    type: { id: Number(row.asset_type_id), name: row.type_name, code: row.type_code },
    status: {
      id: Number(row.status_id),
      name: row.status_name,
      color: row.status_color,
      isActive: row.status_is_active === true || row.status_is_active === 1,
    },
    department: row.department_id ? { id: Number(row.department_id), name: row.department_name } : null,
    area: row.area_id ? { id: Number(row.area_id), name: row.area_name } : null,
    location: row.location_id ? {
      id: Number(row.location_id),
      name: row.location_name,
      doorNo: row.location_door_no || null,
    } : null,
    group: row.group_id ? {
      id: Number(row.group_id),
      name: row.group_name,
      isPrimary: Number(row.group_primary_asset_id) === Number(row.id),
    } : null,
    customFields,
    coverAttachmentId: coverAttachmentId ? Number(coverAttachmentId) : null,
  };
}

async function loadCustomFieldsForAssets(db, assetIds) {
  const map = new Map();
  if (!assetIds.length) return map;
  const rows = await db('asset_field_values as v')
    .join('field_definitions as f', 'v.field_definition_id', 'f.id')
    .whereIn('v.asset_id', assetIds)
    .select(
      'v.asset_id', 'v.value_text', 'f.id as field_id', 'f.field_key', 'f.label', 'f.data_type',
      'f.ref_asset_type_id', 'f.ref_field_key',
    );
  const fieldRows = [];
  const byAsset = new Map();
  for (const row of rows) {
    const key = Number(row.asset_id);
    if (!byAsset.has(key)) byAsset.set(key, []);
    byAsset.get(key).push(row);
    if (!fieldRows.some((f) => Number(f.id) === Number(row.field_id))) {
      fieldRows.push({
        id: Number(row.field_id),
        label: row.label,
        ref_asset_type_id: row.ref_asset_type_id,
        ref_field_key: row.ref_field_key,
      });
    }
  }
  // 关联字段存的是被引用资产 ID，列表里要展示成编号文本。
  const refFields = fieldRows.filter(isRefField);
  const displayByField = new Map();
  if (refFields.length) {
    const entries = rows
      .filter((row) => refFields.some((f) => Number(f.id) === Number(row.field_id)))
      .map((row) => ({ assetId: Number(row.asset_id), fieldId: Number(row.field_id), value: row.value_text }));
    // 同一字段在不同资产上的值不同：按“资产:字段”一次性展开。
    const perField = new Map(refFields.map((f) => [Number(f.id), []]));
    for (const entry of entries) perField.get(entry.fieldId)?.push(entry);
    for (const field of refFields) {
      const expanded = await expandRefValues(db, [field], perField.get(Number(field.id)));
      for (const [composite, text] of expanded) displayByField.set(composite, text);
    }
  }
  for (const [assetId, list] of byAsset) {
    map.set(assetId, list.map((row) => ({
      fieldId: Number(row.field_id),
      key: row.field_key,
      label: row.label,
      dataType: row.data_type,
      value: displayByField.has(`${assetId}:${row.field_id}`)
        ? displayByField.get(`${assetId}:${row.field_id}`)
        : row.value_text,
    })));
  }
  return map;
}

async function loadCoverPhotos(db, assetIds) {
  const map = new Map();
  if (!assetIds.length) return map;
  const rows = await db('attachments')
    .whereIn('asset_id', assetIds)
    .where({ kind: 'photo' })
    .orderBy('id');
  for (const row of rows) {
    const key = Number(row.asset_id);
    if (!map.has(key)) map.set(key, Number(row.id));
  }
  return map;
}

export async function listAssets(db, rawQuery) {
  const { page, pageSize, offset } = parsePagination(rawQuery);
  const filters = {
    keyword: trimOrNull(rawQuery.keyword),
    statusIds: rawQuery.statusIds,
    typeIds: rawQuery.typeIds,
    departmentId: rawQuery.departmentId,
    areaId: rawQuery.areaId,
    locationId: rawQuery.locationId,
    financeCode: trimOrNull(rawQuery.financeCode),
    groupId: rawQuery.groupId,
  };
  const { q: countQ } = await applyAssetFilters(assetJoins(db), db, filters);
  const countRow = await countQ.count({ c: 'a.id' }).first();
  const total = Number(countRow?.c || 0);

  const sortBy = SORT_COLUMNS.has(rawQuery.sortBy) ? rawQuery.sortBy : 'internal_code';
  const sortOrder = String(rawQuery.sortOrder).toLowerCase() === 'desc' ? 'desc' : 'asc';
  const { q: baseQ } = await applyAssetFilters(assetJoins(db), db, filters);
  let q = baseQ.select(assetSelect)
    .orderBy(`a.${sortBy}`, sortOrder)
    .orderBy('a.id', 'asc')
    .limit(pageSize)
    .offset(offset);
  const rows = await q;
  const ids = rows.map((r) => Number(r.id));
  const [customMap, coverMap] = await Promise.all([
    loadCustomFieldsForAssets(db, ids),
    loadCoverPhotos(db, ids),
  ]);
  const items = rows.map((row) => mapAssetRow(row, customMap.get(Number(row.id)) || [], coverMap.get(Number(row.id))));
  await attachPlanMarkers(db, items);
  return {
    items,
    total,
    page,
    pageSize,
  };
}

export async function loadRawAsset(db, id, { includeDeleted = false } = {}) {
  const q = assetJoins(db).where('a.id', id);
  if (!includeDeleted) q.whereNull('a.deleted_at');
  const row = await q.select(assetSelect).first();
  return row || null;
}

export async function loadGroupInfo(db, groupId) {
  if (!groupId) return null;
  const row = await db('asset_groups as g')
    .leftJoin('departments as d', 'g.department_id', 'd.id')
    .leftJoin('areas as ar', 'g.area_id', 'ar.id')
    .leftJoin('locations as l', 'g.location_id', 'l.id')
    .where('g.id', groupId)
    .select(
      'g.*', 'd.name as department_name', 'ar.name as area_name', 'l.name as location_name',
      'l.door_no as location_door_no',
    )
    .first();
  if (!row) return null;
  const members = await db('asset_group_members as m')
    .join('assets as a', 'm.asset_id', 'a.id')
    .join('asset_types as t', 'a.asset_type_id', 't.id')
    .join('statuses as s', 'a.status_id', 's.id')
    .where('m.group_id', groupId)
    .whereNull('a.deleted_at')
    .orderBy([{ column: 'm.id' }])
    .select(
      'a.id', 'a.internal_code', 'a.name',
      't.name as type_name', 's.name as status_name', 's.color as status_color',
    );
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description,
    department: row.department_id ? { id: Number(row.department_id), name: row.department_name } : null,
    area: row.area_id ? { id: Number(row.area_id), name: row.area_name } : null,
    location: row.location_id ? {
      id: Number(row.location_id),
      name: row.location_name,
      doorNo: row.location_door_no || null,
    } : null,
    primaryAssetId: row.primary_asset_id == null ? null : Number(row.primary_asset_id),
    members: members.map((mem) => ({
      id: Number(mem.id),
      internalCode: mem.internal_code,
      name: mem.name,
      type: mem.type_name,
      status: { name: mem.status_name, color: mem.status_color },
      isPrimary: Number(mem.id) === Number(row.primary_asset_id),
    })),
  };
}

export async function getAssetDetail(db, id, { includeDeleted = false } = {}) {
  const row = await loadRawAsset(db, id, { includeDeleted });
  if (!row) throw notFound('资产不存在');
  const [template, valueRows, photos, group] = await Promise.all([
    getTypeTemplate(db, row.asset_type_id).catch(() => []),
    db('asset_field_values').where({ asset_id: id }),
    db('attachments').where({ asset_id: id, kind: 'photo' }).orderBy('id'),
    row.group_id ? loadGroupInfo(db, row.group_id) : null,
  ]);
  const valueMap = new Map(valueRows.map((v) => [Number(v.field_definition_id), v.value_text]));
  // 关联字段存被引用资产 ID，详情里换算成编号文本展示。
  const refFields = template.filter(isRefField);
  const displayMap = refFields.length
    ? await expandRefValues(db, refFields, refFields.map((field) => ({
      assetId: Number(id), fieldId: Number(field.id), value: valueMap.get(Number(field.id)),
    })))
    : new Map();
  const asset = mapAssetRow(row, [], photos.length ? Number(photos[0].id) : null);
  await attachPlanMarkers(db, [asset]);
  return {
    ...asset,
    customFields: template.map((field) => ({
      fieldId: field.id,
      key: field.key,
      label: field.label,
      dataType: field.dataType,
      options: field.options,
      required: Boolean(field.required),
      showInList: Boolean(field.showInList),
      refAssetTypeId: field.refAssetTypeId ?? null,
      refFieldKey: field.refFieldKey ?? null,
      // 关联字段额外返回原始 ID，编辑表单用它回显已选项。
      refIds: isRefField(field) ? String(valueMap.get(Number(field.id)) || '') : undefined,
      value: displayMap.get(`${id}:${field.id}`) ?? (isRefField(field) ? null : (valueMap.get(Number(field.id)) ?? null)),
    })),
    photos: photos.map((p) => ({
      id: Number(p.id),
      fileName: p.file_name,
      contentType: p.content_type,
      size: Number(p.size),
      url: `/api/public/attachments/${p.id}/content`,
    })),
    group: group ? {
      ...group,
      isPrimary: Number(group.primaryAssetId) === Number(id),
    } : null,
  };
}

function normalizeCustomFieldInput(customFields) {
  if (customFields === undefined) return null;
  if (customFields === null) return new Map();
  if (!Array.isArray(customFields)) throw badRequest('扩展字段格式不正确');
  const map = new Map();
  for (const item of customFields) {
    const fieldId = Number(item?.fieldId ?? item?.id);
    if (!Number.isInteger(fieldId) || fieldId <= 0) throw badRequest('扩展字段 ID 无效');
    if (map.has(fieldId)) throw badRequest('扩展字段不能重复提交');
    let value = item.value;
    if (Array.isArray(value)) value = value.join(',');
    map.set(fieldId, value == null ? '' : String(value));
  }
  return map;
}

function validateFieldValue(field, rawValue) {
  const value = rawValue == null ? '' : String(rawValue).trim();
  if (!value) return null;
  if (field.dataType === 'number' && !/^-?\d+(\.\d+)?$/.test(value)) {
    throw badRequest(`扩展字段“${field.label}”必须是数字`);
  }
  if (field.dataType === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())) {
      throw badRequest(`扩展字段“${field.label}”日期格式应为 YYYY-MM-DD`);
    }
  }
  if (field.dataType === 'select' && !field.options.includes(value)) {
    throw badRequest(`扩展字段“${field.label}”的选项无效`);
  }
  if (field.dataType === 'attachment' && !/^\d+(,\d+)*$/.test(value)) {
    throw badRequest(`扩展字段“${field.label}”应填写附件 ID（多个用英文逗号分隔）`);
  }
  const maxLen = field.dataType === 'textarea' ? 5000 : 1000;
  if (value.length > maxLen) throw badRequest(`扩展字段“${field.label}”最长 ${maxLen} 个字符`);
  return value;
}

async function prepareFieldValues(db, typeId, providedMap, existingMap) {
  const template = await getTypeTemplate(db, typeId);
  const allowed = new Map(template.map((f) => [Number(f.id), f]));
  if (providedMap) {
    for (const fieldId of providedMap.keys()) {
      if (!allowed.has(fieldId)) throw badRequest(`扩展字段 ${fieldId} 不属于当前资产类型的字段模板`);
    }
  }
  const entries = [];
  for (const field of template) {
    const has = providedMap ? providedMap.has(Number(field.id)) : false;
    const oldValue = existingMap.get(Number(field.id)) ?? null;
    const raw = has ? providedMap.get(Number(field.id)) : oldValue;
    let value;
    if (isRefField(field)) {
      // 关联字段：提交的是被引用资产 ID（逗号分隔），校验目标类型后存原样的 ID 集合。
      const resolved = await resolveRefValue(db, field, raw);
      value = resolved.value;
    } else {
      value = validateFieldValue(field, raw);
    }
    if (!value && field.required) throw badRequest(`扩展字段“${field.label}”为必填项`);
    entries.push({ field, value, oldValue: oldValue || null, provided: has });
  }
  return entries;
}

async function syncFieldValues(trx, assetId, entries, existingMap) {
  const changes = [];
  for (const entry of entries) {
    const { field, value, oldValue } = entry;
    if ((value || null) === (oldValue || null)) continue;
    const existing = await trx('asset_field_values')
      .where({ asset_id: assetId, field_definition_id: field.id })
      .first();
    if (!value) {
      if (existing) await trx('asset_field_values').where({ id: existing.id }).delete();
    } else if (existing) {
      await trx('asset_field_values').where({ id: existing.id }).update({ value_text: value });
    } else {
      await trx('asset_field_values').insert({
        asset_id: assetId,
        field_definition_id: field.id,
        value_text: value,
      });
    }
    changes.push({ field: `field_${field.id}`, label: field.label, before: oldValue || null, after: value || null });
  }
  return changes;
}

export async function generateInternalCode(trx, prefixId) {
  const pid = Number(prefixId);
  if (!Number.isInteger(pid) || pid <= 0) throw badRequest('请选择编号前缀');
  const q = trx('prefixes').where({ id: pid });
  if (trx.client.config.client !== 'better-sqlite3') q.forUpdate();
  const prefix = await q.first();
  if (!prefix) throw badRequest('编号前缀不存在');
  if (!(prefix.is_active === true || prefix.is_active === 1)) throw badRequest('该编号前缀已停用');
  let seq = Number(prefix.next_seq);
  let code = null;
  for (let i = 0; i < 10000; i += 1) {
    const candidate = `${prefix.prefix}${String(seq).padStart(Number(prefix.pad_width), '0')}`;
    const exists = await trx('assets')
      .where({ internal_code: candidate })
      .whereNull('deleted_at')
      .first('id');
    if (!exists) { code = candidate; break; }
    seq += 1;
  }
  if (!code) throw conflict('编号生成失败，请检查前缀流水号设置', 'CODE_GENERATION_FAILED');
  await trx('prefixes').where({ id: pid }).update({ next_seq: seq + 1, updated_at: dbDate() });
  return code;
}

async function resolveRefRow(db, table, value, currentId, currentName, label) {
  if (value === undefined) return { id: currentId ?? null, name: currentName ?? null };
  if (value === null || value === '' || value === 0) return { id: null, name: null };
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`${label}无效`);
  const row = await assertRefExists(db, table, id, label);
  return { id: Number(row.id), name: row.name };
}

async function assertLocationInArea(db, locationId, areaId) {
  if (!locationId) return;
  const location = await db('locations').where({ id: locationId }).first();
  if (!location) throw badRequest('位置不存在');
  if (location.area_id == null) throw badRequest('该位置尚未归属区域，请先在基础配置中维护');
  if (areaId == null) throw badRequest('选择位置前请先选择区域');
  if (Number(location.area_id) !== Number(areaId)) {
    throw badRequest(`位置“${location.name}”不属于所选区域`);
  }
}

export async function generateSuffixCode(trx, prefixId, suffix) {
  const pid = Number(prefixId);
  if (!Number.isInteger(pid) || pid <= 0) throw badRequest('请选择编号前缀');
  const rawSuffix = String(suffix ?? '').trim();
  if (!/^\d{1,10}$/.test(rawSuffix)) throw badRequest('编号后缀只能是 1-10 位数字');
  const q = trx('prefixes').where({ id: pid });
  if (trx.client.config.client !== 'better-sqlite3') q.forUpdate();
  const prefix = await q.first();
  if (!prefix) throw badRequest('编号前缀不存在');
  if (!(prefix.is_active === true || prefix.is_active === 1)) throw badRequest('该编号前缀已停用');
  const padded = rawSuffix.padStart(Number(prefix.pad_width), '0');
  const code = `${prefix.prefix}${padded}`;
  // 内部编号允许重复（旧账存在同号资产），因此只把流水号推进到位，不因重号拒绝。
  const numeric = Number(rawSuffix);
  if (Number.isFinite(numeric) && numeric >= Number(prefix.next_seq)) {
    await trx('prefixes').where({ id: pid }).update({ next_seq: numeric + 1, updated_at: dbDate() });
  }
  return code;
}

async function bindPendingPhotos(trx, photoIds, assetId, actor) {
  if (!photoIds?.length) return [];
  const rows = await trx('attachments').whereIn('id', photoIds);
  if (rows.length !== photoIds.length) throw badRequest('部分照片不存在');
  for (const row of rows) {
    if (row.asset_id != null) throw badRequest('部分照片已绑定到其他资产');
    if (Number(row.uploaded_by) !== Number(actor.id)) throw badRequest('只能绑定自己上传的照片');
    if (row.kind !== 'photo') throw badRequest('只能绑定照片类型的附件');
  }
  await trx('attachments').whereIn('id', photoIds).update({ asset_id: assetId });
  for (const row of rows) {
    await writeLog(trx, {
      assetId, actorId: actor.id, actorName: actor.displayName,
      action: 'ATTACH_ADD', changes: { fileName: row.file_name, attachmentId: Number(row.id) },
    });
  }
  return rows.map((r) => Number(r.id));
}

export async function createAsset(db, actor, input) {
  const clientRequestId = trimOrNull(input.clientRequestId);
  if (clientRequestId) {
    const existing = await db('assets')
      .where({ client_request_id: clientRequestId })
      .first('id');
    if (existing) return getAssetDetail(db, Number(existing.id), { includeDeleted: true });
  }

  let assetId;
  try {
    assetId = await db.transaction(async (trx) => {
      if (clientRequestId) {
        const existing = await trx('assets')
          .where({ client_request_id: clientRequestId })
          .first('id');
        if (existing) return Number(existing.id);
      }
      const type = await assertAssetType(trx, Number(input.typeId), { requireActive: true });
      const status = await assertStatusUsable(trx, Number(input.statusId));
      const department = await resolveRefRow(trx, 'departments', input.departmentId ?? null, null, null, '部门');
      const area = await resolveRefRow(trx, 'areas', input.areaId ?? null, null, null, '区域');
      const location = await resolveRefRow(trx, 'locations', input.locationId ?? null, null, null, '位置');
      await assertLocationInArea(trx, location.id, area.id);
      const providedMap = normalizeCustomFieldInput(input.customFields ?? []);
      const entries = await prepareFieldValues(trx, type.id, providedMap, new Map());

      let code;
      if (input.mode === 'manual') {
        code = normalizeInternalCode(input.internalCode);
        // 内部编号不再强制唯一：旧账中存在同号记录，允许重复录入。
        if (!isValidInternalCode(code)) {
          throw badRequest(INTERNAL_CODE_RULE_MESSAGE);
        }
      } else if (input.mode === 'suffix') {
        code = await generateSuffixCode(trx, input.prefixId, input.internalCodeSuffix);
      } else {
        code = await generateInternalCode(trx, input.prefixId);
      }

      const [insertedId] = await trx('assets').insert({
        internal_code: code,
        client_request_id: clientRequestId,
        finance_code: normalizeFinance(input.financeCode),
        name: String(input.name).trim(),
        asset_type_id: type.id,
        status_id: status.id,
        department_id: department.id,
        area_id: area.id,
        location_id: location.id,
        model: trimOrNull(input.model),
        remark: trimOrNull(input.remark),
        created_by: actor.id,
        updated_by: actor.id,
        updated_at: dbDate(),
      });
      const id = Number(insertedId);
      for (const entry of entries) {
        if (entry.value) {
          await trx('asset_field_values').insert({
            asset_id: id,
            field_definition_id: entry.field.id,
            value_text: entry.value,
          });
        }
      }
      if (input.photoAttachmentIds?.length) {
        const uniqueIds = [...new Set(input.photoAttachmentIds.map(Number).filter(Boolean))];
        await bindPendingPhotos(trx, uniqueIds, id, actor);
      }
      await writeLog(trx, {
        assetId: id,
        actorId: actor.id,
        actorName: actor.displayName,
        action: 'CREATE',
        changes: {
          internalCode: code,
          name: String(input.name).trim(),
          type: type.name,
          status: status.name,
          department: department.name,
          area: area.name,
          location: location.name,
        },
      });
      return id;
    });
  } catch (err) {
    if (clientRequestId && isDuplicateError(err)) {
      const existing = await db('assets').where({ client_request_id: clientRequestId }).first('id');
      if (existing) return getAssetDetail(db, Number(existing.id), { includeDeleted: true });
    }
    throw err;
  }
  return getAssetDetail(db, assetId, { includeDeleted: true });
}

function normalizeFinance(value) {
  return trimOrNull(value);
}

export async function updateAsset(db, actor, id, input) {
  await db.transaction(async (trx) => {
    const current = await loadRawAsset(trx, id);
    if (!current) throw notFound('资产不存在');

    let type = null;
    if (input.typeId !== undefined) {
      const requireActive = Number(input.typeId) !== Number(current.asset_type_id);
      type = await assertAssetType(trx, Number(input.typeId), { requireActive });
    }
    const typeId = type ? type.id : current.asset_type_id;

    let statusId = current.status_id;
    let statusRow = null;
    if (input.statusId !== undefined && Number(input.statusId) !== Number(current.status_id)) {
      statusRow = await assertStatusUsable(trx, Number(input.statusId));
      statusId = statusRow.id;
    }

    const department = await resolveRefRow(trx, 'departments', input.departmentId, current.department_id, current.department_name, '部门');
    const area = await resolveRefRow(trx, 'areas', input.areaId, current.area_id, current.area_name, '区域');
    let location = await resolveRefRow(trx, 'locations', input.locationId, current.location_id, current.location_name, '位置');
    const areaChanged = input.areaId !== undefined
      && Number(area.id || 0) !== Number(current.area_id || 0);
    if (input.locationId === undefined && areaChanged) {
      // 区域变更但未同时指定位置时，清空旧位置，避免跨区域错位
      location = { id: null, name: null };
    }
    if (input.areaId !== undefined || input.locationId !== undefined) {
      await assertLocationInArea(trx, location.id, area.id);
    }

    const name = input.name !== undefined ? String(input.name).trim() : current.name;
    if (!name) throw badRequest('资产名称不能为空');
    const financeCode = input.financeCode !== undefined ? normalizeFinance(input.financeCode) : current.finance_code;
    const model = input.model !== undefined ? trimOrNull(input.model) : current.model;
    const remark = input.remark !== undefined ? trimOrNull(input.remark) : current.remark;

    // 内部编号允许修改（历史账目存在编号变更）：沿用同一套字符规则并统一大写。
    let internalCode = current.internal_code;
    if (input.internalCode !== undefined) {
      internalCode = normalizeInternalCode(input.internalCode);
      if (!isValidInternalCode(internalCode)) throw badRequest(INTERNAL_CODE_RULE_MESSAGE);
    }

    const existingRows = await trx('asset_field_values').where({ asset_id: id });
    const existingMap = new Map(existingRows.map((r) => [Number(r.field_definition_id), r.value_text]));
    const providedMap = normalizeCustomFieldInput(input.customFields);
    const entries = await prepareFieldValues(trx, typeId, providedMap, existingMap);

    const changes = [];
    const addChange = (field, label, before, after) => {
      if (String(before ?? '') !== String(after ?? '')) {
        changes.push({ field, label, before: before ?? null, after: after ?? null });
      }
    };
    addChange('internalCode', '内部编号', current.internal_code, internalCode);
    addChange('name', '资产名称', current.name, name);
    addChange('financeCode', '财务编号', current.finance_code, financeCode);
    addChange('model', '型号', current.model, model);
    addChange('remark', '备注', current.remark, remark);
    if (type) addChange('type', '资产类型', current.type_name, type.name);
    addChange('department', '部门', current.department_name, department.name);
    addChange('area', '区域', current.area_name, area.name);
    addChange('location', '位置', current.location_name, location.name);

    await trx('assets').where({ id }).update({
      internal_code: internalCode,
      name,
      finance_code: financeCode,
      asset_type_id: typeId,
      status_id: statusId,
      department_id: department.id,
      area_id: area.id,
      location_id: location.id,
      model,
      remark,
      updated_by: actor.id,
      updated_at: dbDate(),
    });
    const fieldChanges = await syncFieldValues(trx, id, entries, existingMap);
    changes.push(...fieldChanges);

    if (changes.length) {
      await writeLog(trx, {
        assetId: id, actorId: actor.id, actorName: actor.displayName, action: 'UPDATE', changes: { fields: changes },
      });
    }
    if (statusRow) {
      await writeLog(trx, {
        assetId: id,
        actorId: actor.id,
        actorName: actor.displayName,
        action: 'STATUS_CHANGE',
        changes: {
          from: { id: Number(current.status_id), name: current.status_name },
          to: { id: Number(statusRow.id), name: statusRow.name },
        },
      });
    }
  });
  return getAssetDetail(db, id);
}

export async function bulkUpdateAssets(db, actor, input) {
  const ids = [...new Set((input.ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw badRequest('请选择要修改的资产');
  if (ids.length > 500) throw badRequest('单次最多批量修改 500 台资产');
  const hasDept = Object.prototype.hasOwnProperty.call(input, 'departmentId');
  const hasArea = Object.prototype.hasOwnProperty.call(input, 'areaId');
  const hasLoc = Object.prototype.hasOwnProperty.call(input, 'locationId');
  const hasStatus = input.statusId !== undefined && input.statusId !== null;
  if (!hasDept && !hasArea && !hasLoc && !hasStatus) throw badRequest('请至少选择一项要修改的内容');

  let updated = 0;
  await db.transaction(async (trx) => {
    const rows = await trx('assets as a')
      .join('statuses as s', 'a.status_id', 's.id')
      .leftJoin('departments as d', 'a.department_id', 'd.id')
      .leftJoin('areas as ar', 'a.area_id', 'ar.id')
      .leftJoin('locations as l', 'a.location_id', 'l.id')
      .whereIn('a.id', ids)
      .whereNull('a.deleted_at')
      .select(
        'a.id', 'a.status_id', 'a.department_id', 'a.area_id', 'a.location_id',
        's.name as status_name', 'd.name as department_name',
        'ar.name as area_name', 'l.name as location_name',
      );
    if (rows.length !== ids.length) throw badRequest('部分资产不存在或已删除，请刷新后重试');

    let department = null;
    let area = null;
    let location = null;
    let status = null;
    if (hasDept) department = await resolveRefRow(trx, 'departments', input.departmentId, null, null, '部门');
    if (hasArea) area = await resolveRefRow(trx, 'areas', input.areaId, null, null, '区域');
    if (hasLoc) location = await resolveRefRow(trx, 'locations', input.locationId, null, null, '位置');
    if (hasStatus) status = await assertStatusUsable(trx, Number(input.statusId));

    let effectiveArea = area;
    let effectiveHasArea = hasArea;
    let effectiveHasLoc = hasLoc;
    if (hasLoc && location.id) {
      const locationRow = await trx('locations').where({ id: location.id }).first();
      if (!locationRow) throw badRequest('位置不存在');
      if (locationRow.area_id == null) throw badRequest('该位置尚未归属区域，请先在基础配置中维护');
      if (hasArea) {
        if (!area.id) throw badRequest('选择位置时不能清空区域');
        if (Number(area.id) !== Number(locationRow.area_id)) throw badRequest('所选位置不属于所选区域');
      } else {
        effectiveArea = await resolveRefRow(trx, 'areas', locationRow.area_id, null, null, '区域');
        effectiveHasArea = true;
      }
    }
    if (effectiveHasArea && effectiveArea?.id == null && effectiveHasLoc && location?.id) {
      throw badRequest('选择位置前请先选择区域');
    }

    for (const row of rows) {
      const patch = { updated_by: actor.id, updated_at: dbDate() };
      const changes = [];
      if (hasDept && Number(row.department_id || 0) !== Number(department.id || 0)) {
        patch.department_id = department.id;
        changes.push({ field: 'department', label: '部门', before: row.department_name || null, after: department.name || null });
      }
      if (effectiveHasArea && Number(row.area_id || 0) !== Number(effectiveArea.id || 0)) {
        patch.area_id = effectiveArea.id;
        changes.push({ field: 'area', label: '区域', before: row.area_name || null, after: effectiveArea.name || null });
      }
      if (hasLoc) {
        if (Number(row.location_id || 0) !== Number(location.id || 0)) {
          patch.location_id = location.id;
          changes.push({ field: 'location', label: '位置', before: row.location_name || null, after: location.name || null });
        }
      } else if (effectiveHasArea && row.location_id
        && (Number(row.area_id || 0) !== Number(effectiveArea.id || 0) || !effectiveArea.id)) {
        // 仅改区域时，原位置必然属于旧区域，清空以避免跨区域错位
        patch.location_id = null;
        changes.push({ field: 'location', label: '位置', before: row.location_name || null, after: null });
      }
      const statusChanged = hasStatus && Number(row.status_id) !== Number(status.id);
      if (statusChanged) {
        patch.status_id = status.id;
      }
      await trx('assets').where({ id: row.id }).update(patch);
      if (changes.length) {
        await writeLog(trx, {
          assetId: row.id, actorId: actor.id, actorName: actor.displayName, action: 'UPDATE', changes: { fields: changes },
        });
      }
      if (statusChanged) {
        await writeLog(trx, {
          assetId: row.id,
          actorId: actor.id,
          actorName: actor.displayName,
          action: 'STATUS_CHANGE',
          changes: {
            from: { id: Number(row.status_id), name: row.status_name },
            to: { id: Number(status.id), name: status.name },
          },
        });
      }
      updated += 1;
    }
  });
  return { updated };
}

export async function deleteAsset(db, actor, id) {
  await db.transaction(async (trx) => {
    const current = await loadRawAsset(trx, id);
    if (!current) throw notFound('资产不存在');
    const membership = await trx('asset_group_members as m')
      .join('asset_groups as g', 'm.group_id', 'g.id')
      .where('m.asset_id', id)
      .select('m.group_id', 'g.name as group_name', 'g.primary_asset_id')
      .first();
    const suffix = `__DEL_${id}`;
    const archivedCode = `${String(current.internal_code).slice(0, Math.max(0, 64 - suffix.length))}${suffix}`;
    await trx('assets').where({ id }).update({
      internal_code: archivedCode,
      deleted_internal_code: current.internal_code,
      deleted_at: dbDate(),
      deleted_by: actor.id,
      updated_by: actor.id,
      updated_at: dbDate(),
    });
    // 其它资产的“关联资产”扩展字段若指向这台资产，一并清空，避免留下悬空引用。
    await clearReferencesTo(trx, id);
    if (membership) {
      await trx('asset_group_members').where({ asset_id: id }).delete();
      if (Number(membership.primary_asset_id) === Number(id)) {
        await trx('asset_groups').where({ id: membership.group_id }).update({
          primary_asset_id: null, updated_at: dbDate(),
        });
      }
      await writeLog(trx, {
        assetId: id,
        actorId: actor.id,
        actorName: actor.displayName,
        action: 'GROUP_CHANGE',
        changes: { operation: 'RELEASED_ON_DELETE', groupId: Number(membership.group_id), groupName: membership.group_name },
      });
    }
    await writeLog(trx, {
      assetId: id,
      actorId: actor.id,
      actorName: actor.displayName,
      action: 'DELETE',
      changes: { internalCode: current.internal_code, name: current.name },
    });
  });
  return { deleted: true };
}

export async function listFinanceGroups(db, rawQuery) {
  const { page, pageSize, offset } = parsePagination(rawQuery, { defaultPageSize: 20 });
  const keyword = trimOrNull(rawQuery.keyword);
  const base = db('assets')
    .whereNull('deleted_at')
    .whereNotNull('finance_code')
    .whereNot('finance_code', '');
  if (keyword) base.where('finance_code', 'like', `%${keyword}%`);
  const countRow = await base.clone().countDistinct({ c: 'finance_code' }).first();
  const total = Number(countRow?.c || 0);
  const groups = await base.clone()
    .select('finance_code')
    .count({ c: 'id' })
    .min({ first_id: 'id' })
    .groupBy('finance_code')
    .orderBy('finance_code', 'asc')
    .limit(pageSize)
    .offset(offset);
  const codes = groups.map((g) => g.finance_code);
  let assetMap = new Map();
  if (codes.length) {
    const rows = await assetJoins(db)
      .whereIn('a.finance_code', codes)
      .whereNull('a.deleted_at')
      .select(
        'a.id', 'a.internal_code', 'a.name', 'a.finance_code', 'a.model',
        't.name as type_name',
        's.name as status_name', 's.color as status_color',
        'd.name as department_name',
      )
      .orderBy('a.internal_code');
    assetMap = rows.reduce((map, row) => {
      if (!map.has(row.finance_code)) map.set(row.finance_code, []);
      map.get(row.finance_code).push({
        id: Number(row.id),
        internalCode: row.internal_code,
        name: row.name,
        model: row.model,
        type: row.type_name,
        status: { name: row.status_name, color: row.status_color },
        department: row.department_name || null,
      });
      return map;
    }, new Map());
  }
  return {
    items: groups.map((g) => ({
      financeCode: g.finance_code,
      count: Number(g.c),
      assets: assetMap.get(g.finance_code) || [],
    })),
    total,
    page,
    pageSize,
  };
}

export async function listAssetsForExport(db, filters = {}) {
  const { q } = await applyAssetFilters(assetJoins(db), db, filters);
  return q.select(assetSelect)
    .orderBy([{ column: 'a.internal_code', order: 'asc' }, { column: 'a.id', order: 'asc' }])
    .limit(20000);
}

export { mapAssetRow, assetJoins, assetSelect };
