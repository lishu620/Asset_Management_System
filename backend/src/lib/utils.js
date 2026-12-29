export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details, code = 'BAD_REQUEST') =>
  new ApiError(400, code, message, details);
export const unauthorized = (message = '请先登录') => new ApiError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = '没有权限执行此操作') => new ApiError(403, 'FORBIDDEN', message);
export const notFound = (message = '数据不存在') => new ApiError(404, 'NOT_FOUND', message);
export const conflict = (message, code = 'CONFLICT', details) => new ApiError(409, code, message, details);

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw badRequest('请求参数不合法', details, 'VALIDATION_ERROR');
  }
  return result.data;
}

export function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('无效的 ID');
  return id;
}

export function parsePagination(query, { defaultPageSize = 20, maxPageSize = 200 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxPageSize, Math.max(1, Number.parseInt(query.pageSize, 10) || defaultPageSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function paginated(items, total, page, pageSize) {
  return { items, total: Number(total), page, pageSize };
}

export function dbDate(value = new Date()) {
  return value.toISOString().slice(0, 19).replace('T', ' ');
}

export function toIso(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s) && !s.endsWith('Z')) return `${s}Z`;
  return s;
}

export function asBool(value) {
  return value === true || value === 1 || value === '1';
}

export function trimOrNull(value) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

export function normalizeInternalCode(value) {
  return String(value || '').trim().toUpperCase();
}

// 放宽后的内部编号规则：字母开头，允许字母、数字、下划线、中划线、点、斜杠、括号、中文，
// 1-64 个字符，不能有空格或控制字符。沿用旧规则的上限（64）与列宽约束。
const INTERNAL_CODE_CHARS = /^[A-Z0-9_\-.\/()（）\u4e00-\u9fa5]+$/;
export const INTERNAL_CODE_RULE_MESSAGE = '内部编号需 1-64 位，由字母、数字、下划线、中划线、点、斜杠、括号或中文组成，不能包含空格';

export function isValidInternalCode(code) {
  const value = String(code || '');
  return value.length >= 1 && value.length <= 64 && INTERNAL_CODE_CHARS.test(value);
}

export function normalizeFinanceCode(value) {
  return trimOrNull(value);
}

export function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

export function splitIds(value) {
  if (value === undefined || value === null || value === '') return [];
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return arr
    .map((v) => Number(v))
    .filter((v) => Number.isInteger(v) && v > 0);
}

export function descendantIds(rows, rootIds) {
  const wanted = new Set(rootIds.map(Number));
  const result = new Set(wanted);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (row.parent_id && result.has(Number(row.parent_id)) && !result.has(Number(row.id))) {
        result.add(Number(row.id));
        changed = true;
      }
    }
  }
  return [...result];
}

export function buildTree(rows, { idKey = 'id', parentKey = 'parentId' } = {}) {
  const map = new Map();
  const roots = [];
  for (const row of rows) map.set(row[idKey], { ...row, children: [] });
  for (const node of map.values()) {
    const parent = node[parentKey] == null ? null : map.get(node[parentKey]);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function pickDefined(obj, keys) {
  const out = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) out[key] = obj[key];
  }
  return out;
}

export function maskChanges(oldObj, newObj, labels) {
  const changes = [];
  for (const [key, label] of Object.entries(labels)) {
    const before = oldObj[key] ?? null;
    const after = newObj[key] ?? null;
    if (String(before) !== String(after)) {
      changes.push({ field: key, label, before, after });
    }
  }
  return changes;
}
