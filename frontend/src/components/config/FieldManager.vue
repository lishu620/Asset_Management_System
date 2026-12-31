<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>扩展字段</h3>
        <p>扩展字段用于表达不同类型资产的差异。字段需在“类型模板”中启用后，才会出现在对应类型的资产表单中。</p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" @click="openCreate"><el-icon><Plus /></el-icon>新增字段</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="fields" class="config-table" row-key="id">
      <el-table-column label="字段名称" min-width="160">
        <template #default="{ row }">
          <span class="field-label">{{ row.label }}</span>
          <span v-if="!row.isActive" class="inactive-tag">已停用</span>
        </template>
      </el-table-column>
      <el-table-column label="字段标识" width="140">
        <template #default="{ row }"><span class="mono field-key">{{ row.key }}</span></template>
      </el-table-column>
      <el-table-column label="数据类型" width="120">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="typeTag(row.dataType)">{{ typeLabel(row.dataType) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="选项 / 说明" min-width="190">
        <template #default="{ row }">
          <div v-if="row.dataType === 'select'" class="option-chips">
            <span v-for="option in row.options.slice(0, 3)" :key="option" class="option-chip">{{ option }}</span>
            <span v-if="row.options.length > 3" class="option-more">+{{ row.options.length - 3 }}</span>
          </div>
          <span v-else class="muted-note">{{ typeHint(row.dataType) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="关联资产" min-width="150">
        <template #default="{ row }">
          <span v-if="row.refAssetTypeId" class="muted-note">
            取「{{ meta.typeMap.get(Number(row.refAssetTypeId))?.name || '未知类型' }}」的{{ refKeyLabel(row.refFieldKey) }}
          </span>
          <span v-else class="muted-note">—</span>
        </template>
      </el-table-column>
      <el-table-column label="数据量" width="90" align="center">
        <template #default="{ row }">{{ row.valueCount }}</template>
      </el-table-column>
      <el-table-column label="模板引用" width="100" align="center">
        <template #default="{ row }">{{ row.templateCount }}</template>
      </el-table-column>
      <el-table-column label="启用" width="80" align="center">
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
        <div class="config-empty">暂无扩展字段。如果所有资产共用基础字段，可以不配置。</div>
      </template>
    </el-table>

    <p class="panel-note">字段标识创建后不可修改；已有资产数据的字段不能删除或修改数据类型。停用字段会从表单与类型模板中隐藏，但历史数据保留。</p>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑扩展字段' : '新增扩展字段'" width="540px">
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="字段名称" prop="label">
            <el-input v-model="form.label" maxlength="64" placeholder="例如：CPU 型号" />
          </el-form-item>
          <el-form-item label="字段标识" prop="key">
            <el-input
              v-model="form.key"
              :disabled="Boolean(editing)"
              maxlength="64"
              placeholder="例如：cpu_model"
              @input="form.key = String(form.key || '').toLowerCase()"
            />
          </el-form-item>
        </div>
        <el-form-item label="数据类型" prop="dataType">
          <el-select v-model="form.dataType" :disabled="Boolean(editing && editing.valueCount > 0)" style="width: 100%">
            <el-option v-for="type in typeOptions" :key="type.value" :label="type.label" :value="type.value" />
          </el-select>
          <div v-if="editing && editing.valueCount > 0" class="form-hint">该字段已有数据，不能修改数据类型。</div>
        </el-form-item>
        <el-form-item v-if="form.dataType === 'select'" label="下拉选项" prop="options">
          <el-select
            v-model="form.options"
            multiple
            filterable
            allow-create
            default-first-option
            placeholder="输入选项后按回车添加"
            style="width: 100%"
          />
          <div class="form-hint">至少配置一个选项；用于资产表单的下拉选择。</div>
        </el-form-item>
        <el-form-item label="关联资产（可选）">
          <div class="ref-config">
            <el-select
              v-model="form.refAssetTypeId"
              clearable
              placeholder="关联到哪个资产类型"
              class="ref-select"
              @change="onRefTypeChange"
            >
              <el-option
                v-for="type in meta.assetTypes"
                :key="type.id"
                :label="type.isActive ? type.name : `${type.name}（已停用）`"
                :value="type.id"
              />
            </el-select>
            <el-select
              v-model="form.refFieldKey"
              clearable
              :disabled="!form.refAssetTypeId"
              placeholder="取该类型的哪个编号"
              class="ref-select"
            >
              <el-option label="内部编号" value="internal_code" />
              <el-option label="财务编号" value="finance_code" />
              <el-option
                v-for="field in refFieldOptions"
                :key="field.key"
                :label="`扩展字段：${field.label}`"
                :value="field.key"
              />
            </el-select>
          </div>
          <div class="form-hint">
            如“仪器电脑”的“仪器编号”关联到“C类仪器”的“内部编号”：录入时直接从下拉里选已有仪器，
            仪器改编号后这里自动跟着变，不用手工输入。已录入数据的字段不能再改关联设置。
          </div>
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.isActive" />
          <span class="form-tip">停用后不出现在表单和模板中</span>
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
import { dictApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';

const meta = useMetaStore();
const fields = ref([]);
const loading = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref(null);
const formRef = ref(null);

const typeOptions = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'date', label: '日期' },
  { value: 'select', label: '下拉选项' },
  { value: 'attachment', label: '附件标识' },
];

const form = reactive({
  key: '', label: '', dataType: 'text', options: [], isActive: true,
  refAssetTypeId: null, refFieldKey: null,
});
// 关联目标类型下可作为取值的扩展字段（来自类型模板）
const refFieldOptions = computed(() => (
  form.refAssetTypeId
    ? meta.fieldsForType(form.refAssetTypeId).filter((f) => f.key !== form.key)
    : []
));
const rules = {
  label: [{ required: true, message: '请输入字段名称', trigger: 'blur' }],
  key: [
    { required: true, message: '请输入字段标识', trigger: 'blur' },
    { pattern: /^[a-z][a-z0-9_]{1,63}$/, message: '以小写字母开头，仅允许小写字母、数字和下划线', trigger: 'blur' },
  ],
  dataType: [{ required: true, message: '请选择数据类型', trigger: 'change' }],
  options: [{
    validator: (rule, value, callback) => {
      if (form.dataType === 'select' && (!value || !value.length)) callback(new Error('下拉字段至少需要一个选项'));
      else callback();
    },
    trigger: 'change',
  }],
};

const refKeyLabel = (key) => ({
  internal_code: '内部编号',
  finance_code: '财务编号',
}[key] || (fields.value.find((f) => f.key === key)?.label ? `扩展字段「${fields.value.find((f) => f.key === key).label}」` : key));

function onRefTypeChange() {
  form.refFieldKey = null;
}

const typeLabel = (type) => typeOptions.find((t) => t.value === type)?.label || type;
const typeTag = (type) => ({ text: 'info', number: 'success', date: 'warning', select: 'primary', textarea: 'info', attachment: 'danger' }[type] || 'info');
const typeHint = (type) => ({
  text: '短文本',
  textarea: '长文本',
  number: '数字校验',
  date: 'YYYY-MM-DD',
  attachment: '保存附件 ID',
}[type] || '');

async function load() {
  loading.value = true;
  try {
    fields.value = await dictApi.fields();
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  form.key = '';
  form.label = '';
  form.dataType = 'text';
  form.options = [];
  form.isActive = true;
  form.refAssetTypeId = null;
  form.refFieldKey = null;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.key = row.key;
  form.label = row.label;
  form.dataType = row.dataType;
  form.options = [...(row.options || [])];
  form.isActive = row.isActive;
  form.refAssetTypeId = row.refAssetTypeId ?? null;
  form.refFieldKey = row.refFieldKey || null;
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
      await dictApi.updateField(editing.value.id, {
        label: form.label,
        dataType: form.dataType,
        options: form.options,
        isActive: form.isActive,
        refAssetTypeId: form.refAssetTypeId ?? null,
        refFieldKey: form.refAssetTypeId ? form.refFieldKey : null,
      });
      ElMessage.success('扩展字段已更新');
    } else {
      await dictApi.createField({
        key: form.key,
        label: form.label,
        dataType: form.dataType,
        options: form.options,
        isActive: form.isActive,
        refAssetTypeId: form.refAssetTypeId ?? null,
        refFieldKey: form.refAssetTypeId ? form.refFieldKey : null,
      });
      ElMessage.success('扩展字段已创建');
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
    await dictApi.updateField(row.id, { isActive: value });
    row.isActive = value;
    ElMessage.success(value ? '字段已启用' : '字段已停用');
    await meta.fetch(true);
  } catch {
    // 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除扩展字段「${row.label}」吗？已有资产数据时无法删除，可改为停用。`,
      '删除扩展字段',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    await dictApi.deleteField(row.id);
    ElMessage.success('扩展字段已删除');
    await Promise.all([load(), meta.fetch(true)]);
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
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 700px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.field-label { font-size: 13px; color: var(--text); }
.inactive-tag { margin-left: 7px; font-size: 10px; color: #94a3b8; background: #f1f5f9; border-radius: 4px; padding: 1px 5px; }
.field-key { font-size: 11px; color: #475569; background: #f8fafc; border: 1px solid #eef2f7; border-radius: 4px; padding: 2px 6px; white-space: nowrap; }
.option-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.option-chip { font-size: 10px; color: #475569; background: #f1f5f9; border-radius: 4px; padding: 1px 6px; }
.option-more { font-size: 10px; color: var(--muted-light); padding: 1px 2px; }
.muted-note { font-size: 11px; color: var(--muted-light); }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.form-hint { font-size: 10.5px; color: var(--muted-light); line-height: 1.5; margin-top: 4px; }
.form-tip { margin-left: 10px; font-size: 10.5px; color: var(--muted-light); }
.ref-config { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; width: 100%; }
.ref-select { width: 100%; }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
  .form-grid { grid-template-columns: 1fr; }
}
</style>
