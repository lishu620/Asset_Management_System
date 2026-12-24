export async function getStats(db) {
  const live = () => db('assets').whereNull('deleted_at');
  const [
    totalRow,
    financeGroupRow,
    groupRow,
    statusCounts,
    typeCounts,
    deptCounts,
    areaCounts,
    statuses,
    types,
    departments,
    areas,
  ] = await Promise.all([
    live().clone().count({ c: 'id' }).first(),
    live().clone().whereNotNull('finance_code').whereNot('finance_code', '').countDistinct({ c: 'finance_code' }).first(),
    db('asset_groups').count({ c: 'id' }).first(),
    live().clone().select('status_id').count({ c: 'id' }).groupBy('status_id'),
    live().clone().select('asset_type_id').count({ c: 'id' }).groupBy('asset_type_id'),
    live().clone().select('department_id').count({ c: 'id' }).groupBy('department_id'),
    live().clone().select('area_id').count({ c: 'id' }).groupBy('area_id'),
    db('statuses').orderBy([{ column: 'sort_order' }, { column: 'id' }]),
    db('asset_types').orderBy([{ column: 'sort_order' }, { column: 'id' }]),
    db('departments').select('id', 'name').orderBy('id'),
    db('areas').select('id', 'name').orderBy('id'),
  ]);

  const total = Number(totalRow?.c || 0);
  const statusMap = new Map(statusCounts.map((r) => [Number(r.status_id), Number(r.c)]));
  const typeMap = new Map(typeCounts.map((r) => [Number(r.asset_type_id), Number(r.c)]));
  const deptNameMap = new Map(departments.map((d) => [Number(d.id), d.name]));
  const areaNameMap = new Map(areas.map((d) => [Number(d.id), d.name]));

  const pct = (count) => (total ? Math.round((count / total) * 1000) / 10 : 0);

  const byDepartment = deptCounts.map((r) => {
    const id = r.department_id == null ? null : Number(r.department_id);
    const count = Number(r.c);
    return { id, name: id == null ? '未分配部门' : (deptNameMap.get(id) || '已删除部门'), count, percent: pct(count) };
  }).sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name), 'zh-CN'));

  const byArea = areaCounts.map((r) => {
    const id = r.area_id == null ? null : Number(r.area_id);
    const count = Number(r.c);
    return { id, name: id == null ? '未分配区域' : (areaNameMap.get(id) || '已删除区域'), count, percent: pct(count) };
  }).sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name), 'zh-CN'));

  return {
    totalAssets: total,
    financeGroupCount: Number(financeGroupRow?.c || 0),
    groupCount: Number(groupRow?.c || 0),
    byStatus: statuses.map((s) => {
      const count = statusMap.get(Number(s.id)) || 0;
      return { id: Number(s.id), name: s.name, color: s.color, count, percent: pct(count) };
    }),
    byType: types.map((t) => {
      const count = typeMap.get(Number(t.id)) || 0;
      return { id: Number(t.id), name: t.name, code: t.code, count, percent: pct(count) };
    }),
    byDepartment,
    byArea,
  };
}
