import ExcelJS from 'exceljs';
import { badRequest } from '../lib/utils.js';
import { listAssetsForExport } from './assetService.js';

// 机构现行 Excel 台账的格式（信息化系统资产20261222.xlsx）：
// 所有编号统一写入「内部编号」，按资产类型分表；区域/位置同名但隶属不同区域时按「区域-位置」合并。
export const REPORTS = {
  'institution-2026': {
    label: '机构台账（按资产类型分表）',
    sheets: [
      { key: 'computer', title: '电脑类', typeKeywords: ['主机', '电脑', '笔记本', '一体机', '云桌面', '瘦客户机', '工控机', '服务器'] },
      { key: 'printer', title: '打印机', typeKeywords: ['打印', '复印', '扫描'] },
      { key: 'monitor', title: '显示器', typeKeywords: ['显示'] },
    ],
    columns: [
      { header: '编号', width: 22, value: (a) => a.internalCode },
      { header: '资产名称', width: 30, value: (a) => a.name },
      { header: '资产类型', width: 12, value: (a) => a.typeName },
      { header: '资产状态', width: 12, value: (a) => a.statusName },
      { header: '部门', width: 18, value: (a) => a.departmentName },
      { header: '区域', width: 20, value: (a) => a.areaName },
      { header: '位置', width: 24, value: (a) => a.locationName },
      { header: '门牌号', width: 10, value: (a) => a.doorNo },
      { header: '型号', width: 26, value: (a) => a.model },
      { header: '财务编号', width: 22, value: (a) => a.financeCode },
      { header: '备注', width: 36, value: (a) => a.remark },
    ],
  },
};

const OTHER_SHEET_TITLE = '其他资产';

function excelSafe(value) {
  const s = value == null ? '' : String(value).trim();
  if (/^[=+\-@]/.test(s)) return `'${s}`;
  return s;
}

function styleHeader(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
}

function resolveSheet(report, asset) {
  const typeName = asset.typeName || '';
  const index = report.sheets.findIndex((s) => s.typeKeywords.some((kw) => typeName.includes(kw)));
  return index;
}

// 区域/位置组合是否唯一：仅当位置名在不同区域下重复时才需要加区域前缀。
function buildLocationLabels(rows) {
  const areasByLocation = new Map();
  for (const row of rows) {
    const loc = String(row.location_name || '').trim();
    if (!loc) continue;
    if (!areasByLocation.has(loc)) areasByLocation.set(loc, new Set());
    areasByLocation.get(loc).add(String(row.area_name || '').trim());
  }
  const ambiguous = new Set([...areasByLocation].filter(([, areas]) => areas.size > 1).map(([loc]) => loc));
  return (row) => {
    const loc = String(row.location_name || '').trim();
    const area = String(row.area_name || '').trim();
    if (loc && area && ambiguous.has(loc)) return `${area}-${loc}`;
    return loc;
  };
}

export async function exportInstitutionReport(db, filters) {
  const report = REPORTS['institution-2026'];
  const rows = await listAssetsForExport(db, filters);
  return buildReportBuffer(report, rows);
}

async function buildReportBuffer(report, rows) {
  const locationLabel = buildLocationLabels(rows);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = '资产管理系统';
  workbook.created = new Date();

  const buckets = report.sheets.map(() => []);
  const others = [];
  for (const row of rows) {
    const asset = {
      internalCode: row.internal_code,
      name: row.name,
      typeName: row.type_name,
      statusName: row.status_name,
      departmentName: row.department_name,
      areaName: row.area_name,
      locationName: locationLabel(row),
      doorNo: row.location_door_no,
      model: row.model,
      financeCode: row.finance_code,
      remark: row.remark,
    };
    const index = resolveSheet(report, asset);
    if (index === -1) others.push(asset);
    else buckets[index].push(asset);
  }

  const sheets = [
    ...report.sheets.map((s, i) => ({ title: s.title, assets: buckets[i] })),
    { title: OTHER_SHEET_TITLE, assets: others },
  ];

  for (const { title, assets } of sheets) {
    const sheet = workbook.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = report.columns.map((c, i) => ({
      header: c.header,
      key: `col${i}`,
      width: c.width,
      style: { numFmt: '@' },
    }));
    for (const asset of assets) {
      const record = {};
      report.columns.forEach((c, i) => { record[`col${i}`] = excelSafe(c.value(asset)); });
      sheet.addRow(record);
    }
    styleHeader(sheet.getRow(1));
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: report.columns.length } };
  }

  return {
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    count: rows.length,
    sheets: sheets.map((s) => ({ title: s.title, count: s.assets.length })),
  };
}

export function getReportDefinition(format) {
  const report = REPORTS[format];
  if (!report) throw badRequest(`不支持的导出格式：${format}`);
  return report;
}
