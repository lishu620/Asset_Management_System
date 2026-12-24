<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>资产类型</h3>
        <p>资产类型可扩展。新增类型后，到“类型模板”为其配置扩展字段，即可在资产录入时使用。</p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" @click="openCreate"><el-icon><Plus /></el-icon>新增类型</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="types" class="config-table" row-key="id">
      <el-table-column label="类型名称" min-width="180">
        <template #default="{ row }">
          <span class="type-name">
            {{ row.name }}
            <span v-if="!row.isActive" class="inactive-tag">已停用</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="系统编码" width="130">
        <template #default="{ row }"><span class="mono code-text">{{ row.code }}</span></template>
      </el-table-column>
      <el-table-column label="引用资产" width="110" align="center">
        <template #default="{ row }">{{ row.assetCount }}</template>
      </el-table-column>
      <el-table-column prop="sortOrder" label="排序值" width="100" align="center" />
      <el-table-column label="启用" width="90" align="center">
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
        <div class="config-empty">暂无资产类型。</div>
      </template>
    </el-table>

    <p class="panel-note">类型编码由系统生成，用于内部稳定标识；操作员只需维护名称、排序与启用状态。停用后不能新建或导入该类型资产，已有资产仍可查看与编辑；被资产引用的类型不能删除。</p>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑资产类型' : '新增资产类型'" width="460px">
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="类型名称" prop="name">
          <el-input v-model="form.name" maxlength="32" placeholder="例如：网络设备、试剂冰箱、笔记本电脑" />
        </el-form-item>
        <el-form-item label="排序值">
          <el-input-number v-model="form.sortOrder" :min="0" :max="99999" :step="10" controls-position="right" style="width: 180px" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.isActive" />
          <span class="form-tip">停用后不进入新建/导入选项</span>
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
const types = ref([]);
const loading = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref(null);
const formRef = ref(null);
const form = reactive({ name: '', sortOrder: 0, isActive: true });
const rules = { name: [{ required: true, message: '请输入类型名称', trigger: 'blur' }] };

async function load() {
  loading.value = true;
  try {
    types.value = await dictApi.assetTypes();
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  form.name = '';
  form.sortOrder = (types.value.at(-1)?.sortOrder || 0) + 10;
  form.isActive = true;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.name = row.name;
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
      await dictApi.updateAssetType(editing.value.id, { ...form });
      ElMessage.success('资产类型已更新');
    } else {
      await dictApi.createAssetType({ ...form });
      ElMessage.success('资产类型已创建，请继续配置类型字段模板');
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
    await dictApi.updateAssetType(row.id, { isActive: value });
    row.isActive = value;
    ElMessage.success(value ? '资产类型已启用' : '资产类型已停用');
    await meta.fetch(true);
  } catch {
    // 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除资产类型「${row.name}」吗？被资产引用时不能删除，可改为停用。`,
      '删除资产类型',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    await dictApi.deleteAssetType(row.id);
    ElMessage.success('资产类型已删除');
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
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 640px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.type-name { font-size: 13px; color: var(--text); }
.inactive-tag { margin-left: 7px; font-size: 10px; color: #94a3b8; background: #f1f5f9; border-radius: 4px; padding: 1px 5px; }
.code-text { font-size: 10.5px; color: var(--muted); }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
.form-tip { margin-left: 10px; font-size: 10.5px; color: var(--muted-light); }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
}
</style>
