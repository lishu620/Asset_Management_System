import { badRequest } from '../lib/utils.js';

// 扩展字段“关联资产”：字段值存被引用资产的主键（逗号分隔），展示时实时换算成编号。
// 典型场景：资产类型“仪器电脑”的模板里有“仪器编号”字段，关联到“C类仪器”类型，
// 录入时直接从下拉里选已存在的仪器，源仪器改编号后这里自动跟着变，避免手工输入出错。

export const REF_SEPARATOR = ',';
const BUILTIN_KEYS = new Set(['internal_code', 'finance_code']);

export function parseRefIds(value) {
  return String(value || '')
    .split(REF_SEPARATOR)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
}

// 字段定义可能来自模板接口（camelCase：refAssetTypeId/refFieldKey）或数据库行（snake_case），
// 统一取成一套名称，避免两侧写法不一致导致关联字段被当作普通文本。
export function refConfig(field) {
  if (!field) return null;
  const typeId = field.ref_asset_type_id ?? field.refAssetTypeId ?? null;
  const key = field.ref_field_key ?? field.refFieldKey ?? null;
  if (typeId == null || key == null || key === '') return null;
  return { typeId: Number(typeId), key: String(key) };
}

export function isRefField(field) {
  return refConfig(field) !== null;
}

// 可选项：目标资产类型下的在用资产。
export async function listRefOptions(db, fieldId, { keyword } = {}) {
  const field = await db('field_definitions').where({ id: fieldId }).first();
  if (!field) throw badRequest('字段不存在');
  const conf = refConfig(field);
  if (!conf) throw badRequest('该字段未关联资产类型');
  const key = conf.key;
  const builtin = BUILTIN_KEYS.has(key);
  const target = await db('asset_types').where({ id: conf.typeId }).first();
  const q = db('assets as a')
    .leftJoin('asset_types as t', 'a.asset_type_id', 't.id')
    .whereNull('a.deleted_at')
    .where('a.asset_type_id', conf.typeId)
    .orderBy('a.internal_code')
    .orderBy('a.id')
    .limit(2000);
  if (!builtin) {
    // 扩展字段的 ref_field_key 是字段标识，需换成 field_definition_id 再连接。
    const ext = await db('field_definitions').where({ field_key: key }).first();
    q.leftJoin('asset_field_values as v', (j) => {
      j.on('v.asset_id', '=', 'a.id')
        .andOnVal('v.field_definition_id', '=', ext ? Number(ext.id) : -1);
    });
  }
  const kw = keyword ? `%${String(keyword).trim()}%` : null;
  if (kw) {
    q.where((b) => {
      b.where('a.internal_code', 'like', kw).orWhere('a.name', 'like', kw);
      if (!builtin) b.orWhere('v.value_text', 'like', kw);
    });
  }
  const selectCode = builtin ? `a.${key} as ref_code` : 'v.value_text as ref_code';
  const rows = await q.select('a.id', 'a.internal_code', 'a.name', selectCode, 't.name as type_name');
  return {
    fieldId: Number(field.id),
    label: field.label,
    targetType: target ? { id: Number(target.id), name: target.name } : null,
    items: rows
      .filter((row) => (builtin ? row.ref_code != null : String(row.ref_code || '').trim() !== ''))
      .map((row) => ({
        id: Number(row.id),
        code: String(row.ref_code ?? ''),
        internalCode: row.internal_code,
        name: row.name,
        typeName: row.type_name,
      })),
  };
}

// 校验并规范化提交值：只接受目标类型下未删除的资产 ID。
export async function resolveRefValue(db, field, rawValue) {
  const ids = parseRefIds(rawValue);
  if (!ids.length) return { value: null, codes: [] };
  const conf = refConfig(field);
  const rows = await db('assets as a')
    .leftJoin('asset_types as t', 'a.asset_type_id', 't.id')
    .whereIn('a.id', ids)
    .whereNull('a.deleted_at')
    .where('a.asset_type_id', conf ? conf.typeId : -1)
    .select('a.id', 'a.internal_code', 'a.finance_code', 't.name as type_name');
  if (rows.length !== ids.length) {
    throw badRequest(`“${field.label}”选择的资产不存在或类型不匹配，请重新选择`);
  }
  return { value: rows.map((r) => Number(r.id)).join(REF_SEPARATOR), rows };
}

// 读取资产时，把关联字段的 ID 集合展开成可展示的编号文本。
// entries: [{ assetId, fieldId, value }]，返回 Map<`${assetId}:${fieldId}`, 展示文本>。
export async function expandRefValues(db, refFields, entries) {
  const result = new Map();
  if (!refFields.length || !entries.length) return result;
  const allIds = new Set();
  for (const entry of entries) {
    for (const id of parseRefIds(entry.value)) allIds.add(id);
  }
  if (!allIds.size) return result;

  const assets = await db('assets')
    .whereIn('id', [...allIds])
    .select('id', 'internal_code', 'finance_code');
  const base = new Map(assets.map((a) => [Number(a.id), a]));
  // 非内置编号时，ref_field_key 是字段标识，需要先换成 field_definition_id。
  const extKeysByField = new Map();
  const extKeyNames = new Set();
  for (const field of refFields) {
    const conf = refConfig(field);
    if (conf && !BUILTIN_KEYS.has(conf.key)) extKeyNames.add(conf.key);
  }
  if (extKeyNames.size) {
    const defs = await db('field_definitions').whereIn('field_key', [...extKeyNames]).select('id', 'field_key');
    for (const def of defs) extKeysByField.set(def.field_key, Number(def.id));
  }
  const extValues = new Map();
  if (extKeysByField.size) {
    const rows = await db('asset_field_values')
      .whereIn('asset_id', [...allIds])
      .whereIn('field_definition_id', [...extKeysByField.values()])
      .select('asset_id', 'field_definition_id', 'value_text');
    for (const row of rows) extValues.set(`${row.asset_id}:${row.field_definition_id}`, row.value_text);
  }
  const fieldById = new Map(refFields.map((f) => [Number(f.id), f]));
  const codeOf = (field, id) => {
    const conf = refConfig(field);
    if (!conf) return '';
    if (conf.key === 'finance_code') return String(base.get(id)?.finance_code || '');
    if (conf.key === 'internal_code') return String(base.get(id)?.internal_code || '');
    const defId = extKeysByField.get(conf.key);
    return defId ? String(extValues.get(`${id}:${defId}`) || '') : '';
  };
  for (const entry of entries) {
    const field = fieldById.get(Number(entry.fieldId));
    if (!field) continue;
    const ids = parseRefIds(entry.value);
    if (!ids.length) continue;
    result.set(
      `${entry.assetId}:${entry.fieldId}`,
      ids.map((id) => codeOf(field, id)).filter(Boolean).join('、'),
    );
  }
  return result;
}

// 删除资产时把引用它的扩展字段清空，避免字段指向不存在的资产。
export async function clearReferencesTo(trx, assetId) {
  const rows = await trx('asset_field_values').select('id', 'value_text');
  const pattern = new RegExp(`(^|,)${assetId}(,|$)`);
  for (const row of rows) {
    if (!pattern.test(String(row.value_text || ''))) continue;
    const rest = parseRefIds(row.value_text).filter((id) => id !== Number(assetId));
    if (rest.length) await trx('asset_field_values').where({ id: row.id }).update({ value_text: rest.join(REF_SEPARATOR) });
    else await trx('asset_field_values').where({ id: row.id }).delete();
  }
}

