<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>{{ label }}管理</h3>
        <p>{{ description }}</p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" @click="openCreate(null)"><el-icon><Plus /></el-icon>新增根节点</el-button>
      </div>
    </div>

    <el-table
      v-loading="loading"
      :data="tree"
      row-key="id"
      :tree-props="{ children: 'children' }"
      default-expand-all
      class="config-table"
    >
      <el-table-column label="名称" min-width="280">
        <template #default="{ row }">
          <span class="node-name">
            <span class="node-icon"><el-icon><Folder /></el-icon></span>
            {{ row.name }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="节点 ID" width="110">
        <template #default="{ row }"><span class="mono node-id">{{ row.id }}</span></template>
      </el-table-column>
      <el-table-column prop="sortOrder" label="排序值" width="100" align="center" />
      <el-table-column label="操作" width="230" align="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="openCreate(row)">新增下级</el-button>
          <el-button link size="small" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <div class="config-empty">暂无{{ label }}节点，点击右上角新增。</div>
      </template>
    </el-table>

    <p class="panel-note">删除节点前需先移除其下级；被资产或资产组引用的节点不能删除。筛选资产时会自动包含所选节点的全部下级。</p>

    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="480px">
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item :label="`${label}名称`" prop="name">
          <el-input v-model="form.name" maxlength="64" placeholder="请输入名称" />
        </el-form-item>
        <el-form-item label="上级节点">
          <el-tree-select
            v-model="form.parentId"
            :data="parentTree"
            :props="{ label: 'name', children: 'children' }"
            node-key="id"
            check-strictly
            clearable
            filterable
            :render-after-expand="false"
            placeholder="留空表示根节点"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="排序值">
          <el-input-number v-model="form.sortOrder" :min="0" :max="99999" :step="10" controls-position="right" style="width: 180px" />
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
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { dictApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';
import { buildTree } from '@/utils/index.js';

const props = defineProps({
  table: { type: String, required: true },
  label: { type: String, required: true },
  description: { type: String, default: '' },
});
const meta = useMetaStore();

const nodes = ref([]);
const loading = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref(null);
const formRef = ref(null);
const form = reactive({ name: '', parentId: null, sortOrder: 0 });
const rules = { name: [{ required: true, message: '请输入名称', trigger: 'blur' }] };

const tree = computed(() => buildTree(nodes.value));
const dialogTitle = computed(() => (editing.value ? `编辑${props.label}` : `新增${props.label}`));

function subtreeIds(rows, id) {
  const ids = new Set([Number(id)]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (row.parentId != null && ids.has(Number(row.parentId)) && !ids.has(Number(row.id))) {
        ids.add(Number(row.id));
        changed = true;
      }
    }
  }
  return ids;
}

const parentTree = computed(() => {
  if (!editing.value) return buildTree(nodes.value);
  const exclude = subtreeIds(nodes.value, editing.value.id);
  return buildTree(nodes.value.filter((node) => !exclude.has(Number(node.id))));
});

async function load() {
  loading.value = true;
  try {
    nodes.value = await dictApi.tree(props.table);
  } finally {
    loading.value = false;
  }
}

function siblingDefaults(parentId) {
  const siblings = nodes.value.filter((n) => (n.parentId ?? null) === (parentId ?? null));
  return (siblings.reduce((max, n) => Math.max(max, n.sortOrder || 0), 0)) + 10;
}

function openCreate(parent) {
  editing.value = null;
  form.name = '';
  form.parentId = parent?.id ?? null;
  form.sortOrder = siblingDefaults(parent?.id ?? null);
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.name = row.name;
  form.parentId = row.parentId ?? null;
  form.sortOrder = row.sortOrder ?? 0;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

async function save() {
  try {
    await formRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    const payload = { name: form.name, parentId: form.parentId ?? null, sortOrder: form.sortOrder };
    if (editing.value) {
      await dictApi.updateNode(props.table, editing.value.id, payload);
      ElMessage.success(`${props.label}已更新`);
    } else {
      await dictApi.createNode(props.table, payload);
      ElMessage.success(`${props.label}已创建`);
    }
    dialogVisible.value = false;
    await Promise.all([load(), meta.fetch(true)]);
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除${props.label}「${row.name}」吗？存在下级、资产引用或资产组引用时将无法删除。`,
      `删除${props.label}`,
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    await dictApi.deleteNode(props.table, row.id);
    ElMessage.success(`${props.label}已删除`);
    await Promise.all([load(), meta.fetch(true)]);
  } catch {
    // 拦截器提示
  }
}

function onAreaLocationsChanged() {
  if (props.table === 'areas') load();
}

onMounted(() => {
  load();
  window.addEventListener('area-locations:changed', onAreaLocationsChanged);
});
onUnmounted(() => {
  window.removeEventListener('area-locations:changed', onAreaLocationsChanged);
});
</script>

<style scoped>
.panel { background: #fff; border: 1px solid var(--border); border-radius: 15px; padding: 20px 22px; }
.panel-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 15px; }
.panel-toolbar h3 { margin: 0; font-size: 15px; color: var(--ink); }
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 640px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.node-name { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; color: var(--text); }
.node-icon { color: #94a3b8; font-size: 14px; }
.node-id { font-size: 10.5px; color: var(--muted-light); }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
}
</style>
