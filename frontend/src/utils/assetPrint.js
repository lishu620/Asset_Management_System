import { resolveApiUrl } from '@/utils/runtime.js';
import { locationLabel } from '@/utils/index.js';

const PRINT_MAX_ROWS = 2000;
const PAGE_SIZE = 200;

const SORT_LABELS = {
  internal_code: '内部编号',
  name: '资产名称',
  finance_code: '财务编号',
  created_at: '创建时间',
  updated_at: '更新时间',
};

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function text(value) {
  if (value === null || value === undefined) return '<span class="muted">—</span>';
  const s = String(value).trim();
  if (!s) return '<span class="muted">—</span>';
  return esc(s).replace(/\r?\n/g, '<br>');
}

function safeColor(value) {
  const color = String(value || '');
  return /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#64748b';
}

function mapName(map, id) {
  if (!map || !id) return null;
  return map.get?.(Number(id))?.name || null;
}

export function describeSort(sort = {}) {
  const label = SORT_LABELS[sort.sortBy] || '内部编号';
  return `${label}${sort.sortOrder === 'desc' ? '降序' : '升序'}`;
}

export function describeAssetFilters(filters = {}, meta = {}) {
  const parts = [];
  const keyword = String(filters.keyword || '').trim();
  if (keyword) parts.push(`关键词“${keyword}”`);

  const statusNames = (filters.statusIds || [])
    .map((id) => mapName(meta.statusMap, id))
    .filter(Boolean);
  if (statusNames.length) parts.push(`状态：${statusNames.join('、')}`);

  const typeNames = (filters.typeIds || [])
    .map((id) => mapName(meta.typeMap, id))
    .filter(Boolean);
  if (typeNames.length) parts.push(`类型：${typeNames.join('、')}`);

  const department = mapName(meta.departmentMap, filters.departmentId);
  if (department) parts.push(`部门：${department}（含下级）`);

  const area = mapName(meta.areaMap, filters.areaId);
  if (area) parts.push(`区域：${area}（含下级）`);

  const location = mapName(meta.locationMap, filters.locationId);
  if (location) parts.push(`位置：${location}`);

  const financeCode = String(filters.financeCode || '').trim();
  if (financeCode) parts.push(`财务编号：${financeCode}`);

  return parts.length ? parts.join('；') : '全部资产';
}

export async function fetchAssetsForPrint(listFn, filters = {}, sort = {}, maxRows = PRINT_MAX_ROWS) {
  const rows = [];
  let total = 0;
  let page = 1;

  for (;;) {
    const data = await listFn({
      ...filters,
      page,
      pageSize: PAGE_SIZE,
      sortBy: sort.sortBy,
      sortOrder: sort.sortOrder,
    });
    const items = data?.items || [];
    total = Number(data?.total || 0);
    rows.push(...items);
    if (!items.length || rows.length >= total || rows.length >= maxRows || page >= 100) break;
    page += 1;
  }

  return {
    rows: rows.slice(0, maxRows),
    total,
    truncated: total > maxRows,
  };
}

function cellClass(column) {
  if (column.key === 'photo') return 'cell-photo';
  if (column.key === 'internalCode' || column.key === 'financeCode') return 'cell-code';
  if (column.key === 'status') return 'cell-status';
  return '';
}

function cellHtml(row, column) {
  if (column.key === 'photo') {
    const id = Number(row.coverAttachmentId);
    if (!id) return '<span class="muted">—</span>';
    return `<img class="thumb" src="${esc(resolveApiUrl(`/api/public/attachments/${id}/content`))}" alt="照片">`;
  }
  if (column.key === 'internalCode') return text(row.internalCode);
  if (column.key === 'name') return text(row.name);
  if (column.key === 'type') return text(row.type?.name);
  if (column.key === 'status') {
    if (!row.status) return '<span class="muted">—</span>';
    return `<span class="status"><i class="dot" style="background:${safeColor(row.status.color)}"></i>${text(row.status.name)}</span>`;
  }
  if (column.key === 'department') return text(row.department?.name);
  if (column.key === 'area') return text(row.area?.name);
  if (column.key === 'location') return text(locationLabel(row.location));
  if (column.key === 'model') return text(row.model);
  if (column.key === 'financeCode') return text(row.financeCode);
  if (column.key === 'group') {
    if (!row.group) return '<span class="muted">—</span>';
    return `${row.group.isPrimary ? '<span class="star">★</span> ' : ''}${text(row.group.name)}`;
  }
  if (column.fieldId) {
    const value = row.customFields?.find(
      (field) => Number(field.fieldId) === Number(column.fieldId),
    )?.value;
    return text(value);
  }
  const value = row[column.key];
  if (value && typeof value === 'object') return '<span class="muted">—</span>';
  return text(value);
}

function printStyles() {
  return `
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #eef2f7;
      color: #0f172a;
      font-family: "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Segoe UI", sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      padding: 10px 18px;
      background: #0f172a;
      color: #e2e8f0;
      font-size: 12px;
    }
    .toolbar button {
      height: 32px;
      padding: 0 14px;
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 6px;
      background: transparent;
      color: #fff;
      font-size: 12px;
      cursor: pointer;
    }
    .toolbar button.primary { background: #2563eb; border-color: #2563eb; }
    .toolbar button:hover { opacity: 0.88; }
    .toolbar span { color: #94a3b8; }
    .doc {
      max-width: 1180px;
      margin: 18px auto 40px;
      padding: 26px 30px 20px;
      background: #fff;
      border-radius: 8px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
    }
    .doc-head {
      display: flex;
      justify-content: space-between;
      gap: 20px;
      padding-bottom: 12px;
      border-bottom: 2px solid #0f172a;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      letter-spacing: 0.04em;
    }
    .sub {
      margin-top: 4px;
      color: #64748b;
      font-size: 10px;
      letter-spacing: 0.16em;
    }
    .doc-meta {
      flex-shrink: 0;
      text-align: right;
      color: #475569;
      font-size: 10.5px;
      line-height: 1.7;
    }
    .filter-line {
      display: flex;
      gap: 10px;
      margin: 12px 0 4px;
      color: #334155;
      font-size: 10.5px;
      line-height: 1.65;
    }
    .filter-line .label { flex: none; color: #64748b; }
    .count-line { margin-bottom: 8px; color: #64748b; font-size: 10px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9pt; }
    thead { display: table-header-group; }
    th, td {
      padding: 3px 5px;
      border: 1px solid #cbd5e1;
      vertical-align: middle;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    th {
      background: #eef2f7;
      color: #1e293b;
      font-size: 8.8pt;
      font-weight: 600;
      text-align: left;
    }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    .cell-photo { text-align: center; }
    .cell-code {
      font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
      font-size: 8.4pt;
    }
    .cell-status { white-space: nowrap; }
    .status { display: inline-flex; align-items: center; gap: 4px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
    .star { color: #b45309; }
    .thumb {
      width: 26px;
      height: 26px;
      border: 1px solid #e2e8f0;
      border-radius: 3px;
      object-fit: cover;
      vertical-align: middle;
    }
    .muted { color: #94a3b8; }
    .empty {
      padding: 40px 20px;
      border: 1px dashed #cbd5e1;
      border-radius: 6px;
      color: #94a3b8;
      text-align: center;
    }
    .doc-foot {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      color: #94a3b8;
      font-size: 8.5pt;
    }
    @media print {
      html, body { background: #fff; }
      .toolbar { display: none !important; }
      .doc {
        max-width: none;
        margin: 0;
        padding: 0;
        border-radius: 0;
        box-shadow: none;
      }
    }
    @media screen and (max-width: 720px) {
      .doc { margin: 10px; padding: 14px 12px; }
      .doc-head { flex-direction: column; }
      .doc-meta { text-align: left; }
    }
  `;
}

export function buildAssetPrintHtml({
  title = '资产台账',
  subtitle = '内部资产管理系统',
  columns = [],
  rows = [],
  total = rows.length,
  scope = 'all',
  truncated = false,
  filterSummary = '全部资产',
  sortLabel = '',
} = {}) {
  const now = new Date().toLocaleString('zh-CN', { hour12: false });
  const weights = columns.map((column) => Math.max(40, Number(column.width) || 120));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const colgroup = columns
    .map((_, index) => `<col style="width:${((weights[index] / weightSum) * 100).toFixed(2)}%">`)
    .join('');

  const tableHtml = columns.length && rows.length
    ? `<table>
        <colgroup>${colgroup}</colgroup>
        <thead><tr>${columns.map((column) => `<th>${esc(column.label)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${columns.map((column) => `<td class="${cellClass(column)}">${cellHtml(row, column)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>`
    : `<div class="empty">${columns.length ? '当前筛选条件下暂无资产。' : '当前没有可打印的列，请先在列设置中勾选需要展示的列。'}</div>`;

  const countLine = scope === 'page'
    ? `当前页 <strong>${rows.length}</strong> 台 · 筛选结果共 <strong>${total}</strong> 台`
    : `筛选结果共 <strong>${total}</strong> 台${truncated ? `（单次最多打印 ${PRINT_MAX_ROWS} 台，已截取前 ${rows.length} 台，请缩小筛选范围）` : ''}`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} - 打印</title>
<style>${printStyles()}</style>
</head>
<body>
  <div class="toolbar">
    <button id="print-action" class="primary" type="button">打印 / 另存为 PDF</button>
    <button id="close-action" type="button">关闭</button>
    <span>建议使用 A4 横向；在打印设置中开启“背景图形”可保留表头底色。</span>
  </div>
  <div class="doc">
    <div class="doc-head">
      <div>
        <h1>${esc(title)}</h1>
        <div class="sub">${esc(subtitle)}</div>
      </div>
      <div class="doc-meta">
        <div>打印时间：${esc(now)}</div>
        <div>排序：${esc(sortLabel || '—')}</div>
      </div>
    </div>
    <div class="filter-line"><span class="label">筛选条件</span><span>${esc(filterSummary || '全部资产')}</span></div>
    <div class="count-line">${countLine}</div>
    ${tableHtml}
    <div class="doc-foot">
      <span>${esc(subtitle)} · ${esc(title)}</span>
      <span>本次打印 ${rows.length} 台资产</span>
    </div>
  </div>
</body>
</html>`;
}

export function openPrintWindow(title = '资产台账') {
  const win = window.open('', '_blank', 'width=1200,height=860');
  if (!win) return null;
  win.document.open();
  win.document.write(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${esc(title)} - 打印</title>
<style>
  html, body { height: 100%; margin: 0; }
  body {
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fff;
    color: #64748b;
    font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
    font-size: 14px;
  }
</style>
</head>
<body><div>正在准备打印数据…</div></body>
</html>`);
  win.document.close();
  return win;
}

export function writePrintWindow(win, html) {
  if (!win || win.closed) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  try { win.focus(); } catch { /* ignore */ }

  win.document.getElementById('print-action')?.addEventListener('click', () => {
    try {
      win.focus();
      win.print();
    } catch {
      // 浏览器不支持时由用户使用系统打印/另存为
    }
  });
  win.document.getElementById('close-action')?.addEventListener('click', () => {
    win.close();
  });
  return true;
}

export function printViaIframe(html) {
  const existing = document.getElementById('asset-print-frame');
  if (existing) existing.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'asset-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '1px',
    height: '1px',
    opacity: '0',
    border: '0',
  });
  iframe.srcdoc = html;
  iframe.onload = () => {
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch {
        // 打印被拦截时静默失败
      }
      setTimeout(() => iframe.remove(), 60000);
    }, 400);
  };
  document.body.appendChild(iframe);
}

export { PRINT_MAX_ROWS };