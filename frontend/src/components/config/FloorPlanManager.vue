<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>平面图</h3>
        <p>
          上传机构平面图（PNG / JPG / WebP，建议 2MB 以内、长宽清晰），选择所属区域后可在图上直接标注位置；
          发布后访客可在“平面图”页面按房间查找资产，资产详情也会给出平面图跳转。
        </p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" :disabled="!areas.length" @click="openCreate">
          <el-icon><Upload /></el-icon>上传平面图
        </el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="plans" class="config-table" row-key="id">
      <el-table-column label="所属区域" min-width="150">
        <template #default="{ row }">{{ row.areaName || '—' }}</template>
      </el-table-column>
      <el-table-column label="平面图名称" min-width="180">
        <template #default="{ row }">
          <el-button link type="primary" @click="openEdit(row)">{{ row.title }}</el-button>
        </template>
      </el-table-column>
      <el-table-column label="标注点" width="90" align="center">
        <template #default="{ row }">{{ row.markerCount }}</template>
      </el-table-column>
      <el-table-column label="访客可见" width="100" align="center">
        <template #default="{ row }">
          <el-switch :model-value="row.isPublished" size="small" @change="togglePublished(row, $event)" />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="210" align="right">
        <template #default="{ row }">
          <router-link :to="`/admin/floorplans?plan=${row.id}`">
            <el-button link type="primary" size="small">标注位置</el-button>
          </router-link>
          <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <div class="config-empty">{{ areas.length ? '还没有平面图，点击右上角上传。' : '请先在“区域”中创建区域。' }}</div>
      </template>
    </el-table>

    <p class="panel-note">标注与“位置”关联后，访客点击平面图上的房间即可看到该房间的资产；未发布时只有登录的操作员可见。</p>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑平面图' : '上传平面图'" width="520px">
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="所属区域" prop="areaId">
          <el-tree-select
            v-model="form.areaId"
            :data="areaTree"
            :props="{ label: 'name', children: 'children' }"
            node-key="id"
            check-strictly
            filterable
            :render-after-expand="false"
            placeholder="请选择区域"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="平面图名称" prop="title">
          <el-input v-model="form.title" maxlength="64" placeholder="例如：一楼平面图、8楼 A 区" />
        </el-form-item>
        <el-form-item v-if="!editing" label="平面图图片" required>
          <el-upload
            drag
            :auto-upload="false"
            :limit="1"
            accept="image/png,image/jpeg,image/webp"
            :file-list="fileList"
            :on-change="onFileChange"
            :on-remove="() => { fileList = []; }"
          >
            <el-icon class="upload-icon"><UploadFilled /></el-icon>
            <div class="el-upload__text">拖入图片或<em>点击选择</em></div>
            <template #tip><div class="el-upload__tip">支持 PNG、JPG、WebP，不超过 20MB</div></template>
          </el-upload>
        </el-form-item>
        <el-form-item label="访客可见">
          <el-switch v-model="form.isPublished" />
          <span class="form-tip">发布前仅操作员可见</span>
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
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { dictApi, floorPlanApi } from '@/api/index.js';
import { buildTree } from '@/utils/index.js';

const plans = ref([]);
const areas = ref([]);
const loading = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref(null);
const formRef = ref(null);
const fileList = ref([]);
const form = reactive({ areaId: null, title: '', isPublished: false });
const rules = {
  areaId: [{ required: true, message: '请选择所属区域', trigger: 'change' }],
  title: [{ required: true, message: '请输入平面图名称', trigger: 'blur' }],
};
const areaTree = computed(() => buildTree(areas.value));

async function load() {
  loading.value = true;
  try {
    const [planRows, areaRows] = await Promise.all([floorPlanApi.list(), dictApi.tree('areas')]);
    plans.value = planRows;
    areas.value = areaRows;
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  form.areaId = null;
  form.title = '';
  form.isPublished = false;
  fileList.value = [];
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.areaId = row.areaId;
  form.title = row.title;
  form.isPublished = row.isPublished;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function onFileChange(file) {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.raw?.type || '')) {
    ElMessage.warning('仅支持 PNG、JPG、WebP 图片');
    fileList.value = [];
    return;
  }
  fileList.value = [file];
}

async function save() {
  try {
    await formRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    if (editing.value) {
      await floorPlanApi.update(editing.value.id, { areaId: form.areaId, title: form.title, isPublished: form.isPublished });
      ElMessage.success('平面图已更新');
    } else {
      const file = fileList.value[0]?.raw;
      if (!file) { ElMessage.warning('请选择平面图图片'); return; }
      await floorPlanApi.create(file, { areaId: form.areaId, title: form.title, isPublished: form.isPublished });
      ElMessage.success('平面图已上传，接下来可在图上标注位置');
    }
    dialogVisible.value = false;
    await load();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function togglePublished(row, value) {
  try {
    await floorPlanApi.update(row.id, { isPublished: value });
    row.isPublished = value;
    ElMessage.success(value ? '已发布给访客' : '已取消发布');
  } catch {
    // 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确定删除平面图「${row.title}」吗？图上的 ${row.markerCount} 个标注会一并删除（位置和资产不受影响）。`, '删除平面图', { type: 'warning' });
  } catch { return; }
  try {
    await floorPlanApi.remove(row.id);
    ElMessage.success('平面图已删除');
    await load();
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
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 680px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
.form-tip { margin-left: 10px; font-size: 10.5px; color: var(--muted-light); }
.upload-icon { font-size: 34px; color: #94a3b8; }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
}
</style>
