import bcrypt from 'bcryptjs';
import {
  ApiError, badRequest, conflict, dbDate, forbidden, notFound, parsePagination, toIso,
  normalizeUsername, trimOrNull,
} from '../lib/utils.js';

const ROLES = new Set(['ADMIN', 'OPERATOR']);
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/;

export function mapUser(row) {
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    isActive: row.is_active === true || row.is_active === 1,
    lastLoginAt: toIso(row.last_login_at),
    createdAt: toIso(row.created_at),
  };
}

function validatePassword(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) throw badRequest('密码至少 8 位');
  if (pwd.length > 72) throw badRequest('密码不能超过 72 位');
  return pwd;
}

export async function loginUser(db, username, password) {
  const uname = normalizeUsername(username);
  const row = await db('users').where({ username: uname }).first();
  if (!row) throw new ApiError(401, 'INVALID_CREDENTIALS', '用户名或密码错误');
  if (!(row.is_active === true || row.is_active === 1)) throw forbidden('该账号已停用，请联系管理员');
  const ok = await bcrypt.compare(String(password || ''), row.password_hash);
  if (!ok) throw new ApiError(401, 'INVALID_CREDENTIALS', '用户名或密码错误');
  await db('users').where({ id: row.id }).update({ last_login_at: dbDate() });
  return mapUser({ ...row, last_login_at: dbDate() });
}

export async function getUserById(db, id) {
  const row = await db('users').where({ id }).first();
  return row ? mapUser(row) : null;
}

export async function listUsers(db, rawQuery = {}) {
  const { page, pageSize, offset } = parsePagination(rawQuery);
  const base = db('users');
  if (rawQuery.keyword) {
    const kw = `%${String(rawQuery.keyword).trim()}%`;
    base.where((b) => b.where('username', 'like', kw).orWhere('display_name', 'like', kw));
  }
  if (rawQuery.role) base.where({ role: rawQuery.role });
  const countRow = await base.clone().count({ c: 'id' }).first();
  const rows = await base.clone()
    .orderBy([{ column: 'id', order: 'asc' }])
    .limit(pageSize)
    .offset(offset);
  return { items: rows.map(mapUser), total: Number(countRow?.c || 0), page, pageSize };
}

export async function createUser(db, admin, input) {
  const username = normalizeUsername(input.username);
  if (!USERNAME_RE.test(username)) {
    throw badRequest('用户名需为 3-32 位小写字母、数字、点、下划线或中划线，且以字母或数字开头');
  }
  const role = String(input.role || 'OPERATOR').toUpperCase();
  if (!ROLES.has(role)) throw badRequest('角色无效');
  const password = validatePassword(input.password);
  const exists = await db('users').where({ username }).first();
  if (exists) throw conflict('用户名已存在', 'USERNAME_EXISTS');
  const hash = await bcrypt.hash(password, 10);
  const [id] = await db('users').insert({
    username,
    password_hash: hash,
    display_name: trimOrNull(input.displayName) || username,
    role,
    is_active: true,
    created_by: admin.id,
  });
  return mapUser(await db('users').where({ id }).first());
}

async function activeAdminCount(db, excludeId = null) {
  const q = db('users').where({ role: 'ADMIN', is_active: true });
  if (excludeId) q.whereNot('id', excludeId);
  const row = await q.count({ c: 'id' }).first();
  return Number(row.c);
}

export async function updateUser(db, admin, id, input) {
  const existing = await db('users').where({ id }).first();
  if (!existing) throw notFound('用户不存在');
  const patch = { updated_at: dbDate() };
  if (input.displayName !== undefined) patch.display_name = trimOrNull(input.displayName) || existing.username;
  if (input.role !== undefined) {
    const role = String(input.role).toUpperCase();
    if (!ROLES.has(role)) throw badRequest('角色无效');
    if (Number(id) === Number(admin.id) && role !== existing.role) throw forbidden('不能修改自己的角色');
    if (existing.role === 'ADMIN' && role !== 'ADMIN') {
      if ((await activeAdminCount(db, id)) === 0) throw conflict('系统必须保留至少一个启用的管理员', 'LAST_ADMIN');
    }
    patch.role = role;
  }
  if (input.isActive !== undefined) {
    const active = Boolean(input.isActive);
    if (Number(id) === Number(admin.id) && !active) throw forbidden('不能停用当前登录账号');
    if (existing.role === 'ADMIN' && !active) {
      if ((await activeAdminCount(db, id)) === 0) throw conflict('系统必须保留至少一个启用的管理员', 'LAST_ADMIN');
    }
    patch.is_active = active;
  }
  await db('users').where({ id }).update(patch);
  return mapUser(await db('users').where({ id }).first());
}

export async function resetUserPassword(db, admin, id, newPassword) {
  const existing = await db('users').where({ id }).first();
  if (!existing) throw notFound('用户不存在');
  const password = validatePassword(newPassword);
  const hash = await bcrypt.hash(password, 10);
  await db('users').where({ id }).update({ password_hash: hash, updated_at: dbDate() });
  return { reset: true };
}

export async function changeOwnPassword(db, user, oldPassword, newPassword) {
  const row = await db('users').where({ id: user.id }).first();
  if (!row) throw notFound('用户不存在');
  const ok = await bcrypt.compare(String(oldPassword || ''), row.password_hash);
  if (!ok) throw badRequest('原密码不正确', undefined, 'INVALID_OLD_PASSWORD');
  const password = validatePassword(newPassword);
  if (await bcrypt.compare(password, row.password_hash)) throw badRequest('新密码不能与原密码相同');
  const hash = await bcrypt.hash(password, 10);
  await db('users').where({ id: user.id }).update({ password_hash: hash, updated_at: dbDate() });
  return { changed: true };
}
