import api, { downloadFile, TOKEN_KEY, uploadFile } from './client.js';

export const metaApi = {
  get: (config = {}) => api.get('/public/meta', config),
};

export const authApi = {
  login: (payload) => api.post('/auth/login', payload),
  me: (config = {}) => api.get('/auth/me', { silent: true, timeout: 8000, ...config }),
  changePassword: (payload) => api.post('/auth/change-password', payload),
};

export const assetApi = {
  list: (params, config = {}) => api.get('/public/assets', { params, ...config }),
  detail: (id, config = {}) => api.get(`/public/assets/${id}`, config),
  financeGroups: (params) => api.get('/public/finance-groups', { params }),
  history: (id, params) => api.get(`/secure/assets/${id}/history`, { params }),
  create: (payload, config = {}) => api.post('/admin/assets', payload, config),
  update: (id, payload) => api.patch(`/admin/assets/${id}`, payload),
  remove: (id) => api.delete(`/admin/assets/${id}`),
  bulkUpdate: (payload) => api.post('/admin/assets/bulk-update', payload),
  exportFile: (params) => downloadFile('/admin/assets/export', params, '资产台账.xlsx'),
  exportInstitution: (params = {}) => downloadFile('/admin/assets/export', { ...params, format: 'institution-2026' }, '机构台账.xlsx'),
  importTemplate: () => downloadFile('/admin/assets/import-template', {}, '资产导入模板.xlsx'),
  importFile: async (file, { prefixId, codeTypeId } = {}) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/admin/assets/import', form, {
      params: { prefixId: prefixId || undefined },
      timeout: 300000,
    });
  },
};

export const floorPlanApi = {
  published: () => api.get('/public/floorplans'),
  publishedDetail: (id, config = {}) => api.get(`/public/floorplans/${id}`, config),
  forLocation: (locationId, config = {}) => api.get(`/public/locations/${locationId}/floorplans`, config),
  locationMarkers: (locationId) => api.get(`/admin/locations/${locationId}/floor-plan-markers`),
  addLocationMarker: (locationId, payload) => api.post(`/admin/locations/${locationId}/floor-plan-markers`, payload),
  setLocationMarkers: (locationId, markers) => api.put(`/admin/locations/${locationId}/floor-plan-markers`, { markers }),
  list: () => api.get('/admin/floorplans'),
  detail: (id) => api.get(`/admin/floorplans/${id}`),
  create: (file, payload) => {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(payload || {})) {
      if (value !== undefined && value !== null) form.append(key, String(value));
    }
    return api.post('/admin/floorplans', form, { timeout: 180000 });
  },
  update: (id, payload) => api.patch(`/admin/floorplans/${id}`, payload),
  remove: (id) => api.delete(`/admin/floorplans/${id}`),
  addMarker: (planId, payload, config = {}) => api.post(`/admin/floorplans/${planId}/markers`, payload, config),
  updateMarker: (planId, markerId, payload) => api.patch(`/admin/floorplans/${planId}/markers/${markerId}`, payload),
  removeMarker: (planId, markerId) => api.delete(`/admin/floorplans/${planId}/markers/${markerId}`),
  // 图上“选资产”：该平面图所在区域下、尚未在这张图上标注过的资产
  placeableAssets: (planId, params = {}) => api.get(`/admin/floorplans/${planId}/assets`, { params }),
  // <img> 标签无法带 Authorization 头，管理端底图通过 ?token= 鉴权（后端只接受同一 JWT）。
  imageUrl: (id, { admin = false } = {}) => {
    if (!admin) return `/api/public/floorplans/${id}/image`;
    const token = localStorage.getItem(TOKEN_KEY);
    return `/api/admin/floorplans/${id}/image${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },
};

export const groupApi = {
  list: (params) => api.get('/public/groups', { params }),
  detail: (id) => api.get(`/public/groups/${id}`),
  create: (payload) => api.post('/admin/groups', payload),
  update: (id, payload) => api.patch(`/admin/groups/${id}`, payload),
  remove: (id) => api.delete(`/admin/groups/${id}`),
  addMember: (id, assetId) => api.post(`/admin/groups/${id}/members`, { assetId }),
  removeMember: (id, assetId) => api.delete(`/admin/groups/${id}/members/${assetId}`),
  setPrimary: (id, assetId) => api.post(`/admin/groups/${id}/primary`, { assetId }),
};

export const dictApi = {
  codeTypes: () => api.get('/admin/code-types'),
  createCodeType: (payload) => api.post('/admin/code-types', payload),
  updateCodeType: (id, payload) => api.patch(`/admin/code-types/${id}`, payload),
  deleteCodeType: (id) => api.delete(`/admin/code-types/${id}`),
  assetTypes: () => api.get('/admin/asset-types'),
  createAssetType: (payload) => api.post('/admin/asset-types', payload),
  updateAssetType: (id, payload) => api.patch(`/admin/asset-types/${id}`, payload),
  deleteAssetType: (id) => api.delete(`/admin/asset-types/${id}`),
  statuses: () => api.get('/admin/statuses'),
  createStatus: (payload) => api.post('/admin/statuses', payload),
  updateStatus: (id, payload) => api.patch(`/admin/statuses/${id}`, payload),
  deleteStatus: (id) => api.delete(`/admin/statuses/${id}`),
  tree: (table) => api.get(`/admin/${table}`),
  createNode: (table, payload, config = {}) => api.post(`/admin/${table}`, payload, config),
  updateNode: (table, id, payload) => api.patch(`/admin/${table}/${id}`, payload),
  deleteNode: (table, id) => api.delete(`/admin/${table}/${id}`),
  areaLocationTemplate: () => downloadFile('/admin/area-locations/template', {}, '区域位置导入模板.xlsx'),
  exportAreaLocations: () => downloadFile('/admin/area-locations/export', {}, '区域位置.xlsx'),
  importAreaLocations: async (file) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/admin/area-locations/import', form, { timeout: 300000 });
  },
  prefixes: (config = {}) => api.get('/admin/prefixes', config),
  createPrefix: (payload) => api.post('/admin/prefixes', payload),
  updatePrefix: (id, payload) => api.patch(`/admin/prefixes/${id}`, payload),
  deletePrefix: (id) => api.delete(`/admin/prefixes/${id}`),
  fields: () => api.get('/admin/fields'),
  createField: (payload) => api.post('/admin/fields', payload),
  updateField: (id, payload) => api.patch(`/admin/fields/${id}`, payload),
  deleteField: (id) => api.delete(`/admin/fields/${id}`),
  typeFields: (typeId) => api.get(`/admin/types/${typeId}/fields`),
  saveTypeFields: (typeId, fields) => api.put(`/admin/types/${typeId}/fields`, { fields }),
};

export const userApi = {
  list: (params) => api.get('/admin/users', { params }),
  create: (payload) => api.post('/admin/users', payload),
  update: (id, payload) => api.patch(`/admin/users/${id}`, payload),
  resetPassword: (id, newPassword) => api.post(`/admin/users/${id}/reset-password`, { newPassword }),
};

export const statsApi = {
  get: () => api.get('/public/stats'),
};

export const attachmentApi = {
  remove: (id) => api.delete(`/admin/attachments/${id}`),
  upload: uploadFile,
};

export { uploadFile, downloadFile };
