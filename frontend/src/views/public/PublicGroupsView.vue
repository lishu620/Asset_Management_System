<template>
  <div class="groups-page page-shell">
    <section class="groups-hero">
      <div>
        <span class="eyebrow">ASSET SETS</span>
        <h1>套视图 · 资产组</h1>
        <p>一套设备，各自独立编号。主机、显示器、打印机与仪器通过资产组关联，组内唯一主设备。</p>
      </div>
      <div class="group-total">
        <strong>{{ total }}</strong>
        <span>个资产组</span>
      </div>
    </section>

    <div class="groups-toolbar">
      <el-input v-model="keyword" class="group-search" clearable placeholder="搜索资产组名称">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <span class="toolbar-note">点击卡片查看组内成员与主设备</span>
    </div>

    <div v-loading="loading" class="group-grid">
      <article
        v-for="group in groups"
        :key="group.id"
        class="group-card fade-up"
        @click="openGroup(group)"
      >
        <header class="card-head">
          <span class="group-icon"><el-icon><Collection /></el-icon></span>
          <span class="member-count">{{ group.memberCount }} 台</span>
        </header>
        <h3>{{ group.name }}</h3>
        <p class="group-desc">{{ group.description || '暂无描述' }}</p>

        <div v-if="group.primaryAsset" class="primary-line">
          <el-icon class="star"><StarFilled /></el-icon>
          <span class="primary-label">主设备</span>
          <span class="mono primary-code">{{ group.primaryAsset.internalCode }}</span>
          <span class="primary-name">{{ group.primaryAsset.name }}</span>
        </div>
        <div v-else class="primary-line empty">
          <el-icon><Star /></el-icon>
          <span>尚未设置主设备</span>
        </div>

        <div class="attr-line">
          <span v-if="group.department"><el-icon><OfficeBuilding /></el-icon>{{ group.department.name }}</span>
          <span v-if="group.area"><el-icon><MapLocation /></el-icon>{{ group.area.name }}</span>
          <span v-if="group.location"><el-icon><Location /></el-icon>{{ locationLabel(group.location) }}</span>
          <span v-if="!group.department && !group.area && !group.location" class="muted">未维护组归属</span>
        </div>

        <footer class="card-foot">
          <span>查看组成</span>
          <el-icon><ArrowRight /></el-icon>
        </footer>
      </article>

      <div v-if="!loading && !groups.length" class="empty-panel">
        <el-icon class="icon"><Collection /></el-icon>
        <h4>暂无资产组</h4>
        <p>操作员可在控制台将同一套设备编为资产组。</p>
      </div>
    </div>

    <div v-if="total > 0" class="groups-footer">
      <span class="summary">共 {{ total }} 个资产组</span>
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :total="total"
        :page-sizes="[9, 12, 24]"
        layout="sizes, prev, pager, next"
        background
        @current-change="load"
        @size-change="onSizeChange"
      />
    </div>

    <el-drawer
      v-model="groupDrawer"
      size="620px"
      append-to-body
      class="group-drawer"
    >
      <template #header>
        <div class="drawer-head">
          <span class="eyebrow">ASSET GROUP</span>
          <div class="drawer-title">
            <h3>{{ currentGroup?.name || '资产组' }}</h3>
            <span class="member-count">{{ currentGroup?.members?.length || 0 }} 台成员</span>
          </div>
        </div>
      </template>

      <div v-loading="groupLoading" class="group-detail">
        <template v-if="currentGroup">
          <p class="detail-desc">{{ currentGroup.description || '暂无描述' }}</p>
          <div class="detail-attrs">
            <span><el-icon><OfficeBuilding /></el-icon>部门：{{ currentGroup.department?.name || '—' }}</span>
            <span><el-icon><MapLocation /></el-icon>区域：{{ currentGroup.area?.name || '—' }}</span>
            <span><el-icon><Location /></el-icon>位置：{{ locationLabel(currentGroup.location) || '—' }}</span>
          </div>

          <div class="member-list">
            <button
              v-for="member in currentGroup.members"
              :key="member.id"
              type="button"
              class="member-row"
              @click="openAsset(member.id)"
            >
              <span class="member-code mono">{{ member.internalCode }}</span>
              <span class="member-name">{{ member.name }}</span>
              <span class="member-type">{{ member.type }}</span>
              <span class="status-pill" :style="statusStyle(member.status.color)">
                <span class="dot" />{{ member.status.name }}
              </span>
              <span v-if="member.isPrimary" class="primary-badge">
                <el-icon><StarFilled /></el-icon>主设备
              </span>
              <el-icon class="member-arrow"><ArrowRight /></el-icon>
            </button>
            <div v-if="!currentGroup.members.length" class="empty-members">
              该资产组暂无成员
            </div>
          </div>
        </template>
      </div>
    </el-drawer>

    <AssetDetailDrawer
      v-model="detailVisible"
      :asset-id="selectedAssetId"
      :allow-edit="false"
      @open-asset="openAssetDetailById"
    />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { groupApi } from '@/api/index.js';
import AssetDetailDrawer from '@/components/AssetDetailDrawer.vue';
import { locationLabel, statusStyle } from '@/utils/index.js';

const groups = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(9);
const keyword = ref('');
const loading = ref(false);

const groupDrawer = ref(false);
const groupLoading = ref(false);
const currentGroup = ref(null);

const detailVisible = ref(false);
const selectedAssetId = ref(null);

let timer = null;

async function load() {
  loading.value = true;
  try {
    const data = await groupApi.list({
      keyword: keyword.value.trim() || undefined,
      page: page.value,
      pageSize: pageSize.value,
    });
    groups.value = data.items;
    total.value = data.total;
  } finally {
    loading.value = false;
  }
}

watch(keyword, () => {
  clearTimeout(timer);
  timer = setTimeout(() => { page.value = 1; load(); }, 300);
});

function onSizeChange() {
  page.value = 1;
  load();
}

async function openGroup(group) {
  currentGroup.value = null;
  groupDrawer.value = true;
  groupLoading.value = true;
  try {
    currentGroup.value = await groupApi.detail(group.id);
  } finally {
    groupLoading.value = false;
  }
}

function openAsset(id) {
  groupDrawer.value = false;
  openAssetDetailById(id);
}

function openAssetDetailById(id) {
  selectedAssetId.value = id;
  detailVisible.value = true;
}

onMounted(load);
</script>

<style scoped>
.groups-page { padding-top: 28px; }
.groups-hero {
  display: flex; align-items: flex-end; justify-content: space-between; gap: 24px;
  padding: 28px 32px; margin-bottom: 20px;
  border-radius: 20px;
  border: 1px solid #e2eaf8;
  background:
    radial-gradient(ellipse at 88% -20%, rgba(124, 58, 237, 0.1), transparent 45%),
    linear-gradient(135deg, #fff, #f8faff 70%, #f5f3ff);
}
.eyebrow { font-size: 9.5px; font-weight: 700; letter-spacing: 0.26em; color: #7c3aed; }
.groups-hero h1 { margin: 12px 0 10px; font-size: 30px; letter-spacing: -0.03em; color: var(--ink); }
.groups-hero p { margin: 0; max-width: 640px; color: var(--muted); font-size: 13px; line-height: 1.8; }
.group-total { display: flex; flex-direction: column; align-items: flex-end; flex-shrink: 0; }
.group-total strong { font-size: 34px; line-height: 1; color: var(--ink); letter-spacing: -0.03em; }
.group-total span { font-size: 11px; color: var(--muted); margin-top: 6px; }
.groups-toolbar { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
.group-search { width: 300px; }
.toolbar-note { font-size: 12px; color: var(--muted-light); }
.group-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; min-height: 180px; }
.group-card {
  background: #fff; border: 1px solid var(--border); border-radius: 16px;
  padding: 18px 19px 0; cursor: pointer;
  transition: transform .2s, box-shadow .2s, border-color .2s;
  display: flex; flex-direction: column;
}
.group-card:hover { transform: translateY(-2px); border-color: #c6d8fb; box-shadow: 0 14px 34px rgba(15, 35, 78, .08); }
.card-head { display: flex; align-items: center; justify-content: space-between; }
.group-icon {
  width: 38px; height: 38px; border-radius: 10px;
  background: #f5f3ff; color: #7c3aed;
  display: flex; align-items: center; justify-content: center; font-size: 17px;
}
.member-count { font-size: 10.5px; color: #64748b; background: #f1f5f9; padding: 2px 8px; border-radius: 999px; }
.group-card h3 { margin: 14px 0 7px; font-size: 15.5px; color: var(--ink); letter-spacing: -.01em; }
.group-desc {
  margin: 0 0 15px; color: var(--muted); font-size: 12px; line-height: 1.65;
  min-height: 36px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.primary-line {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 9px 10px; border-radius: 8px;
  background: #fffbeb; border: 1px solid #fef3c7;
  font-size: 11.5px; color: #92400e;
}
.primary-line.empty { background: #f8fafc; border-color: #eef2f7; color: var(--muted-light); }
.primary-line .star { color: #d97706; }
.primary-label { font-weight: 600; }
.primary-code { color: #78350f; font-size: 10.5px; }
.primary-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px; }
.attr-line { display: flex; flex-wrap: wrap; gap: 12px; margin: 13px 0; color: var(--muted); font-size: 11.5px; min-height: 17px; }
.attr-line span { display: inline-flex; align-items: center; gap: 4px; }
.card-foot {
  margin: auto -19px 0; padding: 11px 19px;
  border-top: 1px solid var(--border);
  display: flex; align-items: center; justify-content: space-between;
  color: var(--brand-600); font-size: 11.5px;
  border-radius: 0 0 16px 16px;
  background: #fbfdff;
}
.empty-panel {
  grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center;
  padding: 60px 20px; background: #fff; border: 1px dashed var(--border); border-radius: 16px; color: var(--muted);
}
.empty-panel .icon { font-size: 34px; color: #c4b5fd; }
.empty-panel h4 { margin: 10px 0 4px; color: var(--text); font-size: 15px; }
.empty-panel p { margin: 0; font-size: 12.5px; }
.groups-footer { display: flex; align-items: center; justify-content: space-between; padding: 18px 2px 0; }
.groups-footer .summary { color: var(--muted); font-size: 12.5px; }
.drawer-head { display: flex; flex-direction: column; gap: 6px; }
.drawer-title { display: flex; align-items: center; gap: 10px; }
.drawer-title h3 { margin: 0; font-size: 19px; color: var(--ink); }
.group-detail { min-height: 160px; }
.detail-desc { margin: 0 0 12px; color: var(--muted); font-size: 12.5px; line-height: 1.7; }
.detail-attrs { display: flex; flex-wrap: wrap; gap: 14px; color: #475569; font-size: 12px; padding-bottom: 18px; border-bottom: 1px solid var(--border); }
.detail-attrs span { display: inline-flex; align-items: center; gap: 4px; }
.member-list { margin-top: 14px; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.member-row {
  width: 100%; border: 0; background: #fff; text-align: left;
  display: flex; align-items: center; gap: 10px;
  padding: 12px 14px; border-bottom: 1px solid var(--border); cursor: pointer;
}
.member-row:last-child { border-bottom: 0; }
.member-row:hover { background: #f8fbff; }
.member-code { font-size: 11px; color: var(--brand-700); width: 100px; flex-shrink: 0; }
.member-name { flex: 1; min-width: 0; font-size: 13px; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-type { font-size: 11.5px; color: var(--muted); width: 60px; }
.primary-badge {
  display: inline-flex; align-items: center; gap: 3px;
  font-size: 10px; color: #b45309; background: #fffbeb; border: 1px solid #fde68a;
  border-radius: 999px; padding: 1px 6px;
}
.member-arrow { color: #cbd5e1; font-size: 11px; }
.empty-members { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12.5px; }
@media (max-width: 1100px) {
  .group-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 760px) {
  .group-grid { grid-template-columns: 1fr; }
  .groups-hero { padding: 22px; flex-direction: column; align-items: flex-start; }
  .group-total { align-items: flex-start; }
  .groups-toolbar { flex-direction: column; align-items: stretch; }
  .group-search { width: 100%; }
  .groups-footer { flex-direction: column; align-items: flex-start; gap: 12px; }
}
</style>
