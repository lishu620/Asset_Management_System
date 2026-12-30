<template>
  <el-drawer
    :model-value="modelValue"
    :size="isMobile ? '100%' : '720px'"
    :class="['asset-detail-drawer', { 'is-mobile': isMobile }]"
    append-to-body
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <template #header>
      <div class="drawer-heading">
        <span class="eyebrow">ASSET DETAIL</span>
        <div class="heading-line">
          <h3>资产详情</h3>
          <span v-if="asset" class="head-code mono">{{ asset.internalCode }}</span>
          <span v-if="asset && !auth.canWriteAssets && auth.isAuthenticated" class="readonly-chip">只读</span>
        </div>
      </div>
    </template>

    <div v-loading="loading" class="detail-body">
      <div v-if="error" class="error-block">
        <el-icon class="icon"><WarningFilled /></el-icon>
        <h4>无法加载资产</h4>
        <p>{{ error }}</p>
        <el-button size="small" @click="reload">重试</el-button>
      </div>

      <template v-else-if="asset">
        <div class="identity-card">
          <div class="cover-wrap">
            <el-image
              v-if="asset.photos?.length"
              :src="asset.photos[0].url"
              :preview-src-list="photoUrls"
              :initial-index="0"
              fit="cover"
              preview-teleported
              class="cover-img"
            >
              <template #error><span class="cover-fallback"><el-icon><Picture /></el-icon></span></template>
            </el-image>
            <span v-else class="cover-fallback"><el-icon><Picture /></el-icon></span>
            <span v-if="asset.photos?.length > 1" class="photo-count">+{{ asset.photos.length - 1 }}</span>
          </div>

          <div class="identity-main">
            <div class="identity-top">
              <h2>{{ asset.name }}</h2>
              <span class="status-pill" :style="statusStyle(asset.status.color)">
                <span class="dot" />{{ asset.status.name }}
              </span>
            </div>
            <div class="identity-sub">
              <span class="meta-pill">{{ asset.type.name }}</span>
              <span class="meta-pill" v-if="asset.model">{{ asset.model }}</span>
              <span class="meta-pill" v-if="asset.financeCode">财务号 {{ asset.financeCode }}</span>
            </div>
            <div class="identity-attrs">
              <span><el-icon><OfficeBuilding /></el-icon>{{ asset.department?.name || '未分配部门' }}</span>
              <span><el-icon><Location /></el-icon>{{ asset.area?.name || '未分配区域' }} / {{ locationLabel(asset.location) || '未分配位置' }}</span>
            </div>
            <div v-if="asset.group" class="identity-group">
              <el-icon><Collection /></el-icon>
              所属资产组：<strong>{{ asset.group.name }}</strong>
              <span v-if="asset.group.isPrimary" class="primary-badge"><el-icon><StarFilled /></el-icon>主设备</span>
            </div>
          </div>
        </div>

        <section class="detail-section">
          <div class="section-title"><span>基本信息</span><small>BASIC INFO</small></div>
          <div class="info-grid">
            <div class="info-item"><label>内部编号</label><div class="mono code-text">{{ asset.internalCode }}</div></div>
            <div class="info-item"><label>财务编号</label><div class="mono">{{ asset.financeCode || '—' }}</div></div>
            <div class="info-item"><label>资产类型</label><div>{{ asset.type.name }}</div></div>
            <div class="info-item"><label>当前状态</label><div>{{ asset.status.name }}</div></div>
            <div class="info-item"><label>部门</label><div>{{ asset.department?.name || '—' }}</div></div>
            <div class="info-item"><label>区域</label><div>{{ asset.area?.name || '—' }}</div></div>
            <div class="info-item"><label>位置</label><div>{{ locationLabel(asset.location) || '—' }}</div></div>
            <div class="info-item"><label>型号</label><div>{{ asset.model || '—' }}</div></div>
            <div class="info-item full"><label>备注</label><div class="remark-text">{{ asset.remark || '—' }}</div></div>
          </div>
        </section>

        <section v-if="asset.floorPlanLinks?.length" class="detail-section">
          <div class="section-title"><span>平面图位置</span><small>FLOOR PLAN</small></div>
          <div class="plan-links">
            <router-link
              v-for="link in asset.floorPlanLinks"
              :key="`${link.floorPlanId}-${link.markerId}`"
              :to="link.href"
              class="plan-link"
            >
              <el-icon><MapLocation /></el-icon>
              <span>{{ link.title }}</span>
              <el-tag size="small" :type="link.kind === 'asset' ? 'primary' : 'info'" effect="plain">
                {{ link.kind === 'asset' ? '本资产' : '所在房间' }}
              </el-tag>
              <small>{{ link.label }}</small>
            </router-link>
          </div>
        </section>

        <section v-if="asset.customFields?.length" class="detail-section">
          <div class="section-title"><span>扩展属性</span><small>EXTENDED FIELDS</small></div>
          <div class="info-grid">
            <div v-for="field in asset.customFields" :key="field.fieldId" class="info-item">
              <label>{{ field.label }}</label>
              <div>{{ field.value || '—' }}</div>
            </div>
          </div>
        </section>

        <section class="detail-section">
          <div class="section-title">
            <span>照片</span>
            <small>PHOTOS · {{ asset.photos?.length || 0 }}</small>
          </div>
          <div v-if="asset.photos?.length" class="photo-grid">
            <el-image
              v-for="(photo, index) in asset.photos"
              :key="photo.id"
              :src="photo.url"
              :preview-src-list="photoUrls"
              :initial-index="index"
              fit="cover"
              loading="lazy"
              preview-teleported
              class="photo-thumb"
            >
              <template #error><span class="cover-fallback"><el-icon><Picture /></el-icon></span></template>
            </el-image>
          </div>
          <div v-else class="empty-inline">
            <el-icon><Picture /></el-icon>
            暂无照片
          </div>
        </section>

        <section v-if="asset.group" class="detail-section">
          <div class="section-title">
            <span>资产组成员</span>
            <small>GROUP · {{ asset.group.members.length }} 台</small>
          </div>
          <div class="group-members">
            <button
              v-for="member in asset.group.members"
              :key="member.id"
              type="button"
              class="member-row"
              @click="$emit('open-asset', member.id)"
            >
              <span class="member-main">
                <span class="mono member-code">{{ member.internalCode }}</span>
                <span class="member-name">{{ member.name }}</span>
              </span>
              <span class="member-type">{{ member.type }}</span>
              <span class="status-pill" :style="statusStyle(member.status.color)">
                <span class="dot" />{{ member.status.name }}
              </span>
              <span v-if="member.isPrimary" class="primary-badge"><el-icon><StarFilled /></el-icon>主设备</span>
              <el-icon class="member-arrow"><ArrowRight /></el-icon>
            </button>
          </div>
        </section>

        <section v-if="auth.isAuthenticated" class="detail-section history-section">
          <div class="section-title">
            <span>操作履历</span>
            <small>HISTORY</small>
          </div>
          <div v-if="historyLoading && !history.length" class="empty-inline">
            <el-icon class="is-loading"><Loading /></el-icon>加载中…
          </div>
          <div v-else-if="!history.length" class="empty-inline">
            <el-icon><Clock /></el-icon>暂无操作记录
          </div>
          <el-timeline v-else class="history-timeline">
            <el-timeline-item
              v-for="item in history"
              :key="item.id"
              :color="timelineColor(item.action)"
              :hollow="item.action === 'DELETE'"
              :timestamp="formatDate(item.createdAt)"
              placement="top"
            >
              <div class="history-item">
                <div class="history-head">
                  <span class="history-action">{{ actionLabel(item.action) }}</span>
                  <span class="history-actor">{{ item.actorName }}</span>
                </div>
                <div v-for="(line, index) in historyLines(item)" :key="index" class="history-line">{{ line }}</div>
              </div>
            </el-timeline-item>
          </el-timeline>
          <div v-if="history.length < historyTotal" class="history-more">
            <el-button link type="primary" size="small" :loading="historyLoading" @click="loadMoreHistory">
              加载更多（{{ history.length }} / {{ historyTotal }}）
            </el-button>
          </div>
        </section>

        <section v-else class="detail-section">
          <div class="anonymous-tip">
            <el-icon><Lock /></el-icon>
            操作履历仅对登录用户开放。
          </div>
        </section>
      </template>
    </div>

    <template #footer>
      <div class="drawer-footer">
        <span v-if="asset && auth.isAuthenticated" class="footer-hint">
          {{ auth.isAdmin ? '管理员为只读模式，不能修改资产' : '状态与资产组的变更均会记录操作履历' }}
        </span>
        <span class="footer-spacer" />
        <el-button @click="$emit('update:modelValue', false)">关闭</el-button>
        <el-button
          v-if="asset && auth.canWriteAssets && allowEdit"
          type="primary"
          @click="$emit('edit', asset)"
        >
          <el-icon><EditPen /></el-icon>编辑资产
        </el-button>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { assetApi } from '@/api/index.js';
import { useAuthStore } from '@/stores/auth.js';
import {
  ACTION_LABELS, GROUP_OPERATION_LABELS, formatDate, locationLabel, statusStyle,
} from '@/utils/index.js';
import { useMediaQuery } from '@/composables/useMediaQuery.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  assetId: { type: [Number, String], default: null },
  allowEdit: { type: Boolean, default: true },
});
const emit = defineEmits(['update:modelValue', 'edit', 'open-asset']);
const auth = useAuthStore();
const isMobile = useMediaQuery('(max-width: 768px)');

const loading = ref(false);
const error = ref('');
const rawAsset = ref(null);
// 资产附带的平面图标注（locationId/label 由后端在位置详情里给出），拼成可点击的链接。
const asset = computed(() => {
  const data = rawAsset.value;
  if (!data) return null;
  const markers = data.floorPlanMarkers || [];
  return {
    ...data,
    floorPlanLinks: markers.map((marker) => ({
      ...marker,
      href: `/floorplans/${marker.floorPlanId}?marker=${marker.markerId}`,
    })),
  };
});
const history = ref([]);
const historyTotal = ref(0);
const historyPage = ref(1);
const historyLoading = ref(false);

const photoUrls = computed(() => asset.value?.photos?.map((p) => p.url) || []);

watch(
  () => [props.modelValue, props.assetId],
  ([visible, id]) => {
    if (visible && id) reload();
  },
);

async function reload() {
  loading.value = true;
  error.value = '';
  rawAsset.value = null;
  history.value = [];
  historyTotal.value = 0;
  historyPage.value = 1;
  try {
    rawAsset.value = await assetApi.detail(props.assetId);
    if (auth.isAuthenticated) loadHistory(1, false);
  } catch (err) {
    error.value = err.message || '请求失败';
  } finally {
    loading.value = false;
  }
}

async function loadHistory(page, append) {
  historyLoading.value = true;
  try {
    const data = await assetApi.history(props.assetId, { page, pageSize: 20 });
    history.value = append ? [...history.value, ...data.items] : data.items;
    historyTotal.value = data.total;
    historyPage.value = page;
  } catch {
    // 401 由全局拦截处理，这里静默
  } finally {
    historyLoading.value = false;
  }
}

function loadMoreHistory() {
  loadHistory(historyPage.value + 1, true);
}

const TIMELINE_COLORS = {
  CREATE: '#16a34a',
  UPDATE: '#2563eb',
  STATUS_CHANGE: '#d97706',
  GROUP_CHANGE: '#7c3aed',
  ATTACH_ADD: '#0d9488',
  ATTACH_REMOVE: '#94a3b8',
  DELETE: '#dc2626',
};

function timelineColor(action) {
  return TIMELINE_COLORS[action] || '#94a3b8';
}

function actionLabel(action) {
  return ACTION_LABELS[action] || action;
}

function displayValue(value) {
  return value === null || value === undefined || value === '' ? '空' : String(value);
}

function historyLines(item) {
  const changes = item.changes || {};
  switch (item.action) {
    case 'CREATE':
      return [
        `编号 ${changes.internalCode || '—'} · ${changes.type || ''} · ${changes.status || ''}`.trim(),
        changes.department || changes.location ? `归属：${changes.department || '—'} / ${changes.location || '—'}` : '',
      ].filter(Boolean);
    case 'UPDATE':
      return (changes.fields || []).map(
        (field) => `${field.label}：${displayValue(field.before)} → ${displayValue(field.after)}`,
      );
    case 'STATUS_CHANGE':
      return [`${changes.from?.name || '—'} → ${changes.to?.name || '—'}`];
    case 'GROUP_CHANGE': {
      const line = GROUP_OPERATION_LABELS[changes.operation] || '资产组变更';
      const group = changes.groupName ? `「${changes.groupName}」` : '';
      const extra = changes.wasPrimary ? '（原主设备）' : '';
      return [`${line}${group}${extra}`];
    }
    case 'ATTACH_ADD':
    case 'ATTACH_REMOVE':
      return [changes.fileName || '附件'];
    case 'DELETE':
      return [`${changes.internalCode || ''} ${changes.name || ''}`.trim()];
    default:
      return [];
  }
}
</script>

<style scoped>
.drawer-heading { display: flex; flex-direction: column; gap: 6px; }
.eyebrow { font-size: 9px; letter-spacing: 0.22em; color: var(--muted-light); font-weight: 600; }
.heading-line { display: flex; align-items: center; gap: 10px; }
.heading-line h3 { margin: 0; font-size: 19px; color: var(--ink); letter-spacing: -0.02em; }
.head-code {
  font-size: 11.5px; color: var(--brand-700); background: #eef4fe;
  border: 1px solid #dbe7fd; padding: 2px 8px; border-radius: 5px;
}
.readonly-chip { font-size: 10.5px; color: #64748b; background: #f1f5f9; padding: 2px 7px; border-radius: 999px; }
.detail-body { min-height: 240px; }
.error-block { text-align: center; padding: 70px 20px; color: var(--muted); }
.error-block .icon { font-size: 34px; color: #f59e0b; }
.error-block h4 { margin: 12px 0 4px; color: var(--text); }
.error-block p { margin: 0 0 14px; font-size: 12.5px; }
.identity-card {
  display: flex; gap: 18px; padding: 18px;
  background: linear-gradient(135deg, #f7faff, #fbfcff);
  border: 1px solid #e5edfb; border-radius: 16px;
}
.cover-wrap { position: relative; width: 116px; height: 116px; flex-shrink: 0; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; background: #fff; }
.cover-img { width: 100%; height: 100%; }
.cover-fallback {
  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #f8fafc, #eef2f8); color: #b6c2d4; font-size: 26px;
}
.photo-count {
  position: absolute; right: 6px; bottom: 6px;
  background: rgba(15, 23, 42, 0.65); color: #fff; font-size: 10px;
  border-radius: 999px; padding: 1px 7px;
}
.identity-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.identity-top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.identity-top h2 { margin: 0; font-size: 20px; color: var(--ink); letter-spacing: -0.02em; }
.identity-sub { display: flex; flex-wrap: wrap; gap: 6px; }
.meta-pill { font-size: 11.5px; color: #475569; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 2px 7px; }
.identity-attrs { display: flex; flex-wrap: wrap; gap: 14px; color: var(--muted); font-size: 12.5px; }
.identity-attrs span { display: inline-flex; align-items: center; gap: 4px; }
.identity-group { display: flex; align-items: center; gap: 5px; font-size: 12px; color: #5b21b6; }
.primary-badge {
  display: inline-flex; align-items: center; gap: 3px;
  font-size: 10.5px; color: #b45309; background: #fffbeb;
  border: 1px solid #fde68a; border-radius: 999px; padding: 1px 7px; margin-left: 4px;
}
.detail-section { margin-top: 26px; }
.plan-links { display: flex; flex-wrap: wrap; gap: 8px; }
.plan-link {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 10px; border-radius: 999px;
  border: 1px solid rgba(37, 99, 235, 0.22); background: #f8faff;
  color: #1d4ed8; font-size: 12px; text-decoration: none;
}
.plan-link small { color: var(--muted); font-size: 11px; }
.plan-link:hover { background: #eef4ff; }
.section-title {
  display: flex; align-items: baseline; gap: 9px;
  padding-bottom: 10px; margin-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.section-title span { font-size: 14.5px; font-weight: 600; color: var(--ink); }
.section-title small { font-size: 9px; letter-spacing: 0.14em; color: var(--muted-light); }
.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 28px; }
.info-item label { display: block; font-size: 11.5px; color: var(--muted-light); margin-bottom: 4px; }
.info-item > div { font-size: 13.5px; color: #1e293b; word-break: break-word; }
.info-item.full { grid-column: 1 / -1; }
.remark-text { white-space: pre-wrap; line-height: 1.65; color: #475569 !important; }
.photo-grid { display: flex; flex-wrap: wrap; gap: 10px; }
.photo-thumb {
  width: 92px; height: 92px; border-radius: 10px; overflow: hidden;
  border: 1px solid var(--border); background: #f8fafc; cursor: zoom-in;
}
.empty-inline {
  display: flex; align-items: center; gap: 7px;
  color: var(--muted-light); font-size: 12.5px;
  padding: 18px; border: 1px dashed var(--border); border-radius: 10px;
}
.group-members { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.member-row {
  width: 100%; border: 0; background: #fff; text-align: left;
  display: flex; align-items: center; gap: 10px;
  padding: 11px 14px; border-bottom: 1px solid var(--border);
  cursor: pointer; transition: background 0.16s;
}
.member-row:last-child { border-bottom: 0; }
.member-row:hover { background: #f8fbff; }
.member-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; }
.member-code { font-size: 11.5px; color: var(--brand-700); }
.member-name { font-size: 13px; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-type { font-size: 11.5px; color: var(--muted); }
.member-arrow { color: #cbd5e1; font-size: 12px; }
.history-timeline { padding-left: 2px; }
.history-item { padding-bottom: 2px; }
.history-head { display: flex; align-items: center; gap: 8px; margin-bottom: 3px; }
.history-action { font-size: 12.5px; font-weight: 600; color: #334155; }
.history-actor { font-size: 11px; color: var(--muted-light); }
.history-line { font-size: 12px; color: #64748b; line-height: 1.7; }
.history-more { text-align: center; padding-top: 6px; }
.anonymous-tip {
  display: flex; align-items: center; gap: 7px;
  padding: 14px; color: var(--muted); font-size: 12.5px;
  background: #f8fafc; border-radius: 9px;
}
.drawer-footer { display: flex; align-items: center; gap: 8px; width: 100%; }
.footer-hint { font-size: 11.5px; color: var(--muted-light); }
.footer-spacer { flex: 1; }
@media (max-width: 700px) {
  .info-grid { grid-template-columns: 1fr; }
  .identity-card { flex-direction: column; }
  .cover-wrap { width: 100%; height: 180px; }
  .detail-section { margin-top: 20px; }
  .photo-thumb { width: 80px; height: 80px; }
  .member-row { gap: 8px; padding: 11px 12px; }
  .member-type { display: none; }
  .drawer-footer { gap: 8px; }
  .footer-hint { display: none; }
  .footer-spacer { display: none; }
  .drawer-footer :deep(.el-button) { margin-left: 0; height: 44px; flex: 1; }
}
</style>
