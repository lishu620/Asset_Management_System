import {
  badRequest, conflict, dbDate, notFound, parsePagination, trimOrNull,
} from '../lib/utils.js';
import { loadGroupInfo } from './assetService.js';
import { writeLog } from './logService.js';

async function assertGroup(db, id) {
  const row = await db('asset_groups').where({ id }).first();
  if (!row) throw notFound('资产组不存在');
  return row;
}

async function resolveRef(db, table, value, label) {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === 0) return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`${label}无效`);
  const row = await db(table).where({ id }).first();
  if (!row) throw badRequest(`${label}不存在`);
  return id;
}

async function assertGroupAreaLocation(db, areaId, locationId) {
  if (!locationId) return;
  const location = await db('locations').where({ id: locationId }).first();
  if (!location) throw badRequest('位置不存在');
  if (location.area_id == null) throw badRequest('该位置尚未归属区域，请先在基础配置中维护');
  if (!areaId) throw badRequest('选择位置前请先选择区域');
  if (Number(location.area_id) !== Number(areaId)) throw badRequest('所选位置不属于所选区域');
}

export async function listGroups(db, rawQuery = {}) {
  const { page, pageSize, offset } = parsePagination(rawQuery);
  const base = db('asset_groups as g');
  if (rawQuery.keyword) {
    base.where('g.name', 'like', `%${String(rawQuery.keyword).trim()}%`);
  }
  const countRow = await base.clone().count({ c: 'g.id' }).first();
  const rows = await base.clone()
    .leftJoin('departments as d', 'g.department_id', 'd.id')
    .leftJoin('areas as ar', 'g.area_id', 'ar.id')
    .leftJoin('locations as l', 'g.location_id', 'l.id')
    .leftJoin('assets as pa', 'g.primary_asset_id', 'pa.id')
    .select(
      'g.id', 'g.name', 'g.description', 'g.department_id', 'g.area_id', 'g.location_id',
      'g.primary_asset_id',
      'd.name as department_name', 'ar.name as area_name', 'l.name as location_name',
      'l.door_no as location_door_no',
      'pa.internal_code as primary_code', 'pa.name as primary_name',
    )
    .orderBy([{ column: 'g.id', order: 'desc' }])
    .limit(pageSize)
    .offset(offset);
  const ids = rows.map((r) => Number(r.id));
  let countMap = new Map();
  if (ids.length) {
    const counts = await db('asset_group_members as m')
      .join('assets as a', 'm.asset_id', 'a.id')
      .whereIn('m.group_id', ids)
      .whereNull('a.deleted_at')
      .select('m.group_id')
      .count({ c: 'a.id' })
      .groupBy('m.group_id');
    countMap = new Map(counts.map((c) => [Number(c.group_id), Number(c.c)]));
  }
  return {
    items: rows.map((row) => ({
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
      primaryAsset: row.primary_asset_id ? {
        id: Number(row.primary_asset_id), internalCode: row.primary_code, name: row.primary_name,
      } : null,
      memberCount: countMap.get(Number(row.id)) || 0,
    })),
    total: Number(countRow?.c || 0),
    page,
    pageSize,
  };
}

export async function getGroupDetail(db, id) {
  await assertGroup(db, id);
  const detail = await loadGroupInfo(db, id);
  if (!detail) throw notFound('资产组不存在');
  return detail;
}

export async function createGroup(db, actor, input) {
  const name = String(input.name || '').trim();
  if (!name) throw badRequest('资产组名称不能为空');
  const departmentId = await resolveRef(db, 'departments', input.departmentId ?? null, '部门');
  const areaId = await resolveRef(db, 'areas', input.areaId ?? null, '区域');
  const locationId = await resolveRef(db, 'locations', input.locationId ?? null, '位置');
  await assertGroupAreaLocation(db, areaId, locationId);
  const [id] = await db('asset_groups').insert({
    name,
    description: trimOrNull(input.description),
    department_id: departmentId ?? null,
    area_id: areaId ?? null,
    location_id: locationId ?? null,
    created_by: actor.id,
    updated_at: dbDate(),
  });
  return getGroupDetail(db, Number(id));
}

export async function updateGroup(db, actor, id, input) {
  const existing = await assertGroup(db, id);
  const patch = { updated_at: dbDate() };
  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (!name) throw badRequest('资产组名称不能为空');
    patch.name = name;
  }
  if (input.description !== undefined) patch.description = trimOrNull(input.description);
  if (input.departmentId !== undefined) {
    patch.department_id = await resolveRef(db, 'departments', input.departmentId, '部门');
  }
  if (input.areaId !== undefined || input.locationId !== undefined) {
    let areaId = existing.area_id == null ? null : Number(existing.area_id);
    let locationId = existing.location_id == null ? null : Number(existing.location_id);
    if (input.areaId !== undefined) {
      areaId = await resolveRef(db, 'areas', input.areaId, '区域');
    }
    if (input.locationId !== undefined) {
      locationId = await resolveRef(db, 'locations', input.locationId, '位置');
    }
    if (input.areaId !== undefined && input.locationId === undefined
      && Number(areaId || 0) !== Number(existing.area_id || 0)) {
      locationId = null;
    }
    await assertGroupAreaLocation(db, areaId, locationId);
    patch.area_id = areaId;
    patch.location_id = locationId;
  }
  await db('asset_groups').where({ id }).update(patch);
  return getGroupDetail(db, id);
}

export async function deleteGroup(db, id) {
  await assertGroup(db, id);
  const countRow = await db('asset_group_members').where({ group_id: id }).count({ c: '*' }).first();
  if (Number(countRow.c) > 0) {
    throw conflict(`资产组内还有 ${countRow.c} 台资产，请先移除成员后再删除资产组`, 'GROUP_NOT_EMPTY');
  }
  await db('asset_groups').where({ id }).delete();
  return { deleted: true };
}

export async function addMember(db, actor, groupId, input) {
  const group = await assertGroup(db, groupId);
  const assetId = Number(input.assetId);
  if (!Number.isInteger(assetId) || assetId <= 0) throw badRequest('请选择要加入的资产');
  const asset = await db('assets').where({ id: assetId }).whereNull('deleted_at').first();
  if (!asset) throw notFound('资产不存在或已删除');
  const existing = await db('asset_group_members').where({ asset_id: assetId }).first();
  if (existing) {
    if (Number(existing.group_id) === Number(groupId)) throw conflict('该资产已在本组中', 'ALREADY_IN_GROUP');
    throw conflict('一个资产只能属于一个资产组，请先从原资产组移除', 'ASSET_IN_OTHER_GROUP');
  }
  const applied = { department: false, area: false, location: false };
  await db.transaction(async (trx) => {
    await trx('asset_group_members').insert({ group_id: groupId, asset_id: assetId });
    const patch = { updated_at: dbDate(), updated_by: actor.id };
    if (group.department_id && !asset.department_id) {
      patch.department_id = group.department_id;
      applied.department = true;
    }
    const groupLocation = group.location_id
      ? await trx('locations').where({ id: group.location_id }).first()
      : null;
    const targetAreaId = asset.area_id
      || (asset.location_id ? null : (group.area_id || groupLocation?.area_id || null));
    if (targetAreaId && !asset.area_id && !asset.location_id) {
      patch.area_id = targetAreaId;
      applied.area = true;
    }
    if (groupLocation && !asset.location_id && groupLocation.area_id != null && Number(groupLocation.area_id) === Number(targetAreaId)) {
      patch.location_id = groupLocation.id;
      applied.location = true;
    }
    if (Object.keys(patch).length > 2) await trx('assets').where({ id: assetId }).update(patch);
    let isPrimary = false;
    if (group.primary_asset_id == null) {
      await trx('asset_groups').where({ id: groupId }).update({ primary_asset_id: assetId, updated_at: dbDate() });
      isPrimary = true;
    }
    await writeLog(trx, {
      assetId, actorId: actor.id, actorName: actor.displayName, action: 'GROUP_CHANGE',
      changes: {
        operation: 'ADD', groupId: Number(groupId), groupName: group.name,
        isPrimary, inheritedAttribution: applied,
      },
    });
  });
  return getGroupDetail(db, groupId);
}

export async function removeMember(db, actor, groupId, assetId) {
  const group = await assertGroup(db, groupId);
  const membership = await db('asset_group_members').where({ group_id: groupId, asset_id: assetId }).first();
  if (!membership) throw notFound('该资产不在组内');
  await db.transaction(async (trx) => {
    await trx('asset_group_members').where({ id: membership.id }).delete();
    let wasPrimary = false;
    if (Number(group.primary_asset_id) === Number(assetId)) {
      await trx('asset_groups').where({ id: groupId }).update({ primary_asset_id: null, updated_at: dbDate() });
      wasPrimary = true;
    }
    await writeLog(trx, {
      assetId, actorId: actor.id, actorName: actor.displayName, action: 'GROUP_CHANGE',
      changes: { operation: 'REMOVE', groupId: Number(groupId), groupName: group.name, wasPrimary },
    });
  });
  return getGroupDetail(db, groupId);
}

export async function setPrimary(db, actor, groupId, input) {
  const group = await assertGroup(db, groupId);
  const assetId = Number(input.assetId);
  const membership = await db('asset_group_members').where({ group_id: groupId, asset_id: assetId }).first();
  if (!membership) throw badRequest('主设备必须是该资产组的成员');
  await db.transaction(async (trx) => {
    await trx('asset_groups').where({ id: groupId }).update({ primary_asset_id: assetId, updated_at: dbDate() });
    await writeLog(trx, {
      assetId, actorId: actor.id, actorName: actor.displayName, action: 'GROUP_CHANGE',
      changes: { operation: 'SET_PRIMARY', groupId: Number(groupId), groupName: group.name },
    });
  });
  return getGroupDetail(db, groupId);
}
