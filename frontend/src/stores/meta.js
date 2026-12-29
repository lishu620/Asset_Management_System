import { defineStore } from 'pinia';
import { dictApi, metaApi } from '@/api/index.js';
import { buildTree, readStorage, writeStorage } from '@/utils/index.js';
import { scopedStorageKey } from '@/utils/runtime.js';

const META_CACHE_KEY = scopedStorageKey('asset_meta_cache_v1');

function normalizeTemplates(raw) {
  const byType = new Map();
  for (const item of raw || []) {
    const list = byType.get(Number(item.assetTypeId)) || [];
    list.push({
      fieldId: Number(item.id),
      key: item.key,
      label: item.label,
      dataType: item.dataType,
      options: item.options || [],
      required: Boolean(item.required),
      showInList: item.showInList !== false,
      sortOrder: item.sortOrder ?? 0,
    });
    byType.set(Number(item.assetTypeId), list);
  }
  for (const list of byType.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.fieldId - b.fieldId);
  }
  return byType;
}

function applyMeta(store, data) {
  store.statuses = data.statuses || [];
  store.assetTypes = data.assetTypes || [];
  store.departments = data.departments || [];
  store.areas = data.areas || [];
  store.locations = data.locations || [];
  store.templatesByType = normalizeTemplates(data.fieldTemplates);
  store.loaded = true;
}

export const useMetaStore = defineStore('meta', {
  state: () => ({
    statuses: [],
    assetTypes: [],
    departments: [],
    areas: [],
    locations: [],
    templatesByType: new Map(),
    codeTypes: [],
    loaded: false,
    loading: null,
    refreshing: false,
    fromCache: false,
    cachedAt: null,
  }),
  getters: {
    activeStatuses: (state) => state.statuses.filter((s) => s.isActive),
    activeAssetTypes: (state) => state.assetTypes.filter((t) => t.isActive),
    activeCodeTypes: (state) => state.codeTypes.filter((t) => t.isActive),
    codeTypeMap: (state) => new Map(state.codeTypes.map((t) => [Number(t.id), t])),
    departmentTree: (state) => buildTree(state.departments),
    areaTree: (state) => buildTree(state.areas),
    locationTree: (state) => buildTree(state.locations),
    typeMap: (state) => new Map(state.assetTypes.map((t) => [Number(t.id), t])),
    statusMap: (state) => new Map(state.statuses.map((s) => [Number(s.id), s])),
    departmentMap: (state) => new Map(state.departments.map((d) => [Number(d.id), d])),
    areaMap: (state) => new Map(state.areas.map((d) => [Number(d.id), d])),
    locationMap: (state) => new Map(state.locations.map((d) => [Number(d.id), d])),
    fieldsForType: (state) => (typeId) => state.templatesByType.get(Number(typeId)) || [],
    locationsForArea: (state) => (areaId) => state.locations.filter((loc) => Number(loc.areaId) === Number(areaId)),
    listFields: (state) => {
      const seen = new Map();
      for (const list of state.templatesByType.values()) {
        for (const field of list) {
          if (field.showInList && !seen.has(field.fieldId)) seen.set(field.fieldId, field);
        }
      }
      return [...seen.values()].sort((a, b) => a.sortOrder - b.sortOrder);
    },
  },
  actions: {
    async fetch(force = false) {
      if (this.loading) return this.loading;
      if (this.loaded && !force) return;
      const cached = readStorage(META_CACHE_KEY, null);
      if (!force && cached?.data) {
        applyMeta(this, cached.data);
        this.fromCache = true;
        this.cachedAt = cached.savedAt || null;
        if (navigator.onLine) this.refreshInBackground();
        return;
      }
      this.loading = metaApi.get({ silent: !navigator.onLine, timeout: 10000 })
        .then((data) => {
          applyMeta(this, data);
          this.fromCache = false;
          this.cachedAt = null;
          writeStorage(META_CACHE_KEY, {
            savedAt: new Date().toISOString(),
            data,
          });
        })
        .catch((err) => {
          if (!cached?.data) throw err;
          applyMeta(this, cached.data);
          this.fromCache = true;
          this.cachedAt = cached.savedAt || null;
        })
        .finally(() => { this.loading = null; });
      return this.loading;
    },
    async refreshInBackground() {
      if (this.refreshing || !navigator.onLine) return;
      this.refreshing = true;
      try {
        const data = await metaApi.get({ silent: true, timeout: 5000 });
        applyMeta(this, data);
        this.fromCache = false;
        this.cachedAt = null;
        writeStorage(META_CACHE_KEY, {
          savedAt: new Date().toISOString(),
          data,
        });
      } catch {
        // 弱网时继续使用缓存；401 由请求拦截器统一处理
      } finally {
        this.refreshing = false;
      }
    },
    // 编号类型只有登录用户能读取（需操作员权限），因此与公开基础数据分开加载。
    async fetchCodeTypes(force = false) {
      if (this.codeTypes.length && !force) return;
      const types = await dictApi.codeTypes();
      this.codeTypes = (types || []).map((t) => ({
        ...t,
        isActive: t.isActive === true || t.isActive === 1,
      }));
    },
    statusName(id) {
      return this.statusMap.get(Number(id))?.name || '—';
    },
    typeName(id) {
      return this.typeMap.get(Number(id))?.name || '—';
    },
  },
});
