<template>
  <div class="import-page">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">DATA OPERATIONS</span>
        <h1>导入导出</h1>
        <p>使用 Excel 批量录入资产；导出当前台账用于盘点、审计或线下归档。</p>
      </div>
      <router-link to="/admin/assets">
        <el-button><el-icon><List /></el-icon>返回资产列表</el-button>
      </router-link>
    </div>

    <div class="import-grid">
      <section class="op-card">
        <div class="card-head">
          <span class="step">01</span>
          <div>
            <h2>下载导入模板</h2>
            <p>模板包含基础字段与已配置的扩展字段列，表头请勿修改。</p>
          </div>
        </div>
        <el-button :loading="templateLoading" @click="downloadTemplate">
          <el-icon><Download /></el-icon>下载 Excel 模板
        </el-button>

        <div class="tips">
          <div class="tip-title">填写要点</div>
          <ul>
            <li>资产名称、资产类型、资产状态为必填列。</li>
            <li>“编号类型”列填写电脑编号、打印机编号、仪器编号等；可不填，使用下方选择的默认编号类型。</li>
            <li>内部编号在同一编号类型内唯一，可包含括号、点、斜杠和中文；留空时按所选前缀自动生成。</li>
            <li>“内部编号后缀”与“内部编号”二选一：只填数字后缀时，系统拼接所选前缀并补零，例如 BG-DN- + 0044 → BG-DN-0044。</li>
            <li>部门、区域填写系统中已有名称；位置必须属于所填区域，且需先在“位置”中维护。</li>
            <li>财务编号可空、可重复，不参与唯一校验。</li>
            <li>有错误的行会被跳过，其余行正常导入，并在下方给出错误行号。</li>
            <li>照片请在资产编辑抽屉中上传，Excel 不包含照片。</li>
          </ul>
        </div>
      </section>

      <section class="op-card">
        <div class="card-head">
          <span class="step">02</span>
          <div>
            <h2>上传并导入</h2>
            <p>单次最多 1000 行、10MB；导入过程不会覆盖已有资产。</p>
          </div>
        </div>

        <div class="prefix-row">
          <label>默认编号类型</label>
          <el-select v-model="codeTypeId" clearable placeholder="默认第一个启用的编号类型" style="width: 260px">
            <el-option
              v-for="t in codeTypeOptions"
              :key="t.id"
              :label="t.isActive ? t.name : `${t.name}（已停用）`"
              :value="t.id"
            />
          </el-select>
        </div>
        <p class="field-note">
          Excel 中有“编号类型”列时按该列填写；没有该列或留空时使用这里的默认编号类型。
        </p>

        <div class="prefix-row">
          <label>空白编号使用前缀</label>
          <el-select v-model="prefixId" clearable placeholder="选择编号前缀" style="width: 260px">
            <el-option
              v-for="p in activePrefixes"
              :key="p.id"
              :label="`${p.prefix} · ${p.name}`"
              :value="p.id"
            >
              <div class="prefix-option">
                <span>{{ p.prefix }} · {{ p.name }}</span>
                <small>下一个 {{ p.preview }}</small>
              </div>
            </el-option>
          </el-select>
        </div>
        <p class="field-note">
          若 Excel 使用“内部编号后缀”列，或部分行编号留空，必须选择前缀；所有行都填写完整内部编号时可留空。
        </p>

        <el-upload
          v-model:file-list="fileList"
          class="upload-area"
          drag
          :auto-upload="false"
          :limit="1"
          accept=".xlsx"
          :on-exceed="onExceed"
          :on-change="onFileChange"
        >
          <el-icon class="upload-icon"><UploadFilled /></el-icon>
          <div class="el-upload__text">
            将 .xlsx 文件拖到此处，或<em>点击选择</em>
          </div>
          <template #tip>
            <div class="el-upload__tip">仅支持 .xlsx，单文件不超过 10MB</div>
          </template>
        </el-upload>

        <div class="import-actions">
          <el-button
            type="primary"
            :loading="importing"
            :disabled="!fileList.length"
            @click="runImport"
          >
            <el-icon><Upload /></el-icon>
            开始导入
          </el-button>
          <el-button v-if="result" @click="resetResult">清空结果</el-button>
        </div>
      </section>

      <section class="op-card export-card">
        <div class="card-head">
          <span class="step">03</span>
          <div>
            <h2>导出资产台账</h2>
            <p>导出全部在册资产，包含基础信息与扩展字段数据。</p>
          </div>
        </div>
        <div class="export-actions">
          <el-button :loading="exporting" @click="exportAll">
            <el-icon><Download /></el-icon>导出全部资产
          </el-button>
          <el-button :loading="exportingInstitution" @click="exportInstitution">
            <el-icon><Download /></el-icon>导出机构台账格式
          </el-button>
        </div>
        <p class="field-note">
          “机构台账格式”按电脑类、打印机、显示器分表，与机构现行 Excel 台账一致（编号统一写在“编号”列，
          位置重名时自动写成“区域-位置”）；其他类型资产放入“其他资产”表。
        </p>
        <p class="field-note">如需按状态、部门等条件导出，请到资产列表应用筛选后使用“导出”。</p>
      </section>
    </div>

    <section v-if="result" class="result-card fade-up">
      <div class="result-head">
        <div>
          <span class="result-title">导入结果</span>
          <div class="result-summary">
            <span class="res-item total">共处理 <strong>{{ result.total }}</strong> 行</span>
            <span class="res-item success">成功 <strong>{{ result.success }}</strong> 行</span>
            <span class="res-item failed" :class="{ zero: !result.failed }">失败 <strong>{{ result.failed }}</strong> 行</span>
          </div>
        </div>
        <router-link to="/admin/assets">
          <el-button size="small" type="primary" plain>查看资产列表</el-button>
        </router-link>
      </div>

      <el-table
        v-if="result.errors.length"
        :data="result.errors"
        size="small"
        max-height="300"
        class="error-table"
      >
        <el-table-column prop="row" label="Excel 行号" width="110" />
        <el-table-column prop="message" label="失败原因" min-width="360" />
      </el-table>

      <el-collapse v-if="result.created.length" class="created-collapse">
        <el-collapse-item :title="`成功导入的资产（${result.created.length}）`" name="created">
          <el-table :data="result.created" size="small" max-height="260">
            <el-table-column prop="row" label="行号" width="80" />
            <el-table-column prop="codeType" label="编号类型" width="110" />
            <el-table-column prop="internalCode" label="内部编号" width="160">
              <template #default="{ row }"><span class="mono code-text">{{ row.internalCode }}</span></template>
            </el-table-column>
            <el-table-column prop="name" label="资产名称" min-width="200" />
          </el-table>
        </el-collapse-item>
      </el-collapse>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { assetApi, dictApi } from '@/api/index.js';

const prefixes = ref([]);
const prefixId = ref(null);
const codeTypeOptions = ref([]);
const codeTypeId = ref(null);
const fileList = ref([]);
const templateLoading = ref(false);
const importing = ref(false);
const exporting = ref(false);
const exportingInstitution = ref(false);
const result = ref(null);

const activePrefixes = computed(() => prefixes.value.filter((p) => p.isActive));

onMounted(async () => {
  try {
    prefixes.value = await dictApi.prefixes();
    prefixId.value = activePrefixes.value[0]?.id ?? null;
    codeTypeOptions.value = await dictApi.codeTypes();
    codeTypeId.value = codeTypeOptions.value.find((t) => t.isActive)?.id ?? null;
  } catch {
    // 拦截器提示
  }
});

async function downloadTemplate() {
  templateLoading.value = true;
  try {
    await assetApi.importTemplate();
    ElMessage.success('模板已下载');
  } catch {
    // 拦截器提示
  } finally {
    templateLoading.value = false;
  }
}

function onFileChange(file) {
  if (!/\.xlsx$/i.test(file.name)) {
    ElMessage.warning('请选择 .xlsx 格式的 Excel 文件');
    fileList.value = [];
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('文件不能超过 10MB');
    fileList.value = [];
    return;
  }
  fileList.value = [file];
  result.value = null;
}

function onExceed(files) {
  fileList.value = [];
  const file = files[0];
  if (!file) return;
  fileList.value = [{ name: file.name, raw: file, size: file.size }];
  result.value = null;
}

async function runImport() {
  const file = fileList.value[0]?.raw;
  if (!file) return;
  importing.value = true;
  try {
    result.value = await assetApi.importFile(file, { prefixId: prefixId.value, codeTypeId: codeTypeId.value });
    if (result.value.failed === 0) {
      ElMessage.success(`导入完成，成功 ${result.value.success} 行`);
    } else {
      ElMessage.warning(`导入完成，成功 ${result.value.success} 行，失败 ${result.value.failed} 行`);
    }
  } catch {
    // 拦截器提示
  } finally {
    importing.value = false;
  }
}

function resetResult() {
  result.value = null;
  fileList.value = [];
}

async function exportAll() {
  exporting.value = true;
  try {
    const res = await assetApi.exportFile({});
    ElMessage.success(`已导出 ${res.count ?? ''} 条资产`);
  } catch {
    // 拦截器提示
  } finally {
    exporting.value = false;
  }
}

async function exportInstitution() {
  exportingInstitution.value = true;
  try {
    const res = await assetApi.exportInstitution({});
    ElMessage.success(`已导出机构台账格式 ${res.count ?? ''} 条资产`);
  } catch {
    // 拦截器提示
  } finally {
    exportingInstitution.value = false;
  }
}
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); }
.import-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.op-card {
  background: #fff; border: 1px solid var(--border); border-radius: 16px;
  padding: 20px 22px; box-shadow: var(--shadow-xs);
  display: flex; flex-direction: column; align-items: flex-start;
}
.export-card { grid-column: 1 / -1; }
.export-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.card-head { display: flex; gap: 13px; margin-bottom: 16px; }
.step {
  width: 32px; height: 32px; flex-shrink: 0; border-radius: 9px;
  background: #eef4fe; color: var(--brand-700);
  display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700; letter-spacing: .04em;
}
.card-head h2 { margin: 0; font-size: 15px; color: var(--ink); font-weight: 600; }
.card-head p { margin: 4px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.6; }
.tips { width: 100%; margin-top: 18px; padding: 13px 15px; background: #f8fafc; border: 1px solid #eef2f7; border-radius: 10px; }
.tip-title { font-size: 11.5px; font-weight: 600; color: #475569; margin-bottom: 7px; }
.tips ul { margin: 0; padding-left: 16px; }
.tips li { font-size: 11px; color: var(--muted); line-height: 1.8; }
.prefix-row { display: flex; align-items: center; gap: 12px; width: 100%; margin-bottom: 4px; }
.prefix-row label { font-size: 12px; color: #475569; }
.prefix-option { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.prefix-option small { color: var(--muted-light); font-size: 10.5px; }
.field-note { font-size: 10.5px; color: var(--muted-light); line-height: 1.6; margin: 6px 0 14px; }
.upload-area { width: 100%; }
.upload-area :deep(.el-upload) { width: 100%; }
.upload-area :deep(.el-upload-dragger) { width: 100%; padding: 26px 16px; border-radius: 12px; background: #fbfcff; border-color: #dbe4f2; }
.upload-area :deep(.el-upload-dragger:hover) { border-color: var(--brand-500); background: #f8fbff; }
.upload-icon { font-size: 34px; color: #94b8f4; margin-bottom: 8px; }
.upload-area :deep(.el-upload__text) { font-size: 12.5px; color: var(--muted); }
.upload-area :deep(em) { color: var(--brand-600); font-style: normal; }
.import-actions { display: flex; gap: 9px; margin-top: 15px; }
.result-card { margin-top: 16px; background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 20px 22px; box-shadow: var(--shadow-xs); }
.result-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px; }
.result-title { font-size: 15px; font-weight: 600; color: var(--ink); }
.result-summary { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 8px; }
.res-item { font-size: 11.5px; padding: 3px 9px; border-radius: 999px; background: #f1f5f9; color: #475569; }
.res-item strong { font-weight: 650; }
.res-item.success { background: #f0fdf4; color: #15803d; }
.res-item.failed { background: #fef2f2; color: #b91c1c; }
.res-item.failed.zero { background: #f8fafc; color: #64748b; }
.error-table { border: 1px solid #fecaca; border-radius: 10px; overflow: hidden; margin-bottom: 12px; }
.created-collapse { border-top: 1px solid var(--border); border-bottom: 0; }
@media (max-width: 960px) {
  .import-grid { grid-template-columns: 1fr; }
  .export-card { grid-column: auto; }
  .admin-heading { flex-direction: column; align-items: flex-start; }
  .prefix-row { flex-direction: column; align-items: stretch; }
  .prefix-row :deep(.el-select) { width: 100% !important; }
}
</style>
