<template>
  <div class="excel-tools">
    <div class="excel-copy">
      <strong>区域 / 位置批量维护</strong>
      <span>
        区域和位置较多时，可导出 Excel 批量修改后上传。支持新增、更新和删除；
        删除行请在“操作”列填写“删除”，仍受资产引用保护。
      </span>
    </div>
    <div class="excel-actions">
      <el-button :loading="downloadingTemplate" @click="downloadTemplate">
        <el-icon><Download /></el-icon>下载模板
      </el-button>
      <el-button :loading="exporting" @click="exportCurrent">
        <el-icon><Document /></el-icon>导出当前
      </el-button>
      <el-button type="primary" :loading="uploading" @click="pickFile">
        <el-icon><Upload /></el-icon>上传 Excel
      </el-button>
      <input
        ref="fileInput"
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        class="file-input"
        @change="onFileChange"
      />
    </div>

    <el-dialog v-model="resultVisible" title="区域 / 位置导入结果" width="680px">
      <template v-if="result">
        <el-alert
          :type="result.errors?.length ? 'warning' : 'success'"
          :closable="false"
          show-icon
          class="result-alert"
        >
          <template #title>
            区域：新增 {{ result.areas.created }}，更新 {{ result.areas.updated }}，
            删除 {{ result.areas.deleted }}，失败 {{ result.areas.failed }}
          </template>
          <template #default>
            位置：新增 {{ result.locations.created }}，更新 {{ result.locations.updated }}，
            删除 {{ result.locations.deleted }}，失败 {{ result.locations.failed }}
            <span v-if="result.errors?.length">。失败行未影响其他行，可修正后重新上传。</span>
          </template>
        </el-alert>
        <el-table v-if="result.errors?.length" :data="result.errors" max-height="360" class="result-table">
          <el-table-column prop="sheet" label="工作表" width="100" />
          <el-table-column prop="row" label="行号" width="80" align="center" />
          <el-table-column prop="message" label="失败原因" min-width="360" />
        </el-table>
      </template>
      <template #footer>
        <el-button type="primary" @click="resultVisible = false">知道了</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { dictApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';

const meta = useMetaStore();
const fileInput = ref(null);
const uploading = ref(false);
const exporting = ref(false);
const downloadingTemplate = ref(false);
const resultVisible = ref(false);
const result = ref(null);

async function downloadTemplate() {
  downloadingTemplate.value = true;
  try {
    await dictApi.areaLocationTemplate();
  } catch {
    // 拦截器提示
  } finally {
    downloadingTemplate.value = false;
  }
}

async function exportCurrent() {
  exporting.value = true;
  try {
    await dictApi.exportAreaLocations();
  } catch {
    // 拦截器提示
  } finally {
    exporting.value = false;
  }
}

function pickFile() {
  fileInput.value?.click();
}

async function onFileChange(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!/\.xlsx$/i.test(file.name)) {
    ElMessage.warning('请选择 .xlsx 格式的 Excel 文件');
    return;
  }
  try {
    await ElMessageBox.confirm(
      `将导入「${file.name}」。操作列为“删除”的行会删除对应区域/位置，被资产引用时会失败并跳过。`,
      '上传区域 / 位置 Excel',
      { type: 'warning', confirmButtonText: '开始导入', cancelButtonText: '取消' },
    );
  } catch { return; }

  uploading.value = true;
  try {
    const data = await dictApi.importAreaLocations(file);
    result.value = data;
    resultVisible.value = true;
    await meta.fetch(true).catch(() => {});
    window.dispatchEvent(new CustomEvent('area-locations:changed'));
  } catch {
    // 拦截器提示
  } finally {
    uploading.value = false;
  }
}
</script>

<style scoped>
.excel-tools {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 13px 16px; margin-bottom: 14px;
  background: linear-gradient(135deg, #f8fbff, #f1f7ff);
  border: 1px solid #dbeafe; border-radius: 12px;
}
.excel-copy { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.excel-copy strong { font-size: 12.5px; color: var(--ink); }
.excel-copy span { font-size: 11px; color: var(--muted); line-height: 1.55; }
.excel-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.excel-actions :deep(.el-button) { margin-left: 0; }
.file-input { display: none; }
.result-alert { margin-bottom: 12px; }
.result-table { border: 1px solid var(--border); border-radius: 8px; }
@media (max-width: 860px) {
  .excel-tools { flex-direction: column; align-items: stretch; }
  .excel-actions { flex-wrap: wrap; }
}
</style>