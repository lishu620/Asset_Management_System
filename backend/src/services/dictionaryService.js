import crypto from 'node:crypto';
import {
  ApiError, badRequest, conflict, notFound, trimOrNull, asBool, dbDate,
} from '../lib/utils.js';

const TREE_TABLES = {
  departments: { label: '部门', assetColumn: 'department_id', groupColumn: 'department_id' },
  areas: { label: '区域', assetColumn: 'area_id', groupColumn: 'area_id' },
  locations: { label: '位置', assetColumn: 'location_id', groupColumn: 'location_id' },
};

function treeMeta(table) {
  const meta = TREE_TABLES[table];
  if (!meta) throw badRequest('不支持的字典类型');
  return meta;
}

function mapStatus(row, assetCount) {
  return {
    id: Number(row.id),
    name: row.name,
    color: row.color,
    sortOrder: Number(row.sort_order),
    isActive: asBool(row.is_active),
    assetCount: assetCount === undefined ? undefined : Number(assetCount),
  };
}

function mapField(row) {
  let options = [];
  if (row.options_json) {
    try {
      const parsed = JSON.parse(row.options_json);
      if (Array.isArray(parsed)) options = parsed;
    } catch {
      options = [];
    }
  }
  return {
    id: Number(row.id),
    key: row.field_key,
    label: row.label,
    dataType: row.data_type,
    options,
    isActive: asBool(row.is_active),
    required: row.required === undefined ? undefined : asBool(row.required),
    showInList: row.show_in_list === undefined ? undefined : asBool(row.show_in_list),
    sortOrder: row.t_sort_order !== undefined ? Number(row.t_sort_order) : undefined,
  };
}

export async function listStatuses(db, { withCounts = false } = {}) {
  const statuses = await db('statuses').orderBy([{ column: 'sort_order' }, { column: 'id' }]);
  if (!withCounts) return statuses.map((row) => mapStatus(row));
  const counts = await db('assets')
    .select('status_id')
    .count({ c: '*' })
    .groupBy('status_id');
  const countMap = new Map(counts.map((r) => [Number(r.status_id), Number(r.c)]));
  return statuses.map((row) => mapStatus(row, countMap.get(Number(row.id)) || 0));
}

export async function createStatus(db, input) {
  const name = String(input.name || '').trim();
  if (!name) throw badRequest('状态名称不能为空');
  const exists = await db('statuses').whereRaw('LOWER(name) = ?', [name.toLowerCase()]).first();
  if (exists) throw conflict('状态名称已存在', 'STATUS_EXISTS');
  const [id] = await db('statuses').insert({
    name,
    color: input.color || '#409EFF',
    sort_order: input.sortOrder ?? 0,
    is_active: input.isActive ?? true,
  });
  const row = await db('statuses').where({ id }).first();
  return mapStatus(row);
}

export async function updateStatus(db, id, input) {
  const existing = await db('statuses').where({ id }).first();
  if (!existing) throw notFound('状态不存在');
  const patch = { updated_at: dbDate() };
  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (!name) throw badRequest('状态名称不能为空');
    const dup = await db('statuses')
      .whereRaw('LOWER(name) = ?', [name.toLowerCase()])
      .whereNot('id', id)
      .first();
    if (dup) throw conflict('状态名称已存在', 'STATUS_EXISTS');
    patch.name = name;
  }
  if (input.color !== undefined) patch.color = input.color;
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  await db('statuses').where({ id }).update(patch);
  return mapStatus(await db('statuses').where({ id }).first());
}

export async function deleteStatus(db, id) {
  const existing = await db('statuses').where({ id }).first();
  if (!existing) throw notFound('状态不存在');
  const used = await db('assets').where({ status_id: id }).count({ c: '*' }).first();
  if (Number(used.c) > 0) {
    throw conflict(
      `该状态已被 ${used.c} 台资产使用（含已软删除资产），不能删除。可先将其“停用”，停用后不会再出现在新建/编辑选项中。`,
      'STATUS_IN_USE',
      { assetCount: Number(used.c) },
    );
  }
  await db('statuses').where({ id }).delete();
  return { deleted: true };
}

function normalizeDoorNo(value) {
  const text = value == null ? '' : String(value).trim();
  return text || null;
}

export async function listNodes(db, table) {
  treeMeta(table);
  const rows = await db(table).orderBy([{ column: 'sort_order' }, { column: 'id' }]);
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    parentId: r.parent_id == null ? null : Number(r.parent_id),
    areaId: table === 'locations' && r.area_id != null ? Number(r.area_id) : null,
    doorNo: table === 'locations' ? normalizeDoorNo(r.door_no) : null,
    sortOrder: Number(r.sort_order),
  }));
}

// 在资产表单里直接维护某个位置的平面图标注（新建含标注的位置时用）。
export async function placePlanMarkers(db, actor, markers, locationId, areaId) {
  const { addMarker, updateMarker } = await import('./floorPlanService.js');
  const saved = [];
  for (const marker of markers || []) {
    const plan = await db('floor_plans').where({ id: Number(marker.id) }).first('id', 'area_id');
    if (!plan || Number(plan.area_id) !== Number(areaId)) {
      throw badRequest('标注所属平面图不存在或与位置区域不一致');
    }
    const existing = await db('floor_plan_markers')
      .where({ floor_plan_id: plan.id, location_id: locationId })
      .first('id');
    if (existing) {
      saved.push(await updateMarker(db, plan.id, existing.id, { x: marker.x, y: marker.y, ...(marker.label ? { label: marker.label } : {}) }));
    } else {
      saved.push(await addMarker(db, actor, plan.id, {
        x: marker.x, y: marker.y, label: marker.label, locationId,
      }));
    }
  }
  return saved;
}

async function ensureArea(db, areaId) {
  const id = Number(areaId);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('位置必须归属一个区域');
  const area = await db('areas').where({ id }).first();
  if (!area) throw badRequest('所属区域不存在');
  return id;
}

async function ensureUniqueLocationName(db, name, areaId, selfId = null) {
  const q = db('locations')
    .whereRaw('LOWER(name) = ?', [name.toLowerCase()])
    .where({ area_id: areaId });
  if (selfId) q.whereNot('id', selfId);
  const dup = await q.first();
  if (dup) throw conflict('该区域下已存在同名位置', 'NODE_EXISTS');
}

async function ensureParent(db, table, parentId, selfId = null) {
  if (parentId == null) return null;
  const pid = Number(parentId);
  if (!Number.isInteger(pid) || pid <= 0) throw badRequest('上级节点无效');
  if (selfId && pid === Number(selfId)) throw badRequest('上级节点不能是自身');
  const parent = await db(table).where({ id: pid }).first();
  if (!parent) throw badRequest('上级节点不存在');
  if (selfId) {
    let cursor = parent;
    const seen = new Set();
    while (cursor) {
      if (Number(cursor.id) === Number(selfId)) throw badRequest('不能将节点移动到自己的下级');
      if (cursor.parent_id == null || seen.has(Number(cursor.parent_id))) break;
      seen.add(Number(cursor.id));
      cursor = await db(table).where({ id: cursor.parent_id }).first();
    }
  }
  return pid;
}

async function ensureUniqueSiblingName(db, table, name, parentId, selfId = null) {
  const q = db(table).whereRaw('LOWER(name) = ?', [name.toLowerCase()]);
  if (parentId == null) q.whereNull('parent_id');
  else q.where('parent_id', parentId);
  if (selfId) q.whereNot('id', selfId);
  const dup = await q.first();
  if (dup) throw conflict('同级下已存在同名节点', 'NODE_EXISTS');
}

export async function createNode(db, table, input) {
  const meta = treeMeta(table);
  const name = String(input.name || '').trim();
  if (!name) throw badRequest(`${meta.label}名称不能为空`);
  if (table === 'locations') {
    const areaId = await ensureArea(db, input.areaId);
    await ensureUniqueLocationName(db, name, areaId);
    const doorNo = normalizeDoorNo(input.doorNo);
    const [id] = await db(table).insert({
      name,
      parent_id: null,
      area_id: areaId,
      door_no: doorNo,
      sort_order: input.sortOrder ?? 0,
    });
    const row = await db(table).where({ id }).first();
    return {
      id: Number(row.id),
      name: row.name,
      parentId: null,
      areaId,
      doorNo: normalizeDoorNo(row.door_no),
      sortOrder: Number(row.sort_order),
    };
  }
  const parentId = await ensureParent(db, table, input.parentId);
  await ensureUniqueSiblingName(db, table, name, parentId);
  const [id] = await db(table).insert({
    name,
    parent_id: parentId,
    sort_order: input.sortOrder ?? 0,
  });
  const row = await db(table).where({ id }).first();
  return { id: Number(row.id), name: row.name, parentId: row.parent_id == null ? null : Number(row.parent_id), areaId: null, sortOrder: Number(row.sort_order) };
}

export async function updateNode(db, table, id, input) {
  const meta = treeMeta(table);
  const existing = await db(table).where({ id }).first();
  if (!existing) throw notFound(`${meta.label}不存在`);
  if (table === 'locations') {
    const areaId = input.areaId !== undefined
      ? await ensureArea(db, input.areaId)
      : (existing.area_id == null ? null : Number(existing.area_id));
    if (!areaId) throw badRequest('请选择位置所属区域');
    const areaChanged = existing.area_id == null || Number(existing.area_id) !== areaId;
    if (areaChanged) {
      const usedAssets = await db('assets').where({ location_id: id }).count({ c: '*' }).first();
      const usedGroups = await db('asset_groups').where({ location_id: id }).count({ c: '*' }).first();
      if (Number(usedAssets.c) > 0 || Number(usedGroups.c) > 0) {
        throw conflict('该位置已被资产或资产组使用，不能变更所属区域，请先调整相关归属', 'LOCATION_AREA_LOCKED');
      }
    }
    const name = input.name !== undefined ? String(input.name).trim() : existing.name;
    if (!name) throw badRequest('位置名称不能为空');
    await ensureUniqueLocationName(db, name, areaId, id);
    const patch = { name, area_id: areaId, parent_id: null, updated_at: dbDate() };
    if (input.doorNo !== undefined) patch.door_no = normalizeDoorNo(input.doorNo);
    if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
    await db(table).where({ id }).update(patch);
    const row = await db(table).where({ id }).first();
    return {
      id: Number(row.id),
      name: row.name,
      parentId: null,
      areaId,
      doorNo: normalizeDoorNo(row.door_no),
      sortOrder: Number(row.sort_order),
    };
  }
  const patch = { updated_at: dbDate() };
  let parentId = existing.parent_id == null ? null : Number(existing.parent_id);
  if (input.parentId !== undefined) parentId = await ensureParent(db, table, input.parentId, id);
  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (!name) throw badRequest(`${meta.label}名称不能为空`);
    patch.name = name;
    await ensureUniqueSiblingName(db, table, name, parentId, id);
  } else if (input.parentId !== undefined) {
    await ensureUniqueSiblingName(db, table, existing.name, parentId, id);
  }
  if (input.parentId !== undefined) patch.parent_id = parentId;
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  await db(table).where({ id }).update(patch);
  const row = await db(table).where({ id }).first();
  return { id: Number(row.id), name: row.name, parentId: row.parent_id == null ? null : Number(row.parent_id), areaId: null, sortOrder: Number(row.sort_order) };
}

export async function deleteNode(db, table, id) {
  const meta = treeMeta(table);
  // 先把引用计数拿好：删除位置后外键会把平面图标注置空，删完再统计会漏掉。
  let markerCount = null;
  if (table === 'locations') {
    const row = await db('floor_plan_markers').where({ location_id: id }).count({ c: '*' }).first();
    markerCount = Number(row.c);
  }
  const existing = await db(table).where({ id }).first();
  if (!existing) throw notFound(`${meta.label}不存在`);
  if (table === 'areas') {
    const usedLocations = await db('locations').where({ area_id: id }).count({ c: '*' }).first();
    if (Number(usedLocations.c) > 0) {
      throw conflict(`该区域下仍有 ${usedLocations.c} 个位置，请先删除或迁移位置`, 'NODE_HAS_CHILDREN', { locationCount: Number(usedLocations.c) });
    }
  }
  const child = await db(table).where({ parent_id: id }).first();
  if (child) throw conflict(`存在下级${meta.label}，请先删除或移动下级节点`, 'NODE_HAS_CHILDREN');
  const usedAssets = await db('assets').where({ [meta.assetColumn]: id }).count({ c: '*' }).first();
  if (Number(usedAssets.c) > 0) {
    throw conflict(`该${meta.label}已被 ${usedAssets.c} 台资产使用，不能删除`, 'NODE_IN_USE', { assetCount: Number(usedAssets.c) });
  }
  const usedGroups = await db('asset_groups').where({ [meta.groupColumn]: id }).count({ c: '*' }).first();
  if (Number(usedGroups.c) > 0) {
    throw conflict(`该${meta.label}已被 ${usedGroups.c} 个资产组使用，不能删除`, 'NODE_IN_USE', { groupCount: Number(usedGroups.c) });
  }
  await db(table).where({ id }).delete();
  // 位置删除后，平面图上的对应标注保留但变为“未关联”。
  return { deleted: true, ...(markerCount ? { unlinkedMarkers: markerCount } : {}) };
}

function mapType(row, assetCount) {
  return {
    id: Number(row.id),
    name: row.name,
    code: row.code,
    sortOrder: Number(row.sort_order),
    isActive: asBool(row.is_active),
    assetCount: assetCount === undefined ? undefined : Number(assetCount),
  };
}

export async function listTypes(db, { withCounts = false } = {}) {
  const rows = await db('asset_types').orderBy([{ column: 'sort_order' }, { column: 'id' }]);
  if (!withCounts) return rows.map((row) => mapType(row));
  const counts = await db('assets').select('asset_type_id').count({ c: '*' }).groupBy('asset_type_id');
  const countMap = new Map(counts.map((row) => [Number(row.asset_type_id), Number(row.c)]));
  return rows.map((row) => mapType(row, countMap.get(Number(row.id)) || 0));
}

export async function createType(db, input) {
  const name = String(input.name || '').trim();
  if (!name) throw badRequest('资产类型名称不能为空');
  if (name.length > 32) throw badRequest('资产类型名称最长 32 个字符');
  const dup = await db('asset_types').whereRaw('LOWER(name) = ?', [name.toLowerCase()]).first();
  if (dup) throw conflict('资产类型名称已存在', 'ASSET_TYPE_EXISTS');
  const id = await db.transaction(async (trx) => {
    const [insertedId] = await trx('asset_types').insert({
      name,
      code: `TMP_${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      sort_order: input.sortOrder ?? 0,
      is_active: input.isActive ?? true,
    });
    await trx('asset_types').where({ id: insertedId }).update({
      code: `TYPE${String(insertedId).padStart(3, '0')}`,
    });
    return Number(insertedId);
  });
  return mapType(await db('asset_types').where({ id }).first(), 0);
}

export async function updateType(db, id, input) {
  const existing = await db('asset_types').where({ id }).first();
  if (!existing) throw notFound('资产类型不存在');
  const patch = {};
  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (!name) throw badRequest('资产类型名称不能为空');
    if (name.length > 32) throw badRequest('资产类型名称最长 32 个字符');
    const dup = await db('asset_types')
      .whereRaw('LOWER(name) = ?', [name.toLowerCase()])
      .whereNot('id', id)
      .first();
    if (dup) throw conflict('资产类型名称已存在', 'ASSET_TYPE_EXISTS');
    patch.name = name;
  }
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  if (Object.keys(patch).length) await db('asset_types').where({ id }).update(patch);
  const used = await db('assets').where({ asset_type_id: id }).count({ c: '*' }).first();
  return mapType(await db('asset_types').where({ id }).first(), Number(used.c));
}

export async function deleteType(db, id) {
  const existing = await db('asset_types').where({ id }).first();
  if (!existing) throw notFound('资产类型不存在');
  const used = await db('assets').where({ asset_type_id: id }).count({ c: '*' }).first();
  if (Number(used.c) > 0) {
    throw conflict(
      `该资产类型已被 ${used.c} 台资产使用（含已软删除资产），不能删除。可将其停用，停用后不会出现在新建/导入选项中。`,
      'ASSET_TYPE_IN_USE',
      { assetCount: Number(used.c) },
    );
  }
  await db.transaction(async (trx) => {
    await trx('type_field_templates').where({ asset_type_id: id }).delete();
    await trx('asset_types').where({ id }).delete();
  });
  return { deleted: true };
}

// ---- 编号类型：内部编号在编号类型内唯一，财务编号跨类型可重复 ----
function mapCodeType(row, assetCount) {
  return {
    id: Number(row.id),
    name: row.name,
    code: row.code,
    sortOrder: Number(row.sort_order),
    isActive: asBool(row.is_active),
    assetCount: assetCount === undefined ? undefined : Number(assetCount),
  };
}

export async function assertCodeType(db, id, { requireActive = true } = {}) {
  const value = Number(id);
  if (!Number.isInteger(value) || value <= 0) throw badRequest('编号类型无效');
  const row = await db('code_types').where({ id: value }).first();
  if (!row) throw notFound('编号类型不存在');
  if (requireActive && !asBool(row.is_active)) throw badRequest(`编号类型“${row.name}”已停用`);
  return row;
}

export async function listCodeTypes(db, { withCounts = false } = {}) {
  const rows = await db('code_types').orderBy([{ column: 'sort_order' }, { column: 'id' }]);
  if (!withCounts) return rows.map((row) => mapCodeType(row));
  const counts = await db('assets')
    .select('code_type_id')
    .count({ c: '*' })
    .groupBy('code_type_id');
  const countMap = new Map(counts.map((r) => [Number(r.code_type_id), Number(r.c)]));
  return rows.map((row) => mapCodeType(row, countMap.get(Number(row.id)) || 0));
}

async function assertUniqueCodeTypeName(db, name, excludeId) {
  const dupQuery = db('code_types').whereRaw('LOWER(name) = ?', [name.toLowerCase()]);
  if (excludeId) dupQuery.whereNot('id', excludeId);
  const dup = await dupQuery.first();
  if (dup) throw conflict('编号类型名称已存在', 'CODE_TYPE_EXISTS');
}

export async function createCodeType(db, input) {
  const name = String(input.name || '').trim();
  if (!name) throw badRequest('编号类型名称不能为空');
  if (name.length > 32) throw badRequest('编号类型名称最长 32 个字符');
  await assertUniqueCodeTypeName(db, name);
  const [id] = await db('code_types').insert({
    name,
    code: trimOrNull(input.code) ? String(input.code).trim().toUpperCase().slice(0, 16) : null,
    sort_order: input.sortOrder ?? 0,
    is_active: input.isActive ?? true,
  });
  return mapCodeType(await db('code_types').where({ id }).first(), 0);
}

export async function updateCodeType(db, id, input) {
  const existing = await db('code_types').where({ id }).first();
  if (!existing) throw notFound('编号类型不存在');
  const patch = {};
  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (!name) throw badRequest('编号类型名称不能为空');
    if (name.length > 32) throw badRequest('编号类型名称最长 32 个字符');
    await assertUniqueCodeTypeName(db, name, id);
    patch.name = name;
  }
  if (input.code !== undefined) {
    patch.code = trimOrNull(input.code) ? String(input.code).trim().toUpperCase().slice(0, 16) : null;
  }
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  if (Object.keys(patch).length) {
    await db('code_types').where({ id }).update({ ...patch, updated_at: dbDate() });
  }
  const used = await db('assets').where({ code_type_id: id }).count({ c: '*' }).first();
  return mapCodeType(await db('code_types').where({ id }).first(), Number(used.c));
}

// 改编号类型名称并与全系统内部编号的字母前缀保持一致（如 电脑编号 BG-*、打印机编号 BG-* 需区分）。
// 只为“尚未被任何资产使用”的编号类型提供，避免一次改动影响大量历史和离线草稿。
export async function renameCodeTypeWithPrefix(db, id, input) {
  const type = await db('code_types').where({ id }).first();
  if (!type) throw notFound('编号类型不存在');
  const used = await db('assets').where({ code_type_id: id }).count({ c: '*' }).first();
  if (Number(used.c) > 0) {
    throw conflict('该编号类型已被资产使用，请新建编号类型后再迁移资产，不能直接改名', 'CODE_TYPE_IN_USE');
  }
  const name = String(input.name || '').trim();
  if (!name) throw badRequest('编号类型名称不能为空');
  if (name.length > 32) throw badRequest('编号类型名称最长 32 个字符');
  const from = String(input.from || '').trim().toUpperCase();
  const to = String(input.to || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(from) || !/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(to)) {
    throw badRequest('编号前缀只能使用大写字母、数字和短横线');
  }
  await assertUniqueCodeTypeName(db, name, id);
  const [prefixes, areas] = await Promise.all([
    db('prefixes').select('id', 'prefix'),
    db('areas').select('id', 'name'),
  ]);
  if (!prefixes.some((p) => String(p.prefix).toUpperCase().startsWith(`${from}-`))) {
    throw badRequest(`系统中没有以 ${from}- 开头的编号前缀，请先在“编号前缀”中新增`);
  }
  let changed = 0;
  await db.transaction(async (trx) => {
    for (const prefix of prefixes) {
      const value = String(prefix.prefix).toUpperCase();
      if (!value.startsWith(from)) continue;
      const next = `${to}${value.slice(from.length)}`;
      await trx('prefixes').where({ id: prefix.id }).update({ prefix: next, updated_at: dbDate() });
      changed += 1;
    }
    await trx('code_types').where({ id }).update({ name, updated_at: dbDate() });
    // 区域名称同样承载内部编号前缀（如“办公8楼”），按同样的字母映射处理。
    for (const area of areas) {
      const next = renameCodeInName(area.name, from, to);
      if (next !== area.name) await trx('areas').where({ id: area.id }).update({ name: next, updated_at: dbDate() });
    }
  });
  const result = await listCodeTypes(db, { withCounts: true });
  return { codeType: result.find((t) => t.id === Number(id)), renamedPrefixes: changed };
}

// 只替换名称中“编号格式（字母-数字…）”里的前缀字母，不碰普通词句。
export function renameCodeInName(name, from, to) {
  const escape = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^A-Z0-9])${escape(from)}(?=[A-Z0-9-]*-\\d)`, 'g');
  return String(name).replace(re, (match, lead) => `${lead}${to}`);
}

export async function deleteCodeType(db, id) {
  const existing = await db('code_types').where({ id }).first();
  if (!existing) throw notFound('编号类型不存在');
  const total = await db('code_types').count({ c: '*' }).first();
  if (Number(total.c) <= 1) throw conflict('至少需要保留一个编号类型', 'CODE_TYPE_LAST');
  const used = await db('assets').where({ code_type_id: id }).count({ c: '*' }).first();
  if (Number(used.c) > 0) {
    throw conflict(
      `该编号类型已被 ${used.c} 台资产使用（含已软删除资产），不能删除。可将其停用，停用后不会出现在新建/导入选项中。`,
      'CODE_TYPE_IN_USE',
      { assetCount: Number(used.c) },
    );
  }
  await db('code_types').where({ id }).delete();
  return { deleted: true };
}

export function mapPrefix(row) {
  const seq = String(Number(row.next_seq)).padStart(Number(row.pad_width), '0');
  return {
    id: Number(row.id),
    prefix: row.prefix,
    name: row.name,
    nextSeq: Number(row.next_seq),
    padWidth: Number(row.pad_width),
    isActive: asBool(row.is_active),
    preview: `${row.prefix}${seq}`,
  };
}

export async function listPrefixes(db) {
  const rows = await db('prefixes').orderBy([{ column: 'id', order: 'asc' }]);
  return rows.map(mapPrefix);
}

export async function createPrefix(db, input) {
  const prefix = String(input.prefix || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{0,23}$/.test(prefix)) {
    throw badRequest('前缀需以字母或数字开头，仅允许大写字母、数字和短横线，长度 1-24 位');
  }
  const dup = await db('prefixes').where({ prefix }).first();
  if (dup) throw conflict('前缀已存在', 'PREFIX_EXISTS');
  const [id] = await db('prefixes').insert({
    prefix,
    name: String(input.name || '').trim() || prefix,
    next_seq: Math.max(1, Number(input.nextSeq) || 1),
    pad_width: Math.min(10, Math.max(1, Number(input.padWidth) || 4)),
    is_active: input.isActive ?? true,
  });
  return mapPrefix(await db('prefixes').where({ id }).first());
}

export async function updatePrefix(db, id, input) {
  const existing = await db('prefixes').where({ id }).first();
  if (!existing) throw notFound('编号前缀不存在');
  const patch = { updated_at: dbDate() };
  if (input.name !== undefined) patch.name = String(input.name).trim() || existing.name;
  if (input.nextSeq !== undefined) {
    const n = Number(input.nextSeq);
    if (!Number.isInteger(n) || n < 1) throw badRequest('下一流水号必须为正整数');
    patch.next_seq = n;
  }
  if (input.padWidth !== undefined) {
    const n = Number(input.padWidth);
    if (!Number.isInteger(n) || n < 1 || n > 10) throw badRequest('流水号位数必须在 1-10 之间');
    patch.pad_width = n;
  }
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  await db('prefixes').where({ id }).update(patch);
  return mapPrefix(await db('prefixes').where({ id }).first());
}

export async function deletePrefix(db, id) {
  const existing = await db('prefixes').where({ id }).first();
  if (!existing) throw notFound('编号前缀不存在');
  // 前缀只允许 A-Z0-9-，不含 LIKE 通配符，可直接做前缀匹配
  const used = await db('assets')
    .where('internal_code', 'like', `${existing.prefix}%`)
    .count({ c: '*' })
    .first();
  if (Number(used.c) > 0) {
    throw conflict(`该前缀已被 ${used.c} 条资产编号使用（含已删除资产），不能删除。可改为停用。`, 'PREFIX_IN_USE', { assetCount: Number(used.c) });
  }
  await db('prefixes').where({ id }).delete();
  return { deleted: true };
}

export async function listFields(db) {
  const rows = await db('field_definitions').orderBy([{ column: 'id' }]);
  const valueCounts = await db('asset_field_values')
    .select('field_definition_id')
    .count({ c: '*' })
    .groupBy('field_definition_id');
  const countMap = new Map(valueCounts.map((r) => [Number(r.field_definition_id), Number(r.c)]));
  const tplCounts = await db('type_field_templates')
    .select('field_definition_id')
    .count({ c: '*' })
    .groupBy('field_definition_id');
  const tplMap = new Map(tplCounts.map((r) => [Number(r.field_definition_id), Number(r.c)]));
  return rows.map((row) => ({
    ...mapField(row),
    valueCount: countMap.get(Number(row.id)) || 0,
    templateCount: tplMap.get(Number(row.id)) || 0,
  }));
}

const FIELD_TYPES = new Set(['text', 'number', 'date', 'select', 'textarea', 'attachment']);
const FIELD_KEY_RE = /^[a-z][a-z0-9_]{1,63}$/;

function normalizeOptions(dataType, options) {
  if (dataType !== 'select') return null;
  const list = Array.isArray(options)
    ? options.map((o) => String(o).trim()).filter(Boolean)
    : [];
  if (list.length === 0) throw badRequest('下拉选项字段必须至少配置一个选项');
  if (new Set(list).size !== list.length) throw badRequest('下拉选项不能重复');
  return JSON.stringify(list);
}

export async function createField(db, input) {
  const key = String(input.key || '').trim().toLowerCase();
  if (!FIELD_KEY_RE.test(key)) throw badRequest('字段标识必须以小写字母开头，仅允许小写字母、数字和下划线（2-64 位）');
  const label = String(input.label || '').trim();
  if (!label) throw badRequest('字段名称不能为空');
  const dataType = input.dataType || 'text';
  if (!FIELD_TYPES.has(dataType)) throw badRequest('不支持的字段类型');
  const dup = await db('field_definitions').where({ field_key: key }).first();
  if (dup) throw conflict('字段标识已存在', 'FIELD_EXISTS');
  const labelDup = await db('field_definitions').whereRaw('LOWER(label) = ?', [label.toLowerCase()]).first();
  if (labelDup) throw conflict('字段名称已存在', 'FIELD_LABEL_EXISTS');
  const [id] = await db('field_definitions').insert({
    field_key: key,
    label,
    data_type: dataType,
    options_json: normalizeOptions(dataType, input.options),
    is_active: input.isActive ?? true,
  });
  return mapField(await db('field_definitions').where({ id }).first());
}

export async function updateField(db, id, input) {
  const existing = await db('field_definitions').where({ id }).first();
  if (!existing) throw notFound('字段不存在');
  const patch = { updated_at: dbDate() };
  if (input.label !== undefined) {
    const label = String(input.label).trim();
    if (!label) throw badRequest('字段名称不能为空');
    const labelDup = await db('field_definitions')
      .whereRaw('LOWER(label) = ?', [label.toLowerCase()])
      .whereNot('id', id)
      .first();
    if (labelDup) throw conflict('字段名称已存在', 'FIELD_LABEL_EXISTS');
    patch.label = label;
  }
  if (input.dataType !== undefined && input.dataType !== existing.data_type) {
    if (!FIELD_TYPES.has(input.dataType)) throw badRequest('不支持的字段类型');
    const used = await db('asset_field_values').where({ field_definition_id: id }).count({ c: '*' }).first();
    if (Number(used.c) > 0) throw conflict('字段已有资产数据，不能修改数据类型', 'FIELD_IN_USE');
    let oldOptions = [];
    try { oldOptions = existing.options_json ? JSON.parse(existing.options_json) : []; } catch { oldOptions = []; }
    patch.data_type = input.dataType;
    patch.options_json = normalizeOptions(input.dataType, input.options ?? oldOptions);
  } else if (input.options !== undefined) {
    patch.options_json = normalizeOptions(input.dataType || existing.data_type, input.options);
  }
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  await db('field_definitions').where({ id }).update(patch);
  return mapField(await db('field_definitions').where({ id }).first());
}

export async function deleteField(db, id) {
  const existing = await db('field_definitions').where({ id }).first();
  if (!existing) throw notFound('字段不存在');
  const used = await db('asset_field_values').where({ field_definition_id: id }).count({ c: '*' }).first();
  if (Number(used.c) > 0) {
    throw conflict(`该字段已有 ${used.c} 条资产数据，不能删除。可将其停用，停用后不出现在表单中。`, 'FIELD_IN_USE', { valueCount: Number(used.c) });
  }
  await db.transaction(async (trx) => {
    await trx('type_field_templates').where({ field_definition_id: id }).delete();
    await trx('field_definitions').where({ id }).delete();
  });
  return { deleted: true };
}

export async function getTypeTemplate(db, typeId) {
  const type = await db('asset_types').where({ id: typeId }).first();
  if (!type) throw notFound('资产类型不存在');
  const rows = await db('type_field_templates as t')
    .join('field_definitions as f', 't.field_definition_id', 'f.id')
    .where('t.asset_type_id', typeId)
    .orderBy([{ column: 't.sort_order' }, { column: 'f.id' }])
    .select(
      'f.id', 'f.field_key', 'f.label', 'f.data_type', 'f.options_json', 'f.is_active',
      't.required', 't.show_in_list', 't.sort_order as t_sort_order',
    ).where('f.is_active', true);
  return rows.map(mapField);
}

export async function listAllTemplates(db) {
  const rows = await db('type_field_templates as t')
    .join('field_definitions as f', 't.field_definition_id', 'f.id')
    .where('f.is_active', true)
    .orderBy([{ column: 't.asset_type_id' }, { column: 't.sort_order' }, { column: 'f.id' }])
    .select(
      't.asset_type_id', 'f.id', 'f.field_key', 'f.label', 'f.data_type', 'f.options_json',
      't.required', 't.show_in_list', 't.sort_order as t_sort_order',
    );
  return rows.map((row) => ({
    assetTypeId: Number(row.asset_type_id),
    ...mapField(row),
  }));
}

export async function replaceTypeTemplate(db, typeId, fields) {
  const type = await db('asset_types').where({ id: typeId }).first();
  if (!type) throw notFound('资产类型不存在');
  const list = Array.isArray(fields) ? fields : [];
  const ids = list.map((f) => Number(f.fieldId));
  if (new Set(ids).size !== ids.length) throw badRequest('同一字段不能重复配置');
  if (ids.length) {
    const found = await db('field_definitions').whereIn('id', ids).where({ is_active: true });
    if (found.length !== ids.length) throw badRequest('包含不存在或已停用的字段');
  }
  await db.transaction(async (trx) => {
    await trx('type_field_templates').where({ asset_type_id: typeId }).delete();
    if (list.length) {
      await trx('type_field_templates').insert(list.map((f, index) => ({
        asset_type_id: typeId,
        field_definition_id: Number(f.fieldId),
        required: Boolean(f.required),
        show_in_list: f.showInList === undefined ? true : Boolean(f.showInList),
        sort_order: f.sortOrder === undefined ? index * 10 : Number(f.sortOrder),
      })));
    }
  });
  return getTypeTemplate(db, typeId);
}

export async function getPublicMeta(db) {
  const [statuses, types, departments, areas, locations, templates] = await Promise.all([
    listStatuses(db),
    listTypes(db),
    listNodes(db, 'departments'),
    listNodes(db, 'areas'),
    listNodes(db, 'locations'),
    listAllTemplates(db),
  ]);
  return {
    statuses,
    assetTypes: types,
    departments,
    areas,
    locations,
    fieldTemplates: templates,
  };
}

export async function assertStatusUsable(db, statusId, { allowInactive = false } = {}) {
  const status = await db('statuses').where({ id: statusId }).first();
  if (!status) throw badRequest('资产状态不存在');
  if (!allowInactive && !asBool(status.is_active)) throw badRequest(`状态“${status.name}”已停用，请选择其他状态`);
  return status;
}

export async function assertRefExists(db, table, id, label) {
  if (id == null) return null;
  const row = await db(table).where({ id }).first();
  if (!row) throw badRequest(`${label}不存在`);
  return row;
}

export async function assertAssetType(db, typeId, { requireActive = false } = {}) {
  const type = await db('asset_types').where({ id: typeId }).first();
  if (!type) throw badRequest('资产类型不存在');
  if (requireActive && !asBool(type.is_active)) throw badRequest(`资产类型“${type.name}”已停用，请选择其他类型`);
  return type;
}

export { FIELD_TYPES, mapField, trimOrNull };
