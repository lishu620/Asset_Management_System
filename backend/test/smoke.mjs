/* 手工冒烟测试：先启动后端（DB_CLIENT=sqlite PORT=3100），再执行 node test/smoke.mjs */
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
let adminToken = '';
let operatorToken = '';
let passed = 0;
const failures = [];

async function api(method, path, { token, body, expect = 200, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const ctype = res.headers.get('content-type') || '';
  const data = ctype.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  if (expect !== undefined) {
    const statusOk = Array.isArray(expect)
      ? expect.includes(res.status)
      : res.status === expect || (expect === 200 && res.status === 201);
    if (!statusOk) {
      throw new Error(`${method} ${path} expected ${expect}, got ${res.status}: ${typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : 'binary'}`);
    }
  }
  return { status: res.status, data, headers: res.headers };
}

function check(cond, label, extra = '') {
  if (cond) { passed += 1; console.log(`  ✔ ${label}`); }
  else { failures.push(label); console.log(`  ✘ ${label} ${extra}`); }
}

async function main() {
  console.log('meta');
  const meta = (await api('GET', '/api/public/meta')).data.data;
  check(meta.statuses.length === 5, '默认状态 5 个');
  check(meta.assetTypes.length === 4, '默认资产类型 4 个');

  console.log('auth');
  const adminLogin = (await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'Admin@123456' } })).data.data;
  adminToken = adminLogin.token;
  const opLogin = (await api('POST', '/api/auth/login', { body: { username: 'operator', password: 'Operator@123456' } })).data.data;
  operatorToken = opLogin.token;
  check(adminLogin.user.role === 'ADMIN' && adminLogin.user.permissions.assetWrite === false, '管理员无资产写权限');
  check(opLogin.user.permissions.assetWrite === true, '操作员有资产写权限');
  await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'wrong' }, expect: 401 });

  console.log('dictionary');
  const dept = (await api('POST', '/api/admin/departments', { token: operatorToken, body: { name: '信息部' } })).data.data;
  const deptChild = (await api('POST', '/api/admin/departments', { token: operatorToken, body: { name: '运维组', parentId: dept.id } })).data.data;
  const area = (await api('POST', '/api/admin/areas', { token: operatorToken, body: { name: '总部' } })).data.data;
  const loc = (await api('POST', '/api/admin/locations', { token: operatorToken, body: { name: '3F 机房', areaId: area.id } })).data.data;
  await api('POST', '/api/admin/departments', { token: adminToken, body: { name: '管理员不该能加' }, expect: 403 });
  const prefixes = (await api('GET', '/api/admin/prefixes', { token: operatorToken })).data.data;
  check(prefixes.length >= 1, '存在默认编号前缀');
  const prefixId = prefixes[0].id;

  const field = (await api('POST', '/api/admin/fields', {
    token: operatorToken,
    body: { key: 'cpu', label: 'CPU型号', dataType: 'text' },
  })).data.data;
  await api('PUT', `/api/admin/types/1/fields`, {
    token: operatorToken,
    body: { fields: [{ fieldId: field.id, required: true, showInList: true }] },
  });
  await api('POST', '/api/admin/fields', {
    token: operatorToken, body: { key: 'CPU', label: '重复标识', dataType: 'text' }, expect: 409,
  });

  console.log('asset create');
  const created = (await api('POST', '/api/admin/assets', {
    token: operatorToken,
    body: {
      mode: 'auto', prefixId, name: '财务服务器', typeId: 1, statusId: 1,
      departmentId: deptChild.id, areaId: area.id, locationId: loc.id, model: 'R750',
      financeCode: 'FIN-001', customFields: [{ fieldId: field.id, value: 'Xeon 6338' }],
    },
  })).data.data;
  check(/^[A-Z0-9]+\d{4,}$/.test(created.internalCode), `自动编号 ${created.internalCode}`);
  check(created.customFields[0].value === 'Xeon 6338', '扩展字段保存');
  check(created.department.name === '运维组', '部门正确');

  await api('POST', '/api/admin/assets', {
    token: operatorToken,
    body: { mode: 'auto', prefixId, name: '缺必填扩展字段', typeId: 1, statusId: 1 },
    expect: 400,
  });
  await api('POST', '/api/admin/assets', {
    token: adminToken,
    body: { mode: 'auto', prefixId, name: '管理员建资产', typeId: 1, statusId: 1 },
    expect: 403,
  });
  const monitor = (await api('POST', '/api/admin/assets', {
    token: operatorToken,
    body: { mode: 'manual', internalCode: 'ZC9001', name: '27寸显示器', typeId: 2, statusId: 1, financeCode: 'FIN-001' },
  })).data.data;
  await api('POST', '/api/admin/assets', {
    token: operatorToken,
    body: { mode: 'manual', internalCode: 'zc9001', name: '重复编号', typeId: 2, statusId: 1 },
    expect: 409,
  });

  console.log('status / history');
  const updated = (await api('PATCH', `/api/admin/assets/${created.id}`, {
    token: operatorToken, body: { statusId: 3, remark: '送修中' },
  })).data.data;
  check(updated.status.name === '维修中', '状态变更');
  const history = (await api('GET', `/api/secure/assets/${created.id}/history`, { token: adminToken })).data.data;
  check(history.items.some((i) => i.action === 'STATUS_CHANGE'), '管理员可看状态履历');
  check(history.items.some((i) => i.action === 'CREATE'), '创建履历存在');
  await api('GET', `/api/secure/assets/${created.id}/history`, { expect: 401 });
  const statusList = (await api('GET', '/api/admin/statuses', { token: operatorToken })).data.data;
  const inUse = statusList.find((s) => s.name === '维修中');
  await api('DELETE', `/api/admin/statuses/${inUse.id}`, { token: operatorToken, expect: 409 });
  const newStatus = (await api('POST', '/api/admin/statuses', {
    token: operatorToken, body: { name: '借出', color: '#7C3AED' },
  })).data.data;
  await api('PATCH', `/api/admin/statuses/${newStatus.id}`, { token: operatorToken, body: { isActive: false } });
  const meta2 = (await api('GET', '/api/public/meta')).data.data;
  check(meta2.statuses.some((s) => s.name === '借出' && s.isActive === false), '新增状态可停用');

  console.log('filters / finance groups');
  const list = (await api('GET', '/api/public/assets?statusIds=3&typeIds=1&page=1&pageSize=10')).data.data;
  check(list.total === 1 && list.items[0].id === created.id, '状态+类型筛选');
  const byDept = (await api('GET', `/api/public/assets?departmentId=${dept.id}`)).data.data;
  check(byDept.total === 1, '父部门筛选包含子部门');
  const financeGroups = (await api('GET', '/api/public/finance-groups')).data.data;
  check(financeGroups.total === 1 && financeGroups.items[0].count === 2, '财务编号可重复并分组');
  const stats = (await api('GET', '/api/public/stats')).data.data;
  check(stats.totalAssets === 2 && stats.financeGroupCount === 1, '统计口径正确');

  console.log('group');
  const group = (await api('POST', '/api/admin/groups', {
    token: operatorToken,
    body: { name: '财务主机套装', departmentId: dept.id, areaId: area.id, locationId: loc.id },
  })).data.data;
  await api('POST', `/api/admin/groups/${group.id}/members`, { token: operatorToken, body: { assetId: created.id } });
  const withMonitor = (await api('POST', `/api/admin/groups/${group.id}/members`, { token: operatorToken, body: { assetId: monitor.id } })).data.data;
  check(withMonitor.members.length === 2, '资产组两名成员');
  check(withMonitor.primaryAssetId === created.id, '首位成员自动设为主设备');
  await api('POST', `/api/admin/groups/${group.id}/primary`, { token: operatorToken, body: { assetId: monitor.id } });
  const detail = (await api('GET', `/api/public/assets/${created.id}`)).data.data;
  check(detail.group.members.length === 2 && detail.group.members.find((m) => m.id === monitor.id).isPrimary, '公开详情显示资产组与主设备');
  const otherGroup = (await api('POST', '/api/admin/groups', { token: operatorToken, body: { name: '另一组' } })).data.data;
  await api('POST', `/api/admin/groups/${otherGroup.id}/members`, { token: operatorToken, body: { assetId: created.id }, expect: 409 });

  console.log('bulk / delete');
  await api('POST', '/api/admin/assets/bulk-update', {
    token: operatorToken, body: { ids: [created.id, monitor.id], departmentId: dept.id, statusId: 2 },
  });
  const afterBulk = (await api('GET', `/api/public/assets?statusIds=2`)).data.data;
  check(afterBulk.total === 2, '批量修改两台资产状态');
  await api('POST', '/api/admin/assets/bulk-update', {
    token: adminToken, body: { ids: [created.id], statusId: 1 }, expect: 403,
  });

  console.log('attachment');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==', 'base64');
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'test.png');
  const attachment = (await api('POST', `/api/admin/attachments?kind=photo&assetId=${monitor.id}`, {
    token: operatorToken, form,
  })).data.data;
  check(attachment.kind === 'photo' && attachment.url, '照片上传并绑定资产');
  const photoRes = await fetch(BASE + attachment.url);
  check(photoRes.status === 200 && photoRes.headers.get('content-type') === 'image/png', '公开照片可访问');

  const form2 = new FormData();
  form2.append('file', new Blob([png], { type: 'image/png' }), 'cover.png');
  const attachment2 = (await api('POST', `/api/admin/attachments?kind=photo&assetId=${created.id}`, {
    token: operatorToken, form: form2,
  })).data.data;
  const assetWithPhoto = (await api('GET', `/api/public/assets/${created.id}`)).data.data;
  check(assetWithPhoto.photos.length === 1 && assetWithPhoto.coverAttachmentId === attachment2.id, '详情/列表封面照片');
  await api('POST', '/api/admin/attachments?kind=photo&assetId=999999', {
    token: operatorToken, form: (() => { const f = new FormData(); f.append('file', new Blob([png], { type: 'image/png' }), 'x.png'); return f; })(), expect: 400,
  });

  console.log('delete');
  await api('DELETE', `/api/admin/assets/${monitor.id}`, { token: operatorToken });
  await api('GET', `/api/public/assets/${monitor.id}`, { expect: 404 });
  const deletedPhoto = await fetch(BASE + attachment.url);
  check(deletedPhoto.status === 404, '已删除资产的照片不可公开访问');
  await api('POST', '/api/admin/assets', {
    token: operatorToken,
    body: { mode: 'manual', internalCode: 'ZC9001', name: '复用编号', typeId: 2, statusId: 1 },
    expect: 409,
  });
  const groupAfterDelete = (await api('GET', `/api/public/groups/${group.id}`)).data.data;
  check(groupAfterDelete.members.length === 1 && groupAfterDelete.primaryAssetId === null, '删除资产自动移出组并清空主设备');

  console.log('users');
  const newUser = (await api('POST', '/api/admin/users', {
    token: adminToken,
    body: { username: 'operator2', displayName: '二线操作员', password: 'Operator@654321', role: 'OPERATOR' },
  })).data.data;
  check(newUser.role === 'OPERATOR', '管理员创建用户');
  await api('POST', '/api/admin/users', { token: operatorToken, body: { username: 'hacker', password: '12345678', role: 'ADMIN' }, expect: 403 });
  await api('PATCH', `/api/admin/users/${newUser.id}`, { token: adminToken, body: { isActive: false } });
  const disabledLogin = await api('POST', '/api/auth/login', { body: { username: 'operator2', password: 'Operator@654321' }, expect: 403 });
  check(disabledLogin.status === 403, '停用用户不能登录');
  const me = (await api('GET', '/api/auth/me', { token: adminToken })).data.data;
  check(me.permissions.userManage, 'me 返回权限');

  console.log('import / export');
  const template = await api('GET', '/api/admin/assets/import-template', { token: operatorToken, expect: 200 });
  check(template.data.length > 5000 && template.headers.get('content-type').includes('spreadsheetml'), '导入模板下载');
  const exported = await api('GET', '/api/admin/assets/export', { token: operatorToken, expect: 200 });
  check(exported.data.length > 5000 && exported.headers.get('x-export-count') === '1', '操作员可导出数据');
  await api('GET', '/api/admin/assets/export', { token: adminToken, expect: 403 });

  console.log('rate limit / admin read-only');
  const adminAssetList = (await api('GET', '/api/public/assets', { token: adminToken })).data.data;
  check(adminAssetList.total === 1, '管理员可读资产列表');
  await api('PATCH', `/api/admin/assets/${created.id}`, { token: adminToken, body: { name: 'x' }, expect: 403 });

  console.log(`\n通过 ${passed} 项，失败 ${failures.length} 项`);
  if (failures.length) {
    console.log('失败：', failures);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('SMOKE ERROR:', err);
  process.exit(1);
});
