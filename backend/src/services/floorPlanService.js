import crypto from 'node:crypto';
import { badRequest, conflict, notFound, toIso } from '../lib/utils.js';

// 平面图底图支持的类型；SVG 明确不支持（可内嵌脚本，存在 XSS 风险）。
const PLAN_TYPES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/pjpeg', 'jpg'],
  ['image/webp', 'webp'],
]);
const MAX_PLAN_BYTES = 20 * 1024 * 1024;

function roundCoord(value) {
  return Math.round(Number(value) * 100000) / 100000;
}

function mapMarker(row) {
  return {
    id: Number(row.id),
    floorPlanId: Number(row.floor_plan_id),
    kind: row.kind || (row.asset_id ? 'asset' : 'room'),
    label: row.label,
    locationId: row.location_id == null ? null : Number(row.location_id),
    locationName: row.location_name || null,
    doorNo: row.door_no || null,
    // 标注直接关联的资产（一台资产一个点）；房间标注为 null。
    assetId: row.asset_id == null ? null : Number(row.asset_id),
    asset: row.asset_id == null ? null : {
      id: Number(row.asset_id),
      internalCode: row.asset_internal_code || null,
      name: row.asset_name || null,
      model: row.asset_model || null,
      statusName: row.asset_status_name || null,
      statusColor: row.asset_status_color || null,
      typeName: row.asset_type_name || null,
      deleted: row.asset_deleted_at != null,
    },
    x: Number(row.x),
    y: Number(row.y),
    sortOrder: Number(row.sort_order),
    assetCount: row.asset_count === undefined ? 0 : Number(row.asset_count),
  };
}

function mapPlan(row) {
  return {
    id: Number(row.id),
    areaId: Number(row.area_id),
    areaName: row.area_name || null,
    title: row.title,
    attachmentId: Number(row.attachment_id),
    fileName: row.file_name,
    isPublished: row.is_published === true || row.is_published === 1,
    markerCount: row.marker_count === undefined ? 0 : Number(row.marker_count),
    updatedAt: toIso(row.updated_at),
  };
}

async function loadPlan(db, id) {
  const row = await db('floor_plans').where({ id }).first();
  if (!row) throw notFound('平面图不存在');
  return row;
}

async function assertUniquePlanTitle(db, areaId, title, selfId = null) {
  const q = db('floor_plans').where({ area_id: areaId }).whereRaw('LOWER(title) = ?', [title.toLowerCase()]);
  if (selfId) q.whereNot('id', selfId);
  const dup = await q.first('id');
  if (dup) throw conflict('该区域下已存在同名平面图', 'FLOOR_PLAN_EXISTS');
}

async function loadMarkers(db, planId) {
  const markers = await db('floor_plan_markers as m')
    .leftJoin('locations as l', 'm.location_id', 'l.id')
    .leftJoin('assets as a', (join) => {
      join.on('a.id', 'm.asset_id');
    })
    .leftJoin('statuses as st', 'a.status_id', 'st.id')
    .leftJoin('asset_types as at', 'a.asset_type_id', 'at.id')
    .leftJoin('assets as room_asset', (join) => {
      join.on('room_asset.location_id', 'm.location_id').onNull('room_asset.deleted_at');
    })
    .where('m.floor_plan_id', planId)
    // MySQL 打开 ONLY_FULL_GROUP_BY 时，SELECT 的每一列都必须在 GROUP BY 里出现，
    // 因此这里不能写 m.*（会带上 created_at/created_by），必须显式列出。
    .groupBy(
      'm.id', 'm.floor_plan_id', 'm.kind', 'm.label', 'm.location_id', 'm.asset_id',
      'm.x', 'm.y', 'm.sort_order', 'l.name', 'l.door_no',
      'a.internal_code', 'a.name', 'a.model', 'a.deleted_at',
      'st.name', 'st.color', 'at.name',
    )
    .select(
      'm.id', 'm.floor_plan_id', 'm.kind', 'm.label', 'm.location_id', 'm.asset_id',
      'm.x', 'm.y', 'm.sort_order',
      'l.name as location_name', 'l.door_no',
      'a.internal_code as asset_internal_code', 'a.name as asset_name', 'a.model as asset_model',
      'a.deleted_at as asset_deleted_at',
      'st.name as asset_status_name', 'st.color as asset_status_color', 'at.name as asset_type_name',
      db.raw('COUNT(DISTINCT room_asset.id) as asset_count'),
    )
    .orderBy([{ column: 'm.sort_order' }, { column: 'm.id' }]);
  return markers.map(mapMarker);
}

// ---- 资产侧需要的数据 ----
export async function getFloorPlansForLocations(db, locationIds) {
  const ids = [...new Set((locationIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const result = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return result;
  const rows = await db('floor_plan_markers as m')
    .join('floor_plans as p', 'm.floor_plan_id', 'p.id')
    .whereIn('m.location_id', ids)
    .select('m.id', 'm.floor_plan_id', 'm.label', 'm.location_id', 'm.x', 'm.y', 'p.title', 'p.is_published')
    .orderBy('m.id');
  for (const row of rows) {
    const list = result.get(Number(row.location_id));
    if (!list) continue;
    list.push({
      markerId: Number(row.id),
      floorPlanId: Number(row.floor_plan_id),
      title: row.title,
      label: row.label,
      x: Number(row.x),
      y: Number(row.y),
      href: `/floorplans/${Number(row.floor_plan_id)}?marker=${Number(row.id)}`,
    });
  }
  return result;
}

// 资产详情/列表用：把这台资产在平面图上的标注点、以及它所在位置的标注点附在资产上，
// 前端据此直接跳转到平面图并高亮。
export async function attachPlanMarkers(db, assets) {
  if (!assets.length) return;
  const assetIds = assets.map((asset) => Number(asset.id)).filter((id) => Number.isInteger(id) && id > 0);
  const locationIds = assets
    .map((asset) => Number(asset.location?.id))
    .filter((id) => Number.isInteger(id) && id > 0);

  // 1) 直接标在这台资产上的点（kind='asset'）
  const byAsset = new Map(assets.map((asset) => [Number(asset.id), []]));
  if (assetIds.length) {
    const rows = await db('floor_plan_markers as m')
      .join('floor_plans as p', 'm.floor_plan_id', 'p.id')
      .whereIn('m.asset_id', assetIds)
      .select('m.id', 'm.asset_id', 'm.floor_plan_id', 'm.label', 'm.location_id', 'm.x', 'm.y', 'p.title')
      .orderBy('m.id');
    for (const row of rows) {
      const list = byAsset.get(Number(row.asset_id));
      if (!list) continue;
      list.push({
        markerId: Number(row.id),
        floorPlanId: Number(row.floor_plan_id),
        title: row.title,
        label: row.label,
        kind: 'asset',
        x: Number(row.x),
        y: Number(row.y),
        href: `/floorplans/${Number(row.floor_plan_id)}?marker=${Number(row.id)}`,
      });
    }
  }

  // 2) 资产所在房间（位置）的标注点，作为“所在房间”的入口
  const byLocation = locationIds.length ? await getFloorPlansForLocations(db, locationIds) : new Map();
  for (const asset of assets) {
    const own = byAsset.get(Number(asset.id)) || [];
    const room = (byLocation.get(Number(asset.location?.id)) || []).map((m) => ({ ...m, kind: 'room' }));
    // 资产自身的点排在前面
    asset.floorPlanMarkers = [...own, ...room];
  }
}

// ---- 操作员端 ----
// 图上“选资产”：只返回该平面图所在区域、且尚未在这张图上标注过的在用资产。
export async function listPlaceableAssets(db, planId, query = {}) {
  const plan = await loadPlan(db, planId);
  const keyword = String(query.keyword || '').trim();
  const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 100);

  const placed = db('floor_plan_markers')
    .where({ floor_plan_id: plan.id })
    .whereNotNull('asset_id')
    .select('asset_id');

  const q = db('assets as a')
    .leftJoin('statuses as s', 'a.status_id', 's.id')
    .leftJoin('asset_types as t', 'a.asset_type_id', 't.id')
    .leftJoin('locations as l', 'a.location_id', 'l.id')
    .whereNull('a.deleted_at')
    .where('a.area_id', plan.area_id)
    .whereNotIn('a.id', placed)
    .select(
      'a.id', 'a.internal_code', 'a.name', 'a.model', 'a.location_id',
      's.name as status_name', 's.color as status_color',
      't.name as type_name', 'l.name as location_name',
    )
    .orderBy('a.internal_code');
  if (keyword) {
    const like = `%${keyword}%`;
    q.where((b) => {
      b.where('a.internal_code', 'like', like)
        .orWhere('a.name', 'like', like)
        .orWhere('a.model', 'like', like)
        .orWhere('a.finance_code', 'like', like);
    });
  }
  const rows = await q.limit(limit);
  return rows.map((row) => ({
    id: Number(row.id),
    internalCode: row.internal_code,
    name: row.name,
    model: row.model,
    typeName: row.type_name,
    statusName: row.status_name,
    statusColor: row.status_color,
    locationId: row.location_id == null ? null : Number(row.location_id),
    locationName: row.location_name || null,
  }));
}

export async function listFloorPlans(db) {
  const rows = await db('floor_plans as p')
    .join('areas as ar', 'p.area_id', 'ar.id')
    .join('attachments as at', 'p.attachment_id', 'at.id')
    .leftJoin('floor_plan_markers as m', 'm.floor_plan_id', 'p.id')
    .groupBy(
      'p.id', 'p.area_id', 'p.title', 'p.attachment_id', 'p.is_published', 'p.created_by', 'p.created_at', 'p.updated_at',
      'ar.name', 'at.file_name',
    )
    .select(
      'p.id', 'p.area_id', 'p.title', 'p.attachment_id', 'p.is_published', 'p.created_by', 'p.created_at', 'p.updated_at',
      'ar.name as area_name', 'at.file_name', db.raw('COUNT(DISTINCT m.id) as marker_count'),
    )
    .orderBy([{ column: 'p.area_id' }, { column: 'p.id' }]);
  return rows.map(mapPlan);
}

export async function getFloorPlan(db, id) {
  const plan = await loadPlan(db, id);
  const area = await db('areas').where({ id: plan.area_id }).first('name');
  const attachment = await db('attachments').where({ id: plan.attachment_id }).first('file_name');
  return {
    ...mapPlan({
      ...plan,
      area_name: area?.name,
      file_name: attachment?.file_name,
    }),
    imageUrl: `/api/admin/floorplans/${plan.id}/image`,
    markers: await loadMarkers(db, plan.id),
  };
}

// 1x1 透明 PNG，用于测试与服务端自检。
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export async function createFloorPlan(ctx, actor, input) {
  const { db, storage, config } = ctx;
  const title = String(input.title || '').trim();
  if (!title) throw badRequest('平面图名称不能为空');
  if (title.length > 64) throw badRequest('平面图名称最长 64 个字符');
  const areaId = Number(input.areaId);
  const area = await db('areas').where({ id: areaId }).first('id');
  if (!area) throw badRequest('所属区域不存在');
  await assertUniquePlanTitle(db, areaId, title);

  const file = input.file;
  if (!file) throw badRequest('请选择平面图图片');
  const contentType = String(file.mimetype || '').toLowerCase();
  const ext = PLAN_TYPES.get(contentType);
  if (!ext) throw badRequest('平面图仅支持 PNG、JPG、WebP 格式');
  const buffer = Buffer.isBuffer(file.buffer) ? file.buffer : await file.toBuffer();
  if (!buffer.length) throw badRequest('上传文件为空');
  if (buffer.length > Math.min(config.uploadMaxBytes * 2, MAX_PLAN_BYTES)) {
    throw badRequest(`平面图不能超过 ${Math.round(Math.min(config.uploadMaxBytes * 2, MAX_PLAN_BYTES) / 1024 / 1024)}MB`);
  }

  const objectKey = `floorplan/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${ext}`;
  await storage.put(objectKey, buffer, contentType);
  let planId;
  try {
    planId = await db.transaction(async (trx) => {
      const [attachmentId] = await trx('attachments').insert({
        asset_id: null,
        kind: 'floorplan',
        file_name: String(file.filename || `平面图.${ext}`).slice(0, 200),
        object_key: objectKey,
        content_type: contentType,
        size: buffer.length,
        uploaded_by: actor.id,
      });
      const [id] = await trx('floor_plans').insert({
        area_id: areaId,
        title,
        attachment_id: attachmentId,
        is_published: input.isPublished ?? false,
        created_by: actor.id,
        updated_at: new Date(),
      });
      return Number(id);
    });
  } catch (err) {
    await storage.remove(objectKey).catch(() => {});
    throw err;
  }
  return getFloorPlan(db, planId);
}

export async function updateFloorPlan(db, id, input) {
  const plan = await loadPlan(db, id);
  const patch = { updated_at: new Date() };
  if (input.title !== undefined) {
    const title = String(input.title).trim();
    if (!title) throw badRequest('平面图名称不能为空');
    if (title.length > 64) throw badRequest('平面图名称最长 64 个字符');
    await assertUniquePlanTitle(db, plan.area_id, title, id);
    patch.title = title;
  }
  if (input.areaId !== undefined) {
    const areaId = Number(input.areaId);
    const area = await db('areas').where({ id: areaId }).first('id');
    if (!area) throw badRequest('所属区域不存在');
    const markers = await db('floor_plan_markers').where({ floor_plan_id: id, location_id: null }).count({ c: '*' }).first();
    const linked = await db('floor_plan_markers as m')
      .join('locations as l', 'm.location_id', 'l.id')
      .where('m.floor_plan_id', id)
      .whereNot('l.area_id', areaId)
      .count({ c: 'm.id' })
      .first();
    if (Number(markers.c) > 0 || Number(linked.c) > 0) {
      throw conflict('平面图上已有标注点（含未关联位置的点），请先清理后再更换所属区域', 'FLOOR_PLAN_HAS_MARKERS');
    }
    patch.area_id = areaId;
  }
  if (input.isPublished !== undefined) patch.is_published = Boolean(input.isPublished);
  await db('floor_plans').where({ id }).update(patch);
  return getFloorPlan(db, id);
}

export async function deleteFloorPlan(ctx, id) {
  const { db, storage } = ctx;
  const plan = await loadPlan(db, id);
  const attachment = await db('attachments').where({ id: plan.attachment_id }).first('object_key');
  await db.transaction(async (trx) => {
    await trx('floor_plans').where({ id }).delete();
    await trx('attachments').where({ id: plan.attachment_id }).delete();
  });
  if (attachment?.object_key) await storage.remove(attachment.object_key).catch(() => {});
  return { deleted: true };
}

// ---- 标注点 ----
function normalizeCoord(value, axis) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1) {
    throw badRequest(`标注坐标 ${axis} 需为 0~1 之间的比例值`);
  }
  return roundCoord(n);
}

// 允许改挂到同一区域的另一张平面图（区域内的平面图可以互相移动标注）。
async function markerTargetPlan(db, planId, nextPlanId) {
  const plan = await loadPlan(db, planId);
  if (nextPlanId == null || nextPlanId === '' || Number(nextPlanId) === Number(plan.id)) return plan;
  const target = await loadPlan(db, Number(nextPlanId));
  if (Number(target.area_id) !== Number(plan.area_id)) {
    throw badRequest('只能把标注移到同一区域的平面图');
  }
  return target;
}

export async function addMarker(db, actor, planId, input) {
  const plan = await loadPlan(db, planId);
  let location = null;
  let asset = null;
  let label = String(input.label || '').trim();

  // 直接标注一台资产：一个资产在图上只占一个点，重复标同一资产时更新原坐标。
  if (input.assetId != null && input.assetId !== '') {
    asset = await db('assets')
      .where({ id: Number(input.assetId) })
      .whereNull('deleted_at')
      .first();
    if (!asset) throw badRequest('资产不存在或已删除');
    if (asset.area_id != null && Number(asset.area_id) !== Number(plan.area_id)) {
      throw badRequest(`资产「${asset.name}」不属于平面图所在区域`);
    }
    if (!label) label = asset.name;
    if (label.length > 64) label = label.slice(0, 64);
    const existing = await db('floor_plan_markers')
      .where({ floor_plan_id: plan.id, asset_id: asset.id })
      .first('id');
    if (existing) {
      return updateMarker(db, plan.id, existing.id, { x: input.x, y: input.y });
    }
    // 资产有位置时顺带记下，便于按位置检索；位置和资产区域必须一致。
    if (asset.location_id != null) {
      const loc = await db('locations').where({ id: asset.location_id }).first();
      if (loc && Number(loc.area_id) === Number(plan.area_id)) location = loc;
    }
  } else if (input.locationId != null && input.locationId !== '') {
    location = await db('locations').where({ id: Number(input.locationId) }).first();
    if (!location) throw badRequest('位置不存在');
    if (Number(location.area_id) !== Number(plan.area_id)) {
      throw badRequest(`位置“${location.name}”不属于平面图所在区域`);
    }
    if (!label) label = location.name;
  } else {
    // 只在图上标出房间轮廓、暂不挂资产或位置时，允许只填标签。
    if (!label) throw badRequest('请选择资产、位置或填写标注名称');
  }
  if (label.length > 64) throw badRequest('标注名称最长 64 个字符');
  if (!asset) {
    const dup = await db('floor_plan_markers')
      .where({ floor_plan_id: plan.id, kind: 'room' })
      .whereRaw('LOWER(label) = ?', [label.toLowerCase()])
      .first('id');
    if (dup) throw conflict('同一平面图上已有同名标注', 'MARKER_EXISTS');
  }
  // 标注名称与位置同名、且该位置尚未在其他地方标注时，自动关联（保存平面图后即可按位置查询）。
  if (!asset && !location && !input.locationId) {
    const match = await db('locations')
      .whereRaw('LOWER(name) = ?', [label.toLowerCase()])
      .where({ area_id: plan.area_id })
      .first();
    if (match) {
      const linked = await db('floor_plan_markers').where({ location_id: match.id }).first('id');
      if (!linked) location = match;
    }
  }
  const [id] = await db('floor_plan_markers').insert({
    floor_plan_id: plan.id,
    kind: asset ? 'asset' : 'room',
    label,
    location_id: location ? location.id : null,
    asset_id: asset ? asset.id : null,
    x: normalizeCoord(input.x, 'X'),
    y: normalizeCoord(input.y, 'Y'),
    sort_order: input.sortOrder ?? 0,
    created_by: actor.id,
  });
  await db('floor_plans').where({ id: plan.id }).update({ updated_at: new Date() });
  // 返回带位置名称/资产信息的完整标注，前端可直接提示“已关联资产 X”。
  const rows = await loadMarkers(db, plan.id);
  return rows.find((m) => Number(m.id) === Number(id)) || mapMarker({ ...(await db('floor_plan_markers').where({ id }).first()), asset_count: 0 });
}

export async function bindLocationMarker(db, actor, locationId, input) {
  const location = await db('locations').where({ id: locationId }).first();
  if (!location) throw badRequest('位置不存在');
  if (location.area_id == null) throw badRequest('该位置尚未归属区域，请先编辑位置补充所属区域');
  const plan = await loadPlan(db, Number(input.floorPlanId));
  if (Number(plan.area_id) !== Number(location.area_id)) {
    throw badRequest('平面图所属区域与位置不一致');
  }
  const existing = await db('floor_plan_markers')
    .where({ floor_plan_id: plan.id, location_id: locationId, kind: 'room' })
    .first('id');
  if (existing) {
    return updateMarker(db, plan.id, existing.id, { x: input.x, y: input.y });
  }
  return addMarker(db, actor, plan.id, { x: input.x, y: input.y, label: location.name, locationId });
}

// 位置新增/改区域时把同一区域平面图上“同名未关联”的标注自动挂上（操作员在平面图上先标的房间）。
export async function linkMarkersToLocation(db, locationId) {
  const location = await db('locations').where({ id: locationId }).first();
  if (!location || location.area_id == null) return 0;
  const rows = await db('floor_plan_markers as m')
    .join('floor_plans as p', 'm.floor_plan_id', 'p.id')
    .where('p.area_id', location.area_id)
    .whereNull('m.location_id')
    .whereRaw('LOWER(m.label) = ?', [String(location.name).toLowerCase()])
    .select('m.id');
  if (!rows.length) return 0;
  await db('floor_plan_markers').whereIn('id', rows.map((r) => r.id)).update({ location_id: location.id });
  return rows.length;
}

export async function setLocationMarkers(db, actor, locationId, markers) {
  await db('floor_plan_markers').where({ location_id: locationId }).update({ location_id: null });
  for (const marker of markers || []) {
    if (marker.floorPlanId && marker.x != null && marker.y != null) {
      await bindLocationMarker(db, actor, locationId, marker);
    } else if (marker.id) {
      const target = await db('floor_plan_markers').where({ id: marker.id }).first();
      if (!target) throw badRequest('标注不存在');
      const plan = await loadPlan(db, target.floor_plan_id);
      await updateMarker(db, plan.id, target.id, { locationId, ...(marker.x != null ? { x: marker.x, y: marker.y } : {}) });
    }
  }
}

export async function updateMarker(db, planId, markerId, input) {
  const marker = await db('floor_plan_markers').where({ id: markerId, floor_plan_id: planId }).first();
  if (!marker) throw notFound('标注不存在');
  const plan = await markerTargetPlan(db, planId, input.planId);
  const patch = {};
  if (input.label !== undefined) {
    const label = String(input.label).trim();
    if (!label) throw badRequest('标注名称不能为空');
    if (label.length > 64) throw badRequest('标注名称最长 64 个字符');
    patch.label = label;
  }
  if (input.locationId !== undefined) {
    if (input.locationId == null || input.locationId === '') {
      patch.location_id = null;
    } else {
      const location = await db('locations').where({ id: Number(input.locationId) }).first();
      if (!location) throw badRequest('位置不存在');
      if (Number(location.area_id) !== Number(plan.area_id)) {
        throw badRequest(`位置“${location.name}”不属于平面图所在区域`);
      }
      patch.location_id = location.id;
    }
  }
  // 重新指定标注所挂的资产（null/空 表示改为房间标注）。
  if (input.assetId !== undefined) {
    if (input.assetId == null || input.assetId === '') {
      patch.asset_id = null;
      patch.kind = patch.kind || 'room';
    } else {
      const asset = await db('assets')
        .where({ id: Number(input.assetId) })
        .whereNull('deleted_at')
        .first();
      if (!asset) throw badRequest('资产不存在或已删除');
      if (asset.area_id != null && Number(asset.area_id) !== Number(plan.area_id)) {
        throw badRequest(`资产「${asset.name}」不属于平面图所在区域`);
      }
      const dup = await db('floor_plan_markers')
        .where({ floor_plan_id: plan.id, asset_id: asset.id })
        .whereNot('id', markerId)
        .first('id');
      if (dup) throw conflict(`资产「${asset.name}」在这张平面图上已标注过`, 'MARKER_ASSET_EXISTS');
      patch.asset_id = asset.id;
      patch.kind = 'asset';
      if (input.label === undefined && !marker.label) patch.label = asset.name;
      if (asset.location_id != null && patch.location_id === undefined) {
        const loc = await db('locations').where({ id: asset.location_id }).first();
        if (loc && Number(loc.area_id) === Number(plan.area_id)) patch.location_id = loc.id;
      }
    }
  }
  if (input.x !== undefined) patch.x = normalizeCoord(input.x, 'X');
  if (input.y !== undefined) patch.y = normalizeCoord(input.y, 'Y');
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  if (Number(plan.id) !== Number(planId)) patch.floor_plan_id = plan.id;
  if (Object.keys(patch).length) {
    await db('floor_plan_markers').where({ id: markerId }).update(patch);
    await db('floor_plans').where({ id: planId }).update({ updated_at: new Date() });
    if (Number(plan.id) !== Number(planId)) {
      await db('floor_plans').where({ id: plan.id }).update({ updated_at: new Date() });
    }
  }
  const rows = await loadMarkers(db, plan.id);
  return rows.find((m) => m.id === Number(markerId));
}

export async function deleteMarker(db, planId, markerId) {
  const marker = await db('floor_plan_markers').where({ id: markerId, floor_plan_id: planId }).first('id');
  if (!marker) throw notFound('标注不存在');
  await db('floor_plan_markers').where({ id: markerId }).delete();
  await db('floor_plans').where({ id: planId }).update({ updated_at: new Date() });
  return { deleted: true };
}

// ---- 按位置查询（匿名可读，只返回已发布平面图）----
export async function getFloorPlansForLocation(db, locationId) {
  const rows = await db('floor_plan_markers as m')
    .join('floor_plans as p', 'm.floor_plan_id', 'p.id')
    .join('areas as ar', 'p.area_id', 'ar.id')
    .where('m.location_id', locationId)
    .where('p.is_published', true)
    .select('m.id', 'm.floor_plan_id', 'm.label', 'm.x', 'm.y', 'p.title', 'ar.name as area_name')
    .orderBy('m.id');
  return rows.map((row) => ({
    markerId: Number(row.id),
    floorPlanId: Number(row.floor_plan_id),
    title: row.title,
    areaName: row.area_name,
    label: row.label,
    x: Number(row.x),
    y: Number(row.y),
    href: `/floorplans/${Number(row.floor_plan_id)}?marker=${Number(row.id)}`,
  }));
}

export async function getPublishedPlan(db, id) {
  const plan = await db('floor_plans').where({ id, is_published: true }).first();
  if (!plan) throw notFound('平面图不存在');
  const area = await db('areas').where({ id: plan.area_id }).first('name');
  return {
    id: Number(plan.id),
    areaId: Number(plan.area_id),
    areaName: area?.name || null,
    title: plan.title,
    updatedAt: toIso(plan.updated_at),
    imageUrl: `/api/public/floorplans/${plan.id}/image`,
    markers: (await loadMarkers(db, plan.id)).map((m) => ({
      id: m.id,
      kind: m.kind,
      label: m.label,
      locationId: m.locationId,
      locationName: m.locationName,
      doorNo: m.doorNo,
      assetId: m.assetId,
      // 匿名端只暴露资产的基础展示字段，不含审计信息。
      asset: m.asset ? {
        id: m.asset.id,
        internalCode: m.asset.internalCode,
        name: m.asset.name,
        model: m.asset.model,
        statusName: m.asset.statusName,
        statusColor: m.asset.statusColor,
        typeName: m.asset.typeName,
      } : null,
      x: m.x,
      y: m.y,
      assetCount: m.assetCount,
    })),
  };
}

export async function listPublishedPlans(db) {
  const rows = await db('floor_plans as p')
    .join('areas as ar', 'p.area_id', 'ar.id')
    .leftJoin('floor_plan_markers as m', 'm.floor_plan_id', 'p.id')
    .where('p.is_published', true)
    .groupBy('p.id', 'p.area_id', 'p.title', 'p.updated_at', 'ar.name')
    .select('p.id', 'p.area_id', 'p.title', 'p.updated_at', 'ar.name as area_name', db.raw('COUNT(DISTINCT m.id) as marker_count'))
    .orderBy([{ column: 'p.area_id' }, { column: 'p.id' }]);
  return rows.map((row) => ({
    id: Number(row.id),
    areaId: Number(row.area_id),
    areaName: row.area_name,
    title: row.title,
    markerCount: Number(row.marker_count),
  }));
}

export async function getPlanImage(db, id, { publishedOnly = false } = {}) {
  const plan = publishedOnly
    ? await db('floor_plans').where({ id, is_published: true }).first()
    : await loadPlan(db, id);
  if (!plan) throw notFound('平面图不存在');
  const attachment = await db('attachments').where({ id: plan.attachment_id }).first();
  if (!attachment) throw notFound('平面图图片不存在');
  return attachment;
}
