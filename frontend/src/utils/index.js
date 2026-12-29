import dayjs from 'dayjs';

export function formatDate(value, pattern = 'YYYY-MM-DD HH:mm') {
  if (!value) return '—';
  const d = dayjs(value);
  return d.isValid() ? d.format(pattern) : '—';
}

export function formatSize(bytes) {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function buildTree(rows, { idKey = 'id', parentKey = 'parentId' } = {}) {
  const map = new Map();
  const roots = [];
  for (const row of rows || []) {
    map.set(row[idKey], { ...row, children: [] });
  }
  for (const node of map.values()) {
    const parent = node[parentKey] == null ? null : map.get(node[parentKey]);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortNodes = (nodes) => {
    nodes.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || Number(a.id) - Number(b.id));
    nodes.forEach((n) => {
      if (n.children.length) sortNodes(n.children);
      else delete n.children;
    });
  };
  sortNodes(roots);
  return roots;
}

export function collectTreeNames(rows) {
  return new Map((rows || []).map((row) => [Number(row.id), row.name]));
}

export function locationLabel(location) {
  if (!location) return '';
  const name = location.name || '';
  return location.doorNo ? `${name}（${location.doorNo}）` : name;
}

export function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore quota */ }
}

export function debounce(fn, wait = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function statusStyle(color) {
  if (!color) return { color: '#334155' };
  return {
    color: '#334155',
    backgroundColor: `${color}14`,
    borderColor: `${color}36`,
    '--status-color': color,
  };
}

export const ACTION_LABELS = {
  CREATE: '创建资产',
  UPDATE: '修改资料',
  STATUS_CHANGE: '状态变更',
  GROUP_CHANGE: '资产组变更',
  ATTACH_ADD: '添加附件',
  ATTACH_REMOVE: '移除附件',
  DELETE: '删除资产',
};

export const GROUP_OPERATION_LABELS = {
  ADD: '加入资产组',
  REMOVE: '移出资产组',
  SET_PRIMARY: '设为主设备',
  RELEASED_ON_DELETE: '资产删除时自动移出资产组',
};


// 表格列取值：业务字段取 row[col.key]，虚拟列（如编号类型）取 col.value(row)。
export function columnCellValue(row, col) {
  if (!row || !col) return '';
  if (typeof col.value === 'function') return col.value(row);
  return row[col.key];
}
