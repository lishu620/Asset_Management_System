<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>编号前缀</h3>
        <p>系统按“前缀 + 流水号”生成内部编号。前缀支持短横线（如 BG-DN-），录入资产时也可只填写数字后缀。流水号只增不减，软删除的编号不会被复用。</p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" @click="openCreate"><el-icon><Plus /></el-icon>新增前缀</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="prefixes" class="config-table" row-key="id">
      <el-table-column label="前缀" width="120">
        <template #default="{ row }"><span class="mono prefix-text">{{ row.prefix }}</span></template>
      </el-table-column>
      <el-table-column prop="name" label="名称" min-width="170" />
      <el-table-column label="下一个编号" min-width="160">
        <template #default="{ row }"><span class="mono preview-text">{{ row.preview }}</span></template>
      </el-table-column>
      <el-table-column prop="nextSeq" label="流水号" width="100" align="center" />
      <el-table-column prop="padWidth" label="补零位数" width="110" align="center" />
      <el-table-column label="状态" width="90" align="center">
        <template #default="{ row }">
          <el-switch :model-value="row.isActive" size="small" @change="toggleActive(row, $event)" />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150" align="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <div class="config-empty">暂无编号前缀，自动生成编号前请先新增。</div>
      </template>
    </el-table>

    <p class="panel-note">前缀创建后不可修改；如需调整流水号，请在编辑中设置，系统生成时会自动跳过已占用的编号。录入资产时可用“前缀 + 后缀”模式，只填数字后缀；例如前缀 BG-DN- + 0044 生成 BG-DN-0044。被任何资产（含已删除资产）使用的编号前缀不能删除，可改为停用。</p>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑编号前缀' : '新增编号前缀'" width="480px">
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="前缀" prop="prefix">
          <el-input
            v-model="form.prefix"
            :disabled="Boolean(editing)"
            maxlength="24"
            placeholder="例如：ZC、IT、BG-DN-"
            @input="form.prefix = String(form.prefix || '').toUpperCase()"
          />
          <div class="form-hint">以字母或数字开头，仅允许大写字母、数字和短横线，长度 1-24 位，创建后不可修改。</div>
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="form.name" maxlength="64" placeholder="例如：IT 资产、财务资产" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="下一个流水号">
            <el-input-number v-model="form.nextSeq" :min="1" :max="999999999" controls-position="right" style="width: 100%" />
          </el-form-item>
          <el-form-item label="补零位数">
            <el-input-number v-model="form.padWidth" :min="1" :max="10" controls-position="right" style="width: 100%" />
          </el-form-item>
        </div>
        <el-form-item label="启用">
          <el-switch v-model="form.isActive" />
          <span class="form-tip">停用后不能用于新编号生成</span>
        </el-form-item>
        <div class="preview-line">
          预计生成：<span class="mono preview-text">{{ preview }}</span>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { dictApi } from '@/api/index.js';

const prefixes = ref([]);
const loading = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref(null);
const formRef = ref(null);
const form = reactive({ prefix: '', name: '', nextSeq: 1, padWidth: 4, isActive: true });
const rules = {
  prefix: [
    { required: true, message: '请输入前缀', trigger: 'blur' },
    { pattern: /^[A-Z0-9][A-Z0-9-]{0,23}$/, message: '以字母或数字开头，仅允许字母、数字、短横线（1-24 位）', trigger: 'blur' },
  ],
};
const preview = computed(() => {
  const seq = String(Number(form.nextSeq) || 1).padStart(Number(form.padWidth) || 4, '0');
  return `${form.prefix || '前缀'}${seq}`;
});

async function load() {
  loading.value = true;
  try {
    prefixes.value = await dictApi.prefixes();
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  form.prefix = '';
  form.name = '';
  form.nextSeq = 1;
  form.padWidth = 4;
  form.isActive = true;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.prefix = row.prefix;
  form.name = row.name;
  form.nextSeq = row.nextSeq;
  form.padWidth = row.padWidth;
  form.isActive = row.isActive;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

async function save() {
  try {
    await formRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    if (editing.value) {
      await dictApi.updatePrefix(editing.value.id, {
        name: form.name,
        nextSeq: form.nextSeq,
        padWidth: form.padWidth,
        isActive: form.isActive,
      });
      ElMessage.success('编号前缀已更新');
    } else {
      await dictApi.createPrefix({ ...form, name: form.name || form.prefix });
      ElMessage.success('编号前缀已创建');
    }
    dialogVisible.value = false;
    await load();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function toggleActive(row, value) {
  try {
    await dictApi.updatePrefix(row.id, { isActive: value });
    row.isActive = value;
    ElMessage.success(value ? '前缀已启用' : '前缀已停用');
  } catch {
    // 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除编号前缀「${row.prefix}」吗？被资产编号使用时将无法删除。`,
      '删除编号前缀',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    await dictApi.deletePrefix(row.id);
    ElMessage.success('编号前缀已删除');
    await load();
  } catch {
    // 拦截器提示
  }
}

onMounted(load);
</script>

<style scoped>
.panel { background: #fff; border: 1px solid var(--border); border-radius: 15px; padding: 20px 22px; }
.panel-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 15px; }
.panel-toolbar h3 { margin: 0; font-size: 15px; color: var(--ink); }
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 660px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.prefix-text { font-weight: 650; color: var(--brand-700); background: #eef4fe; border: 1px solid #dbe7fd; padding: 2px 8px; border-radius: 5px; font-size: 12px; }
.preview-text { color: #0f766e; font-size: 12px; }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.form-hint { font-size: 10.5px; color: var(--muted-light); margin-top: 4px; }
.form-tip { margin-left: 10px; font-size: 10.5px; color: var(--muted-light); }
.preview-line { font-size: 11.5px; color: var(--muted); background: #f8fafc; border: 1px dashed #e2e8f0; border-radius: 8px; padding: 9px 12px; }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
}
</style>
