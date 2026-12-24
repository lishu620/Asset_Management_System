<template>
  <el-drawer
    :model-value="modelValue"
    :size="isMobile ? '100%' : '560px'"
    :class="['offline-sync-drawer', { 'is-mobile': isMobile }]"
    append-to-body
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #header>
      <div class="sync-heading">
        <span class="eyebrow">OFFLINE UPLOAD</span>
        <h3>离线上传</h3>
        <p>在手机上录入的资产会先保存在本机，联网后自动或手动上传到服务器。</p>
      </div>
    </template>

    <div class="sync-body">
      <div class="sync-summary" :class="{ offline: !sync.online }">
        <el-icon><UploadFilled /></el-icon>
        <div>
          <strong>{{ sync.online ? '当前网络可用' : '当前没有网络' }}</strong>
          <span v-if="!sync.drafts.length">暂无待上传的离线资产。</span>
          <span v-else>
            共 {{ sync.drafts.length }} 条待上传<template v-if="sync.failedCount">，{{ sync.failedCount }} 条上传失败</template>。
            {{ sync.online ? '恢复网络后会自动尝试上传，也可立即手动上传。' : '请保持页面打开，联网后会自动上传。' }}
          </span>
        </div>
      </div>

      <el-alert
        v-if="sync.storageError"
        type="error"
        :closable="false"
        show-icon
        :title="sync.storageError"
        class="sync-alert"
      />
      <el-alert
        v-else-if="sync.drafts.length"
        type="warning"
        :closable="false"
        show-icon
        title="上传顺序：先创建资产，再逐张上传照片。"
        description="照片较多时上传可能较慢，请勿关闭页面或切换网络；失败时照片仍保留在手机中。"
        class="sync-alert"
      />

      <div v-if="sync.loading && !sync.drafts.length" v-loading="true" class="sync-loading" />

      <div v-else-if="!sync.drafts.length" class="sync-empty">
        <el-icon><CircleCheck /></el-icon>
        <strong>没有离线草稿</strong>
        <span>离线新增资产后，会出现在这里。</span>
      </div>

      <div v-else class="sync-list">
        <article v-for="draft in sync.drafts" :key="draft.id" class="sync-item">
          <div class="sync-item-head">
            <div>
              <strong>{{ draft.payload?.name || '未命名资产' }}</strong>
              <span class="sync-code">
                {{ draft.remoteInternalCode || modeLabel(draft) }}
              </span>
            </div>
            <el-tag :type="statusMeta(draft.status).type" size="small" effect="light">
              {{ statusMeta(draft.status).label }}
            </el-tag>
          </div>

          <div class="sync-meta">
            <span><el-icon><Picture /></el-icon>{{ draft.photoCount || 0 }} 张照片</span>
            <span><el-icon><Clock /></el-icon>{{ formatTime(draft.createdAt) }}</span>
          </div>

          <div v-if="draft.lastError" class="sync-error">
            <el-icon><WarningFilled /></el-icon>
            <span>{{ draft.lastError }}</span>
          </div>

          <div class="sync-actions">
            <el-button
              size="small"
              type="primary"
              plain
              :disabled="!sync.online || sync.syncing || draft.status === 'syncing'"
              @click="retry(draft)"
            >
              <el-icon><Refresh /></el-icon>
              {{ draft.remoteAssetId ? '继续上传照片' : '立即上传' }}
            </el-button>
            <el-button
              v-if="canEdit(draft)"
              size="small"
              :disabled="sync.syncing || draft.status === 'syncing'"
              @click="editDraft(draft)"
            >
              <el-icon><Edit /></el-icon>编辑
            </el-button>
            <el-button
              size="small"
              type="danger"
              text
              :disabled="sync.syncing || draft.status === 'syncing'"
              @click="removeDraft(draft)"
            >
              删除
            </el-button>
          </div>
        </article>
      </div>
    </div>

    <template #footer>
      <div class="sync-footer">
        <span class="sync-hint">仅 Android/Chrome 本机存储，不上传前不会离开手机。</span>
        <el-button :disabled="sync.syncing" @click="emit('update:modelValue', false)">关闭</el-button>
        <el-button
          type="primary"
          :loading="sync.syncing"
          :disabled="!sync.online || !sync.drafts.length || sync.syncing"
          @click="syncAll"
        >
          <el-icon><Upload /></el-icon>全部立即上传
        </el-button>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import dayjs from 'dayjs';
import { useOfflineSyncStore } from '@/stores/offlineSync.js';
import { useMediaQuery } from '@/composables/useMediaQuery.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue', 'edit']);
const sync = useOfflineSyncStore();
const isMobile = useMediaQuery('(max-width: 768px)');

const STATUS = {
  pending: { label: '等待上传', type: 'info' },
  partial: { label: '照片待上传', type: 'warning' },
  failed: { label: '上传失败', type: 'danger' },
  syncing: { label: '上传中', type: 'warning' },
};

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) sync.refresh();
  },
);

function statusMeta(status) {
  return STATUS[status] || STATUS.pending;
}

function canEdit(draft) {
  return !draft.remoteAssetId;
}

function modeLabel(draft) {
  const payload = draft.payload || {};
  if (payload.mode === 'manual') return payload.internalCode || '完整编号';
  if (payload.mode === 'suffix') return `编号后缀 ${payload.internalCodeSuffix || '—'}`;
  return '自动编号（上传时生成）';
}

function formatTime(value) {
  return value ? dayjs(value).format('MM-DD HH:mm') : '—';
}

function editDraft(draft) {
  emit('edit', draft.id);
}

async function retry(draft) {
  try {
    await sync.retryDraft(draft.id);
  } catch {
    // 单条失败提示由 store 与请求拦截器处理
  }
}

async function syncAll() {
  await sync.syncAll({});
}

async function removeDraft(draft) {
  try {
    await ElMessageBox.confirm(
      `确定删除离线草稿「${draft.payload?.name || '未命名资产'}」吗？删除后手机中的照片也会一并清除。`,
      '删除离线草稿',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }
  try {
    await sync.removeDraft(draft.id);
    ElMessage.success('离线草稿已删除');
  } catch (err) {
    ElMessage.error(err.message || '删除失败');
  }
}
</script>

<style scoped>
.sync-heading { padding-right: 30px; }
.eyebrow { font-size: 9px; letter-spacing: 0.22em; color: var(--muted-light); font-weight: 600; }
.sync-heading h3 { margin: 5px 0 5px; font-size: 19px; color: var(--ink); letter-spacing: -0.02em; }
.sync-heading p { margin: 0; font-size: 11.5px; line-height: 1.6; color: var(--muted); }
.sync-body { min-height: 280px; }
.sync-summary {
  display: flex; align-items: flex-start; gap: 9px;
  padding: 11px 12px; border: 1px solid #dbeafe; border-radius: 9px;
  background: #eff6ff; color: #1e40af; font-size: 11.5px; line-height: 1.6;
}
.sync-summary.offline { border-color: #fde68a; background: #fffbeb; color: #92400e; }
.sync-summary .el-icon { font-size: 17px; flex: none; margin-top: 1px; }
.sync-summary div { display: flex; flex-direction: column; gap: 2px; }
.sync-summary strong { font-size: 12.5px; }
.sync-summary span { color: inherit; opacity: 0.9; }
.sync-alert { margin-top: 12px; }
.sync-loading { height: 180px; }
.sync-empty {
  margin-top: 16px; padding: 44px 20px; border: 1px dashed var(--border-strong);
  border-radius: 10px; display: flex; flex-direction: column; align-items: center; gap: 6px;
  color: var(--muted);
}
.sync-empty .el-icon { font-size: 28px; color: #22c55e; }
.sync-empty strong { color: var(--ink); font-size: 14px; }
.sync-empty span { font-size: 11.5px; }
.sync-list { display: flex; flex-direction: column; gap: 11px; margin-top: 14px; }
.sync-item {
  padding: 12px 13px; border: 1px solid var(--border); border-radius: 10px;
  background: #fff; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}
.sync-item-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.sync-item-head > div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.sync-item-head strong { font-size: 13px; color: var(--ink); word-break: break-word; }
.sync-code { font-size: 10.5px; color: var(--brand-700); }
.sync-meta { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 7px; color: var(--muted); font-size: 10.5px; }
.sync-meta span { display: inline-flex; align-items: center; gap: 4px; }
.sync-error {
  display: flex; align-items: flex-start; gap: 5px;
  margin-top: 8px; padding: 7px 9px; border-radius: 7px;
  background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 11px; line-height: 1.5;
}
.sync-error .el-icon { flex: none; margin-top: 1px; }
.sync-actions { display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
.sync-actions .el-button + .el-button { margin-left: 0; }
.sync-footer { display: flex; align-items: center; gap: 8px; width: 100%; }
.sync-hint { flex: 1; font-size: 10px; color: var(--muted-light); line-height: 1.45; }
@media (max-width: 768px) {
  .sync-hint { display: none; }
  .sync-footer .el-button { flex: 1; min-height: 44px; }
  .sync-actions .el-button { min-height: 38px; }
  .sync-item { padding: 12px; }
}
</style>