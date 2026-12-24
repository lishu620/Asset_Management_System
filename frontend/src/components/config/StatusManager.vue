<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>状态管理</h3>
        <p>状态为动态字典：可新增、改名、调色、停用；被资产引用时不能删除。筛选控件会自动同步所有状态。</p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" @click="openCreate"><el-icon><Plus /></el-icon>新增状态</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="statuses" class="config-table" row-key="id">
      <el-table-column label="状态名称" min-width="180">
        <template #default="{ row }">
          <span class="status-name">
            <span class="color-dot" :style="{ background: row.color }" />
            {{ row.name }}
            <span v-if="!row.isActive" class="inactive-tag">已停用</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="颜色" width="130">
        <template #default="{ row }">
          <span class="mono color-hex">{{ row.color }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="sortOrder" label="排序值" width="100" align="center" />
      <el-table-column label="引用资产" width="110" align="center">
        <template #default="{ row }">
          <span class="count-text">{{ row.assetCount }}</span>
        </template>
      </el-table-column>
      <el-table-column label="启用" width="90" align="center">
        <template #default="{ row }">
          <el-switch
            :model-value="row.isActive"
            size="small"
            @change="toggleActive(row, $event)"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150" align="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <div class="config-empty">暂无状态，请至少保留一个可用状态。</div>
      </template>
    </el-table>

    <p class="panel-note">停用状态不会出现在新建/编辑资产的下拉中，但已有资产仍保留该状态；删除仅适用于从未被引用的状态。</p>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑状态' : '新增状态'" width="460px">
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="状态名称" prop="name">
          <el-input v-model="form.name" maxlength="32" placeholder="例如：使用中、借出、待验收" />
        </el-form-item>
        <el-form-item label="标识颜色">
          <div class="color-row">
            <el-color-picker v-model="form.color" :predefine="predefineColors" />
            <span class="mono">{{ form.color }}</span>
          </div>
        </el-form-item>
        <el-form-item label="排序值">
          <el-input-number v-model="form.sortOrder" :min="0" :max="99999" :step="10" controls-position="right" style="width: 180px" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.isActive" />
          <span class="form-tip">停用后不会出现在资产表单中</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { dictApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';

const meta = useMetaStore();
const statuses = ref([]);
const loading = ref(false);
const dialogVisible = ref(false);
const saving = ref(false);
const editing = ref(null);
const formRef = ref(null);
const form = reactive({ name: '', color: '#2a78d6', sortOrder: 0, isActive: true });
const predefineColors = ['#0ca30c', '#2a78d6', '#fab219', '#64748b', '#d03b3b', '#7c3aed', '#0f766e', '#db2777'];
const rules = { name: [{ required: true, message: '请输入状态名称', trigger: 'blur' }] };

async function load() {
  loading.value = true;
  try {
    statuses.value = await dictApi.statuses();
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  form.name = '';
  form.color = '#2a78d6';
  form.sortOrder = (statuses.value.at(-1)?.sortOrder || 0) + 10;
  form.isActive = true;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.name = row.name;
  form.color = row.color;
  form.sortOrder = row.sortOrder;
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
      await dictApi.updateStatus(editing.value.id, { ...form });
      ElMessage.success('状态已更新');
    } else {
      await dictApi.createStatus({ ...form });
      ElMessage.success('状态已创建');
    }
    dialogVisible.value = false;
    await Promise.all([load(), meta.fetch(true)]);
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function toggleActive(row, value) {
  try {
    await dictApi.updateStatus(row.id, { isActive: value });
    row.isActive = value;
    ElMessage.success(value ? '状态已启用' : '状态已停用');
    await meta.fetch(true);
  } catch {
    // 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除状态「${row.name}」吗？被资产引用的状态无法删除，可改为停用。`,
      '删除状态',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    await dictApi.deleteStatus(row.id);
    ElMessage.success('状态已删除');
    await Promise.all([load(), meta.fetch(true)]);
  } catch {
    // 拦截器提示
  }
}

onMounted(load);
</script>

<style scoped>
.panel { background: #fff; border: 1px solid var(--border); border-radius: 15px; padding: 20px 22px; }
.panel-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 16px; }
.panel-toolbar h3 { margin: 0; font-size: 15px; color: var(--ink); }
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 620px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.config-table { width: 100%; }
.status-name { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; color: var(--text); }
.color-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.inactive-tag { font-size: 10px; color: #94a3b8; background: #f1f5f9; border-radius: 4px; padding: 1px 5px; }
.color-hex { font-size: 11px; color: var(--muted); }
.count-text { font-size: 12px; color: #475569; font-variant-numeric: tabular-nums; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.color-row { display: flex; align-items: center; gap: 10px; }
.color-row .mono { font-size: 11px; color: var(--muted); }
.form-tip { margin-left: 10px; font-size: 10.5px; color: var(--muted-light); }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
}
</style>
