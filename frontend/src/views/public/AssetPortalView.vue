<template>
  <div class="portal">
    <div class="page-shell">
      <section class="portal-hero fade-up">
        <div class="hero-copy">
          <span class="eyebrow">COMPANY ASSET LEDGER</span>
          <h1>全公司资产，<em>一屏尽览</em></h1>
          <p>
            无需登录即可查询全部在册资产、照片、归属与套视图。
            内部编号唯一，财务编号可关联多台设备，状态由操作员实时维护。
          </p>
          <div class="hero-meta">
            <span><el-icon><CircleCheck /></el-icon>匿名只读</span>
            <span><el-icon><Lock /></el-icon>内网访问</span>
            <span><el-icon><Clock /></el-icon>登录可查操作履历</span>
          </div>
        </div>

        <div class="hero-stats">
          <button type="button" class="hero-stat" @click="viewMode = 'assets'">
            <span class="stat-icon blue"><el-icon><Box /></el-icon></span>
            <div>
              <strong>{{ stats ? stats.totalAssets : '—' }}</strong>
              <small>在册资产</small>
            </div>
          </button>
          <button type="button" class="hero-stat" @click="goGroups">
            <span class="stat-icon purple"><el-icon><Collection /></el-icon></span>
            <div>
              <strong>{{ stats ? stats.groupCount : '—' }}</strong>
              <small>资产组</small>
            </div>
          </button>
          <button type="button" class="hero-stat" @click="switchFinance">
            <span class="stat-icon teal"><el-icon><Tickets /></el-icon></span>
            <div>
              <strong>{{ stats ? stats.financeGroupCount : '—' }}</strong>
              <small>财务编号组</small>
            </div>
          </button>
        </div>
      </section>

      <div class="view-bar">
        <div class="segmented">
          <button type="button" :class="{ active: viewMode === 'assets' }" @click="viewMode = 'assets'">
            <el-icon><List /></el-icon>
            全部资产
            <span class="seg-count">{{ assetTotal }}</span>
          </button>
          <button type="button" :class="{ active: viewMode === 'finance' }" @click="switchFinance">
            <el-icon><Tickets /></el-icon>
            按财务编号分组
            <span class="seg-count">{{ financeTotal }}</span>
          </button>
        </div>
        <span class="view-note">
          {{ viewMode === 'assets'
            ? '点击任意行查看资产详情与照片'
            : '同一财务编号下的多台资产会自动归组展示' }}
        </span>
      </div>

      <template v-if="viewMode === 'assets'">
        <div class="filter-card">
          <AssetFilters v-model="filters" @change="onFilterChange" />
        </div>

        <div class="toolbar-row">
          <div class="result-title">
            <span>资产列表</span>
            <small v-if="hasFilters">已应用筛选</small>
          </div>
          <div class="toolbar-right">
            <el-button class="refresh-btn" circle title="刷新" :loading="loading" @click="loadAssets">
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
                  <el-dropdown-item command="all" :disabled="!assetTotal">
                    打印全部筛选结果（{{ assetTotal }} 台）
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <ColumnSettings v-model="visibleKeys" :columns="allColumns" />
          </div>
        </div>

        <div class="mobile-table-hint">左右滑动查看完整列 · 点击任意行查看详情</div>
        <div class="table-card">
          <AssetTable
            :items="rows"
            :loading="loading"
            :columns="visibleColumns"
            empty-title="暂无资产"
            empty-text="调整筛选条件，或等待操作员录入资产后再查看。"
            @open="openAsset"
            @sort-change="handleSort"
          />
          <div class="table-footer">
            <span class="summary">共 {{ assetTotal }} 台资产 · 当前第 {{ assetPage }} 页</span>
            <el-pagination
              v-model:current-page="assetPage"
              v-model:page-size="assetPageSize"
              :total="assetTotal"
              :page-sizes="[10, 20, 50, 100]"
              layout="sizes, prev, pager, next"
              background
              @current-change="loadAssets"
              @size-change="onAssetSizeChange"
            />
          </div>
        </div>
      </template>

      <template v-else>
        <div class="finance-toolbar">
          <el-input
            v-model="financeKeyword"
            class="finance-search"
            clearable
            placeholder="搜索财务编号"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <span class="finance-note">财务编号非唯一字段，可空白、可重复</span>
        </div>

        <div v-loading="financeLoading" class="finance-list">
          <div v-if="!financeLoading && !financeGroups.length" class="table-card">
            <div class="empty-block">
              <el-icon class="icon"><Tickets /></el-icon>
              <h4>暂无财务编号分组</h4>
              <p>当资产录入财务编号后，会自动出现在这里。</p>
            </div>
          </div>

          <article v-for="group in financeGroups" :key="group.financeCode" class="finance-card fade-up">
            <header class="finance-head">
              <div class="finance-title">
                <span class="finance-icon"><el-icon><Tickets /></el-icon></span>
                <div>
                  <span class="finance-label">财务编号</span>
                  <div class="finance-code mono">{{ group.financeCode }}</div>
                </div>
              </div>
              <span class="finance-count">{{ group.count }} 台资产</span>
            </header>
            <div class="finance-assets">
              <button
                v-for="asset in group.assets"
                :key="asset.id"
                type="button"
                class="finance-asset"
                @click="openAsset(asset.id)"
              >
                <span class="asset-code mono">{{ asset.internalCode }}</span>
                <span class="asset-name">{{ asset.name }}</span>
                <span class="asset-type">{{ asset.type }}</span>
                <span class="asset-dept">{{ asset.department || '未分配' }}</span>
                <span class="status-pill" :style="statusStyle(asset.status.color)">
                  <span class="dot" />{{ asset.status.name }}
                </span>
                <el-icon class="asset-arrow"><ArrowRight /></el-icon>
              </button>
            </div>
          </article>
        </div>

        <div class="finance-footer">
          <span class="summary">共 {{ financeTotal }} 个财务编号分组</span>
          <el-pagination
            v-model:current-page="financePage"
            v-model:page-size="financePageSize"
            :total="financeTotal"
            :page-sizes="[10, 20, 50]"
            layout="sizes, prev, pager, next"
            background
            @current-change="loadFinanceGroups"
            @size-change="onFinanceSizeChange"
          />
        </div>
      </template>
    </div>

    <AssetDetailDrawer
      v-model="detailVisible"
      :asset-id="selectedAssetId"
      :allow-edit="false"
      @open-asset="openAsset"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import AssetFilters from '@/components/AssetFilters.vue';
import AssetTable from '@/components/AssetTable.vue';
import ColumnSettings from '@/components/ColumnSettings.vue';
import AssetDetailDrawer from '@/components/AssetDetailDrawer.vue';
import { assetApi, statsApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';
import { readStorage, statusStyle, writeStorage } from '@/utils/index.js';
import {
  buildAssetPrintHtml, describeAssetFilters, describeSort, fetchAssetsForPrint,
  openPrintWindow, printViaIframe, writePrintWindow,
} from '@/utils/assetPrint.js';

const router = useRouter();
const route = useRoute();
const meta = useMetaStore();

const stats = ref(null);
const viewMode = ref('assets');

const filters = ref({
  keyword: '',
  statusIds: [],
  typeIds: [],
  departmentId: null,
  areaId: null,
  locationId: null,
  codeTypeIds: [],
});
// 从平面图房间跳转过来时带上 locationId / areaId 直接筛选。
for (const key of ['locationId', 'areaId']) {
  const value = Number(route.query[key]);
  if (Number.isInteger(value) && value > 0) filters.value[key] = value;
}
const hasFilters = computed(() =>
  Boolean(filters.value.keyword) ||
  filters.value.statusIds.length > 0 ||
  filters.value.typeIds.length > 0 ||
  filters.value.departmentId != null ||
  filters.value.areaId != null ||
  filters.value.locationId != null ||
  filters.value.codeTypeIds.length > 0,
);

const rows = ref([]);
const assetTotal = ref(0);
const assetPage = ref(1);
const assetPageSize = ref(20);
const loading = ref(false);
const printing = ref(false);
const sortState = ref({ sortBy: 'internal_code', sortOrder: 'asc' });

const financeKeyword = ref('');
const financeGroups = ref([]);
const financeTotal = ref(0);
const financePage = ref(1);
const financePageSize = ref(10);
const financeLoading = ref(false);

const detailVisible = ref(false);
const selectedAssetId = ref(null);

const baseColumns = [
  { key: 'photo', label: '照片', width: 64, locked: true },
  { key: 'internalCode', label: '内部编号', width: 146, sortable: true },
  { key: 'name', label: '资产名称', width: 200, minWidth: 170, sortable: true },
  { key: 'type', label: '类型', width: 88 },
  { key: 'status', label: '状态', width: 106 },
  { key: 'department', label: '部门', width: 132 },
  { key: 'area', label: '区域', width: 104 },
  { key: 'location', label: '位置', width: 126 },
  { key: 'model', label: '型号', width: 140 },
  { key: 'financeCode', label: '财务编号', width: 128, sortable: true },
  { key: 'group', label: '资产组', width: 140, defaultVisible: false },
];

const allColumns = computed(() => {
  const custom = meta.listFields.map((field) => ({
    key: `field_${field.fieldId}`,
    fieldId: field.fieldId,
    label: field.label,
    width: 132,
    defaultVisible: false,
  }));
  return [...baseColumns, ...custom];
});

const defaultVisibleKeys = computed(() => allColumns.value.filter((c) => c.defaultVisible !== false).map((c) => c.key));
const storedColumnKeys = readStorage('asset_columns_public', null);
const visibleKeys = ref(storedColumnKeys || defaultVisibleKeys.value);
watch(visibleKeys, (value) => writeStorage('asset_columns_public', value), { deep: true });
function ensureLockedColumns(keys, columns) {
  const valid = new Set(columns.map((c) => c.key));
  const locked = columns.filter((c) => c.locked).map((c) => c.key);
  return [...new Set([...locked, ...keys.filter((key) => valid.has(key))])];
}
watch(allColumns, (columns) => {
  if (!meta.loaded) return;
  visibleKeys.value = ensureLockedColumns(visibleKeys.value, columns);
});
const visibleColumns = computed(() => allColumns.value.filter((c) => visibleKeys.value.includes(c.key)));

const storedSort = readStorage('asset_sort_public', null);
if (storedSort?.sortBy) sortState.value = storedSort;

async function loadAssets() {
  loading.value = true;
  try {
    const data = await assetApi.list({
      ...filters.value,
      page: assetPage.value,
      pageSize: assetPageSize.value,
      sortBy: sortState.value.sortBy,
      sortOrder: sortState.value.sortOrder,
    });
    rows.value = data.items;
    assetTotal.value = data.total;
  } finally {
    loading.value = false;
  }
}

async function loadFinanceGroups() {
  financeLoading.value = true;
  try {
    const data = await assetApi.financeGroups({
      keyword: financeKeyword.value.trim() || undefined,
      page: financePage.value,
      pageSize: financePageSize.value,
    });
    financeGroups.value = data.items;
    financeTotal.value = data.total;
  } finally {
    financeLoading.value = false;
  }
}

async function handlePrint(command) {
  if (printing.value) return;
  if (command === 'page' && !rows.value.length) {
    ElMessage.warning('当前页没有可打印的资产');
    return;
  }
  if (command === 'all' && !assetTotal.value) {
    ElMessage.warning('当前筛选结果为空');
    return;
  }

  printing.value = true;
  const win = openPrintWindow('资产台账 - 打印');
  try {
    let printRows = rows.value;
    let printTotal = assetTotal.value;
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

function onFilterChange() {
  assetPage.value = 1;
  loadAssets();
}

function onAssetSizeChange() {
  assetPage.value = 1;
  loadAssets();
}

function onFinanceSizeChange() {
  financePage.value = 1;
  loadFinanceGroups();
}

function handleSort({ field, order }) {
  const map = { internalCode: 'internal_code', name: 'name', financeCode: 'finance_code' };
  const sortBy = map[field] || 'internal_code';
  sortState.value = { sortBy, sortOrder: order === 'desc' ? 'desc' : 'asc' };
  writeStorage('asset_sort_public', sortState.value);
  assetPage.value = 1;
  loadAssets();
}

let financeTimer = null;
watch(financeKeyword, () => {
  clearTimeout(financeTimer);
  financeTimer = setTimeout(() => {
    financePage.value = 1;
    loadFinanceGroups();
  }, 320);
});

function switchFinance() {
  viewMode.value = 'finance';
  if (!financeGroups.value.length) loadFinanceGroups();
}

function goGroups() {
  router.push('/groups');
}

function openAsset(assetOrId) {
  selectedAssetId.value = typeof assetOrId === 'object' ? assetOrId.id : assetOrId;
  detailVisible.value = true;
}

onMounted(async () => {
  await meta.fetch();
  if (!storedColumnKeys) visibleKeys.value = defaultVisibleKeys.value;
  if (!visibleKeys.value.length) visibleKeys.value = defaultVisibleKeys.value;
  visibleKeys.value = ensureLockedColumns(visibleKeys.value, allColumns.value);
  await Promise.all([loadAssets(), statsApi.get().then((data) => {
    stats.value = data;
    if (!financeGroups.value.length) financeTotal.value = data.financeGroupCount;
  }).catch(() => {})]);
});
</script>

<style scoped>
.portal { padding-bottom: 10px; }
.portal-hero {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 40px;
  padding: 36px 40px;
  border-radius: 22px;
  border: 1px solid #e2eaf8;
  background:
    radial-gradient(ellipse at 92% -10%, rgba(37, 99, 235, 0.13), transparent 48%),
    linear-gradient(135deg, #ffffff 0%, #f4f8ff 58%, #eef6ff 100%);
  overflow: hidden;
  margin-bottom: 22px;
}
.portal-hero::before {
  content: "";
  position: absolute;
  right: -70px; top: -90px;
  width: 280px; height: 280px;
  border-radius: 50%;
  border: 1px solid rgba(37, 99, 235, 0.12);
  box-shadow: 0 0 0 46px rgba(37, 99, 235, 0.035), 0 0 0 92px rgba(37, 99, 235, 0.02);
  pointer-events: none;
}
.hero-copy { flex: 1; min-width: 0; position: relative; z-index: 1; }
.eyebrow { font-size: 9.5px; font-weight: 700; letter-spacing: 0.26em; color: var(--brand-600); }
.hero-copy h1 {
  margin: 14px 0 14px;
  font-size: clamp(28px, 2.8vw, 38px);
  line-height: 1.2;
  letter-spacing: -0.035em;
  color: var(--ink);
  font-weight: 680;
}
.hero-copy h1 em { font-style: normal; color: var(--brand-600); }
.hero-copy p { max-width: 660px; margin: 0; color: var(--muted); font-size: 13.5px; line-height: 1.85; }
.hero-meta { display: flex; flex-wrap: wrap; gap: 18px; margin-top: 20px; color: #64748b; font-size: 12px; }
.hero-meta span { display: inline-flex; align-items: center; gap: 5px; }
.hero-meta .el-icon { color: var(--brand-500); }
.hero-stats {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 9px;
  width: 230px;
  flex-shrink: 0;
  position: relative;
  z-index: 1;
}
.hero-stat {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid rgba(219, 231, 253, 0.9);
  border-radius: 12px;
  cursor: pointer;
  text-align: left;
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.hero-stat:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(37, 99, 235, 0.08); border-color: #c6d8fb; }
.stat-icon {
  width: 36px; height: 36px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center; font-size: 16px;
}
.stat-icon.blue { background: #eaf2ff; color: #2563eb; }
.stat-icon.purple { background: #f3efff; color: #7c3aed; }
.stat-icon.teal { background: #e8faf7; color: #0f766e; }
.hero-stat strong { display: block; font-size: 21px; line-height: 1.1; color: var(--ink); font-weight: 680; letter-spacing: -0.02em; }
.hero-stat small { display: block; margin-top: 3px; color: var(--muted); font-size: 11px; }
.view-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 2px 0 16px; }
.segmented {
  display: inline-flex;
  background: #eef2f8;
  border-radius: 10px;
  padding: 3px;
  gap: 2px;
}
.segmented button {
  display: inline-flex; align-items: center; gap: 6px;
  border: 0; background: transparent; color: #64748b;
  font-size: 13px; padding: 8px 14px; border-radius: 8px; cursor: pointer;
  transition: all 0.2s;
}
.segmented button:hover { color: #334155; }
.segmented button.active { background: #fff; color: var(--brand-700); font-weight: 600; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08); }
.seg-count {
  min-width: 18px; height: 17px; padding: 0 5px; border-radius: 999px;
  background: rgba(148, 163, 184, 0.18); color: #64748b;
  font-size: 10px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center;
}
.segmented button.active .seg-count { background: #e0ecff; color: var(--brand-700); }
.view-note { color: var(--muted-light); font-size: 12px; }
.result-title { display: flex; align-items: baseline; gap: 9px; }
.result-title > span { font-size: 15px; font-weight: 600; color: var(--ink); }
.result-title small { font-size: 10.5px; color: var(--brand-600); background: #eef4fe; padding: 2px 7px; border-radius: 999px; }
.refresh-btn { color: #64748b; border-color: var(--border-strong); }
.finance-toolbar { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; }
.finance-search { width: 320px; }
.finance-note { color: var(--muted-light); font-size: 12px; }
.finance-list { display: flex; flex-direction: column; gap: 12px; min-height: 160px; }
.finance-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 15px;
  overflow: hidden;
  box-shadow: var(--shadow-xs);
}
.finance-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 18px;
  background: linear-gradient(90deg, #f8fbff, #ffffff);
  border-bottom: 1px solid var(--border);
}
.finance-title { display: flex; align-items: center; gap: 11px; }
.finance-icon {
  width: 34px; height: 34px; border-radius: 9px;
  background: #eff6ff; color: var(--brand-600);
  display: flex; align-items: center; justify-content: center; font-size: 16px;
}
.finance-label { font-size: 10px; color: var(--muted-light); letter-spacing: 0.08em; }
.finance-code { font-size: 15px; font-weight: 650; color: var(--ink); letter-spacing: 0.02em; }
.finance-count { font-size: 11.5px; color: #475569; background: #f1f5f9; border-radius: 999px; padding: 3px 10px; }
.finance-assets { max-height: 220px; overflow-y: auto; }
.finance-asset {
  width: 100%; border: 0; background: #fff; text-align: left;
  display: grid;
  grid-template-columns: 128px minmax(160px, 1.4fr) 90px minmax(100px, .8fr) 108px 16px;
  align-items: center; gap: 12px;
  padding: 11px 18px;
  border-bottom: 1px solid #f1f5f9;
  cursor: pointer;
  transition: background 0.16s;
}
.finance-asset:last-child { border-bottom: 0; }
.finance-asset:hover { background: #f8fbff; }
.asset-code { font-size: 11.5px; color: var(--brand-700); font-weight: 600; }
.asset-name { font-size: 12.5px; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asset-type, .asset-dept { font-size: 11.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asset-arrow { color: #cbd5e1; font-size: 12px; }
.finance-footer { display: flex; align-items: center; justify-content: space-between; padding: 16px 2px 4px; }
.finance-footer .summary { color: var(--muted); font-size: 12.5px; }
.mobile-table-hint { display: none; }
@media (max-width: 1100px) {
  .portal-hero { padding: 28px; gap: 24px; }
  .hero-stats { width: 210px; }
  .view-note { display: none; }
  .finance-asset { grid-template-columns: 120px minmax(140px, 1.4fr) 80px 100px 16px; }
  .asset-dept { display: none; }
}
@media (max-width: 860px) {
  .portal-hero { flex-direction: column; padding: 24px; }
  .hero-stats { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .hero-stat { padding: 10px 12px; }
  .hero-stat strong { font-size: 18px; }
  .finance-asset { grid-template-columns: 116px minmax(120px, 1fr) 92px 16px; }
  .asset-type, .asset-dept { display: none; }
  .finance-search { width: 100%; }
  .finance-toolbar { flex-direction: column; align-items: stretch; gap: 8px; }
  .finance-footer { flex-direction: column; align-items: flex-start; gap: 12px; }
}
@media (max-width: 620px) {
  .mobile-table-hint { display: block; font-size: 10.5px; color: var(--muted-light); margin: 0 2px 8px; }
  .hero-stat { flex-direction: column; align-items: flex-start; gap: 5px; padding: 9px 10px; }
  .stat-icon { width: 24px; height: 24px; border-radius: 7px; font-size: 12px; }
  .hero-stat strong { font-size: 19px; }
  .hero-stat small { font-size: 9.5px; margin-top: 0; white-space: nowrap; }
}
</style>
