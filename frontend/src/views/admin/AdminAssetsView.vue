<template>
  <div class="admin-assets">
    <div class="admin-heading">
      <div class="heading-copy">
        <span class="eyebrow">ASSET MANAGEMENT</span>
        <h1>资产管理</h1>
        <p v-if="auth.isOperator">录入、维护资产主数据与照片；点击行查看详情，行尾按钮进入编辑。</p>
        <p v-else>管理员对资产菜单只读，可查看列表、详情、统计与操作履历，不能编辑、删除或修改状态。</p>
      </div>
      <div class="heading-actions">
        <el-badge
          v-if="auth.isOperator"
          :value="offline.pendingCount"
          :hidden="!offline.pendingCount"
          class="offline-entry-badge"
        >
          <el-button class="offline-entry-btn" @click="offlineVisible = true">
            <el-icon><UploadFilled /></el-icon>离线上传
          </el-button>
        </el-badge>
        <router-link v-if="auth.isOperator" to="/admin/import">
          <el-button>
            <el-icon><Upload /></el-icon>导入
          </el-button>
        </router-link>
        <el-button v-if="auth.isOperator" :loading="exporting" @click="handleExport">
          <el-icon><Download /></el-icon>导出
        </el-button>
        <el-button v-if="auth.isOperator" type="primary" class="create-btn" @click="openCreate">
          <el-icon><Plus /></el-icon>新增资产
        </el-button>
      </div>
    </div>

    <div v-if="!offline.online && auth.isOperator" class="offline-banner">
      <el-icon><WarningFilled /></el-icon>
      <div class="offline-banner-copy">
        <strong>当前处于离线状态</strong>
        <span>仍可新增资产，保存后会先留在手机；保持页面打开时联网会自动上传，也可在“离线上传”中手动上传。</span>
        <span v-if="!secureOffline" class="offline-insecure">
          当前不是 HTTPS 访问：断网后请勿刷新或关闭页面，否则可能无法重新打开应用。
        </span>
      </div>
      <el-button link type="primary" @click="offlineVisible = true">
        查看离线上传<template v-if="offline.pendingCount">（{{ offline.pendingCount }}）</template>
      </el-button>
    </div>
    <div v-else-if="auth.isOperator && offline.pendingCount" class="offline-banner pending">
      <el-icon><UploadFilled /></el-icon>
      <div class="offline-banner-copy">
        <strong>手机上有 {{ offline.pendingCount }} 条离线资产待上传</strong>
        <span>{{ offline.syncing ? '正在上传，请保持页面打开。' : '网络可用，可立即上传；上传失败时可在列表中查看原因。' }}</span>
      </div>
      <el-button link type="primary" @click="offlineVisible = true">
        打开离线上传
      </el-button>
    </div>

    <div v-if="!auth.canWriteAssets" class="readonly-banner">
      <el-icon><View /></el-icon>
      <span>只读模式：管理员不能修改资产，如需调整请联系操作员。</span>
    </div>

    <div class="filter-card">
      <AssetFilters v-model="filters" @change="onFilterChange" />
    </div>

    <div class="toolbar-row">
      <div class="toolbar-left">
        <span class="list-title">资产列表</span>
        <span class="list-count">{{ total }} 台</span>
        <span v-if="listStale" class="stale-tag">离线缓存</span>
        <el-button
          v-if="auth.isOperator && selectedRows.length"
          type="primary"
          plain
          size="small"
          class="bulk-btn"
          @click="openBulk"
        >
          <el-icon><Edit /></el-icon>
          批量修改（{{ selectedRows.length }}）
        </el-button>
      </div>
      <div class="toolbar-right">
        <el-button circle class="refresh-btn" title="刷新" :loading="loading" @click="load">
          <el-icon><Refresh /></el-icon>
        </el-button>
        <el-dropdown trigger="click" :disabled="printing || !rows.length" @command="handlePrint">
          <el-button :loading="printing" class="print-btn" title="打印当前列表">
            <el-icon><Printer /></el-icon>打印
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="page" :disabled="!rows.length">
                打印当前页（{{ rows.length }} 台）
              </el-dropdown-item>
              <el-dropdown-item command="all" :disabled="!total">
                打印全部筛选结果（{{ total }} 台）
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <ColumnSettings v-model="visibleKeys" :columns="allColumns" />
      </div>
    </div>

    <div class="table-card">
      <AssetTable
        ref="tableComponent"
        :items="rows"
        :loading="loading"
        :columns="visibleColumns"
        :selectable="auth.isOperator"
        :can-edit="auth.isOperator"
        empty-title="暂无资产"
        empty-text="可调整筛选条件，或点击右上角“新增资产”开始录入。"
        @open="openDetail"
        @edit="openEdit"
        @selection-change="onSelectionChange"
        @sort-change="handleSort"
      />
      <div class="table-footer">
        <span class="summary">共 {{ total }} 台资产 · 当前第 {{ page }} 页</span>
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50, 100]"
          layout="sizes, prev, pager, next"
          background
          @current-change="load"
          @size-change="onSizeChange"
        />
      </div>
    </div>

    <el-dialog v-model="bulkVisible" title="批量修改资产" width="540px" class="bulk-dialog">
      <div class="bulk-intro">
        已选择 <strong>{{ selectedRows.length }}</strong> 台资产。批量修改仅作用于选中资产，不会联动资产组。
      </div>

      <div class="bulk-field">
        <div class="bulk-field-head">
          <el-switch v-model="bulk.departmentEnabled" size="small" />
          <span>修改部门</span>
          <small>留空表示清空部门</small>
        </div>
        <el-tree-select
          v-if="bulk.departmentEnabled"
          v-model="bulk.departmentId"
          :data="meta.departmentTree"
          :props="{ label: 'name', children: 'children' }"
          node-key="id"
          check-strictly
          clearable
          filterable
          :render-after-expand="false"
          placeholder="选择部门（可清空）"
          style="width: 100%"
        />
      </div>

      <div class="bulk-field">
        <div class="bulk-field-head">
          <el-switch v-model="bulk.areaEnabled" size="small" />
          <span>修改区域</span>
          <small>留空表示清空区域，原位置会一并清空</small>
        </div>
        <el-tree-select
          v-if="bulk.areaEnabled"
          v-model="bulk.areaId"
          :data="meta.areaTree"
          :props="{ label: 'name', children: 'children' }"
          node-key="id"
          check-strictly
          clearable
          filterable
          :render-after-expand="false"
          placeholder="选择区域（可清空）"
          style="width: 100%"
        />
      </div>

      <div class="bulk-field">
        <div class="bulk-field-head">
          <el-switch v-model="bulk.locationEnabled" size="small" />
          <span>修改位置</span>
          <small>位置必须属于所选区域</small>
        </div>
        <el-select
          v-if="bulk.locationEnabled"
          v-model="bulk.locationId"
          clearable
          filterable
          :disabled="!bulk.areaEnabled || !bulk.areaId"
          :placeholder="bulk.areaEnabled && bulk.areaId ? '选择位置（可清空）' : '请先启用并选择区域'"
          style="width: 100%"
        >
          <el-option v-for="location in bulkLocationOptions" :key="location.id" :label="locationLabel(location)" :value="location.id" />
        </el-select>
      </div>

      <div class="bulk-field">
        <div class="bulk-field-head">
          <el-switch v-model="bulk.statusEnabled" size="small" />
          <span>修改状态</span>
          <small>状态为必选</small>
        </div>
        <el-select
          v-if="bulk.statusEnabled"
          v-model="bulk.statusId"
          placeholder="选择新状态"
          style="width: 100%"
        >
          <el-option v-for="s in statusOptions" :key="s.id" :label="s.name" :value="s.id">
            <span class="status-option-dot" :style="{ background: s.color }" />{{ s.name }}
          </el-option>
        </el-select>
      </div>

      <template #footer>
        <el-button @click="bulkVisible = false">取消</el-button>
        <el-button type="primary" :loading="bulkSaving" @click="applyBulk">应用修改</el-button>
      </template>
    </el-dialog>

    <AssetDetailDrawer
      v-model="detailVisible"
      :asset-id="detailAssetId"
      @edit="openEdit"
    />

    <AssetEditDrawer
      ref="editDrawer"
      v-model="editVisible"
      :asset-id="editAssetId"
      :draft-id="editDraftId"
      @saved="onSaved"
      @deleted="onDeleted"
    />

    <OfflineSyncDrawer
      v-if="auth.isOperator"
      v-model="offlineVisible"
      @edit="openOfflineDraft"
    />

    <button
      v-if="auth.isOperator"
      type="button"
      class="mobile-fab"
      aria-label="新增资产"
      @click="openCreate"
    >
      <el-icon><Plus /></el-icon>
      <span>新增资产</span>
    </button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import AssetFilters from '@/components/AssetFilters.vue';
import AssetTable from '@/components/AssetTable.vue';
import ColumnSettings from '@/components/ColumnSettings.vue';
import AssetDetailDrawer from '@/components/AssetDetailDrawer.vue';
import AssetEditDrawer from '@/components/AssetEditDrawer.vue';
import OfflineSyncDrawer from '@/components/OfflineSyncDrawer.vue';
import { assetApi } from '@/api/index.js';
import { useAuthStore } from '@/stores/auth.js';
import { useMetaStore } from '@/stores/meta.js';
import { useOfflineSyncStore } from '@/stores/offlineSync.js';
import { locationLabel, readStorage, writeStorage } from '@/utils/index.js';
import { scopedStorageKey } from '@/utils/runtime.js';
import {
  buildAssetPrintHtml, describeAssetFilters, describeSort, fetchAssetsForPrint,
  openPrintWindow, printViaIframe, writePrintWindow,
} from '@/utils/assetPrint.js';

const auth = useAuthStore();
const meta = useMetaStore();
const offline = useOfflineSyncStore();
const router = useRouter();

const filters = ref({
  keyword: '',
  statusIds: [],
  typeIds: [],
  codeTypeIds: [],
  departmentId: null,
  areaId: null,
  locationId: null,
});
const rows = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const loading = ref(false);
const exporting = ref(false);
const printing = ref(false);
const selectedRows = ref([]);
const tableComponent = ref(null);
const sortState = ref(readStorage('asset_sort_admin', { sortBy: 'internal_code', sortOrder: 'asc' }));

const detailVisible = ref(false);
const detailAssetId = ref(null);
const editVisible = ref(false);
const editAssetId = ref(null);
const editDraftId = ref(null);
const editDrawer = ref(null);
const offlineVisible = ref(false);
const listStale = ref(false);

const LIST_CACHE_KEY = scopedStorageKey('asset_list_cache_admin_v1');
const secureOffline = typeof window !== 'undefined' && (
  window.isSecureContext || ['localhost', '127.0.0.1'].includes(window.location.hostname)
);

const bulkVisible = ref(false);
const bulkSaving = ref(false);
const bulk = reactive({
  departmentEnabled: false,
  departmentId: null,
  areaEnabled: false,
  areaId: null,
  locationEnabled: false,
  locationId: null,
  statusEnabled: false,
  statusId: null,
});
const bulkLocationOptions = computed(() =>
  bulk.areaEnabled && bulk.areaId
    ? meta.locations.filter((location) => Number(location.areaId) === Number(bulk.areaId))
    : [],
);
watch(
  () => bulk.areaId,
  (areaId) => {
    if (!bulk.locationId) return;
    const selected = meta.locations.find((location) => Number(location.id) === Number(bulk.locationId));
    if (!selected || Number(selected.areaId) !== Number(areaId)) bulk.locationId = null;
  },
);
watch(
  () => bulk.areaEnabled,
  (enabled) => {
    if (!enabled) bulk.locationId = null;
  },
);

const baseColumns = [
  { key: 'photo', label: '照片', width: 64, locked: true },
  { key: 'codeType', label: '编号类型', width: 108, value: (row) => row.codeType?.name || '' },
  { key: 'internalCode', label: '内部编号', width: 146, sortable: true },
  { key: 'name', label: '资产名称', width: 200, minWidth: 170, sortable: true },
  { key: 'type', label: '类型', width: 88 },
  { key: 'status', label: '状态', width: 106 },
  { key: 'department', label: '部门', width: 132 },
  { key: 'area', label: '区域', width: 104, defaultVisible: false },
  { key: 'location', label: '位置', width: 126 },
  { key: 'model', label: '型号', width: 140, defaultVisible: false },
  { key: 'financeCode', label: '财务编号', width: 128, sortable: true },
  { key: 'group', label: '资产组', width: 140, defaultVisible: false },
];

const allColumns = computed(() => [
  ...baseColumns,
  ...meta.listFields.map((field) => ({
    key: `field_${field.fieldId}`,
    fieldId: field.fieldId,
    label: field.label,
    width: 132,
    defaultVisible: false,
  })),
]);

const defaultVisibleKeys = computed(() => allColumns.value.filter((c) => c.defaultVisible !== false).map((c) => c.key));
const storedColumnKeys = readStorage('asset_columns_admin', null);
const visibleKeys = ref(storedColumnKeys || defaultVisibleKeys.value);
watch(visibleKeys, (value) => writeStorage('asset_columns_admin', value), { deep: true });
function ensureLockedColumns(keys, columns = allColumns.value) {
  const valid = new Set(columns.map((c) => c.key));
  const locked = columns.filter((c) => c.locked).map((c) => c.key);
  return [...new Set([...locked, ...keys.filter((key) => valid.has(key))])];
}
watch(allColumns, (columns) => {
  if (!meta.loaded) return;
  visibleKeys.value = ensureLockedColumns(visibleKeys.value, columns);
});
const visibleColumns = computed(() => allColumns.value.filter((c) => visibleKeys.value.includes(c.key)));

const statusOptions = computed(() => meta.activeStatuses);

async function load() {
  loading.value = true;
  const cached = readStorage(LIST_CACHE_KEY, null);
  if (!rows.value.length && cached?.items) {
    rows.value = cached.items;
    total.value = Number(cached.total || cached.items.length);
    listStale.value = true;
  }
  try {
    const data = await assetApi.list({
      ...filters.value,
      page: page.value,
      pageSize: pageSize.value,
      sortBy: sortState.value.sortBy,
      sortOrder: sortState.value.sortOrder,
    }, { silent: !offline.online, timeout: 10000 });
    rows.value = data.items;
    total.value = data.total;
    selectedRows.value = [];
    listStale.value = false;
    writeStorage(LIST_CACHE_KEY, {
      savedAt: new Date().toISOString(),
      items: data.items,
      total: data.total,
    });
  } catch (err) {
    if (cached?.items) {
      rows.value = cached.items;
      total.value = Number(cached.total || cached.items.length);
      selectedRows.value = [];
      listStale.value = true;
    } else {
      rows.value = [];
      total.value = 0;
      listStale.value = false;
    }
  } finally {
    loading.value = false;
  }
}

function onFilterChange() {
  page.value = 1;
  load();
}

function onSizeChange() {
  page.value = 1;
  load();
}

function handleSort({ field, order }) {
  const map = { internalCode: 'internal_code', name: 'name', financeCode: 'finance_code' };
  sortState.value = {
    sortBy: map[field] || 'internal_code',
    sortOrder: order === 'desc' ? 'desc' : 'asc',
  };
  writeStorage('asset_sort_admin', sortState.value);
  page.value = 1;
  load();
}

function onSelectionChange(records) {
  selectedRows.value = records;
}

function openDetail(asset) {
  if (!offline.online) {
    ElMessage.warning('离线时无法加载资产详情，请联网后重试；仍可新增资产并保存到手机');
    return;
  }
  detailAssetId.value = asset.id;
  detailVisible.value = true;
}

function openEdit(asset) {
  if (!offline.online) {
    ElMessage.warning('离线时无法编辑已有资产，请联网后重试；仍可新增资产并保存到手机');
    return;
  }
  detailVisible.value = false;
  editAssetId.value = asset?.id ?? null;
  editDraftId.value = null;
  editVisible.value = true;
}

function openCreate() {
  editAssetId.value = null;
  editDraftId.value = null;
  editVisible.value = true;
}

function openOfflineDraft(draftId) {
  offlineVisible.value = false;
  editAssetId.value = null;
  editDraftId.value = draftId;
  editVisible.value = true;
}

async function onSaved(result) {
  await offline.refresh();
  if (result?.offline) return;
  if (offline.online) {
    await load();
    meta.fetch(true).catch(() => {});
  }
}

async function onDeleted(assetId) {
  detailVisible.value = false;
  if (assetId != null) removeAssetFromList(assetId);
  await load();
  meta.fetch(true).catch(() => {});
}

function removeAssetFromList(assetId) {
  const id = Number(assetId);
  const before = rows.value.length;
  rows.value = rows.value.filter((row) => Number(row.id) !== id);
  if (rows.value.length !== before && total.value > 0) total.value -= 1;
  selectedRows.value = selectedRows.value.filter((row) => Number(row.id) !== id);
  const cached = readStorage(LIST_CACHE_KEY, null);
  if (!cached?.items) return;
  const items = cached.items.filter((row) => Number(row.id) !== id);
  if (items.length === cached.items.length) return;
  writeStorage(LIST_CACHE_KEY, {
    ...cached,
    items,
    total: Math.max(0, Number(cached.total || cached.items.length) - 1),
  });
}

onBeforeRouteLeave(async () => {
  if (!auth.isAuthenticated) return true;
  if (!editVisible.value || !editDrawer.value?.hasUnsavedChanges?.()) return true;
  try {
    await ElMessageBox.confirm(
      '当前资产表单尚未保存，离开页面将丢失已填写的内容。',
      '未保存的修改',
      { type: 'warning', confirmButtonText: '离开页面', cancelButtonText: '继续填写' },
    );
    return true;
  } catch {
    return false;
  }
});

function openBulk() {
  if (!selectedRows.value.length) return;
  bulk.departmentEnabled = false;
  bulk.departmentId = null;
  bulk.areaEnabled = false;
  bulk.areaId = null;
  bulk.locationEnabled = false;
  bulk.locationId = null;
  bulk.statusEnabled = false;
  bulk.statusId = null;
  bulkVisible.value = true;
}

async function applyBulk() {
  if (!bulk.departmentEnabled && !bulk.areaEnabled && !bulk.locationEnabled && !bulk.statusEnabled) {
    ElMessage.warning('请至少开启一项要修改的内容');
    return;
  }
  if (bulk.locationEnabled && (!bulk.areaEnabled || !bulk.areaId)) {
    ElMessage.warning('修改位置时，请同时启用并选择区域');
    return;
  }
  if (bulk.statusEnabled && !bulk.statusId) {
    ElMessage.warning('请选择要修改的资产状态');
    return;
  }
  const payload = { ids: selectedRows.value.map((row) => row.id) };
  if (bulk.departmentEnabled) payload.departmentId = bulk.departmentId ?? null;
  if (bulk.areaEnabled) payload.areaId = bulk.areaId ?? null;
  if (bulk.locationEnabled) payload.locationId = bulk.locationId ?? null;
  if (bulk.statusEnabled) payload.statusId = bulk.statusId;
  bulkSaving.value = true;
  const affectedPrimaries = selectedRows.value.filter((row) => row.group?.isPrimary);
  const newStatusName = bulk.statusEnabled
    ? statusOptions.value.find((status) => status.id === bulk.statusId)?.name || ''
    : '';
  try {
    const result = await assetApi.bulkUpdate(payload);
    ElMessage.success(`已更新 ${result.updated} 台资产`);
    bulkVisible.value = false;
    tableComponent.value?.clearSelection?.();
    selectedRows.value = [];
    await load();
    if (affectedPrimaries.length && /退役|报废/.test(newStatusName)) {
      setTimeout(async () => {
        try {
          await ElMessageBox.confirm(
            `本次修改涉及 ${affectedPrimaries.length} 台资产组主设备，其状态已变更为“${newStatusName}”。是否前往资产组更换主设备？`,
            '主设备提醒',
            { type: 'warning', confirmButtonText: '前往资产组', cancelButtonText: '暂不处理' },
          );
          router.push('/admin/groups');
        } catch { /* 用户选择暂不处理 */ }
      }, 300);
    }
  } catch {
    // 拦截器提示
  } finally {
    bulkSaving.value = false;
  }
}

function exportParams() {
  return {
    keyword: filters.value.keyword || undefined,
    statusIds: filters.value.statusIds,
    typeIds: filters.value.typeIds,
    codeTypeIds: filters.value.codeTypeIds,
    departmentId: filters.value.departmentId || undefined,
    areaId: filters.value.areaId || undefined,
    locationId: filters.value.locationId || undefined,
  };
}

async function handleExport() {
  exporting.value = true;
  try {
    const result = await assetApi.exportFile(exportParams());
    ElMessage.success(`已导出 ${result.count ?? total.value} 条资产`);
  } catch {
    // 拦截器提示
  } finally {
    exporting.value = false;
  }
}

async function handlePrint(command) {
  if (printing.value) return;
  if (command === 'page' && !rows.value.length) {
    ElMessage.warning('当前页没有可打印的资产');
    return;
  }
  if (command === 'all' && !total.value) {
    ElMessage.warning('当前筛选结果为空');
    return;
  }

  printing.value = true;
  const win = openPrintWindow('资产台账 - 打印');
  try {
    let printRows = rows.value;
    let printTotal = total.value;
    let truncated = false;

    if (command === 'all') {
      const result = await fetchAssetsForPrint(assetApi.list, filters.value, sortState.value);
      printRows = result.rows;
      printTotal = result.total;
      truncated = result.truncated;
    }

    if (!printRows.length) {
      win?.close();
      ElMessage.warning('当前筛选结果为空');
      return;
    }
    if (win && win.closed) return;

    const html = buildAssetPrintHtml({
      title: '资产台账',
      subtitle: '内部资产管理系统',
      columns: visibleColumns.value,
      rows: printRows,
      total: printTotal,
      scope: command,
      truncated,
      filterSummary: describeAssetFilters(filters.value, meta),
      sortLabel: describeSort(sortState.value),
    });

    if (win) {
      writePrintWindow(win, html);
    } else {
      printViaIframe(html);
      ElMessage.info('已通过后台打印，请在打印对话框中选择打印机');
    }
  } catch (err) {
    if (win && !win.closed) win.close();
    ElMessage.error(err.message || '打印准备失败');
  } finally {
    printing.value = false;
  }
}

function handleOfflineSyncCompleted() {
  if (offline.online) load();
}

onMounted(async () => {
  offline.init();
  window.addEventListener('offline-sync:completed', handleOfflineSyncCompleted);
  try {
    await meta.fetch();
    await meta.fetchCodeTypes().catch(() => {});
  } catch {
    // 离线且没有基础数据缓存时，列表仍尝试使用上次缓存
  }
  if (!storedColumnKeys) visibleKeys.value = defaultVisibleKeys.value;
  if (!visibleKeys.value.length) visibleKeys.value = defaultVisibleKeys.value;
  visibleKeys.value = ensureLockedColumns(visibleKeys.value);
  await load();
});

onBeforeUnmount(() => {
  window.removeEventListener('offline-sync:completed', handleOfflineSyncCompleted);
});
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
.heading-copy .eyebrow { font-size: 9px; letter-spacing: 0.22em; font-weight: 700; color: var(--brand-600); }
.heading-copy h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -0.03em; color: var(--ink); }
.heading-copy p { margin: 0; font-size: 12.5px; color: var(--muted); max-width: 720px; line-height: 1.6; }
.heading-actions { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
.readonly-banner {
  display: flex; align-items: center; gap: 7px;
  margin-bottom: 14px; padding: 9px 13px;
  border: 1px solid #dbeafe; background: #f0f7ff; color: #1e5aa8;
  border-radius: 9px; font-size: 12px;
}
.offline-entry-badge { display: inline-flex; }
.offline-entry-btn { color: #0f766e; border-color: #99f6e4; background: #f0fdfa; }
.offline-entry-btn:hover { color: #0d9488; border-color: #5eead4; background: #ecfdf5; }
.offline-banner {
  display: flex; align-items: center; gap: 9px; flex-wrap: wrap;
  margin-bottom: 14px; padding: 10px 13px;
  border: 1px solid #fde68a; background: #fffbeb; color: #92400e;
  border-radius: 9px; font-size: 12px;
}
.offline-banner.pending { border-color: #99f6e4; background: #f0fdfa; color: #0f766e; }
.offline-banner > .el-icon { flex: none; font-size: 17px; }
.offline-banner-copy { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.offline-banner-copy strong { font-size: 12.5px; }
.offline-banner-copy span { font-size: 11.5px; color: inherit; opacity: 0.92; line-height: 1.5; }
.offline-banner-copy .offline-insecure { color: #b91c1c; opacity: 1; font-weight: 500; }
.stale-tag {
  font-size: 10.5px; color: #92400e; background: #fffbeb;
  border: 1px solid #fde68a; border-radius: 999px; padding: 2px 7px;
}
.toolbar-left { display: flex; align-items: center; gap: 9px; }
.list-title { font-size: 15px; font-weight: 600; color: var(--ink); }
.list-count { font-size: 11px; color: var(--brand-700); background: #eef4fe; border-radius: 999px; padding: 2px 8px; }
.bulk-btn { margin-left: 5px; }
.refresh-btn { color: #64748b; border-color: var(--border-strong); }
.bulk-intro {
  font-size: 12.5px; color: #475569; background: #f8fafc;
  border: 1px solid #eef2f7; border-radius: 8px; padding: 10px 12px; margin-bottom: 16px;
}
.bulk-intro strong { color: var(--brand-700); }
.bulk-field { margin-bottom: 16px; }
.bulk-field-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12.5px; color: #334155; }
.bulk-field-head small { margin-left: auto; font-size: 10.5px; color: var(--muted-light); }
.status-option-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
.mobile-fab { display: none; }
@media (max-width: 800px) {
  .admin-heading { flex-direction: column; align-items: flex-start; }
}
@media (max-width: 700px) {
  .admin-heading { gap: 12px; margin-bottom: 14px; }
  .heading-copy h1 { font-size: 21px; }
  .heading-actions { width: 100%; }
  .create-btn { display: none; }
  .table-card { padding: 4px 4px 10px; }
  .table-footer { gap: 10px; }
  .mobile-fab {
    display: inline-flex;
    position: fixed;
    right: 14px;
    bottom: calc(70px + env(safe-area-inset-bottom, 0px));
    z-index: 150;
    align-items: center;
    gap: 6px;
    height: 50px;
    padding: 0 18px;
    border: 0;
    border-radius: 999px;
    background: linear-gradient(135deg, var(--brand-600), var(--brand-500));
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    box-shadow: 0 10px 24px rgba(37, 99, 235, 0.32);
  }
  .mobile-fab .el-icon { font-size: 18px; }
  .mobile-fab:active { transform: scale(0.97); }
}
</style>
