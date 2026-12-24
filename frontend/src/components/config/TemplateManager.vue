<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>类型字段模板</h3>
        <p>为每种资产类型启用需要的扩展字段，并设置必填、列表显示与排序。不同类型可以共用同一字段，也可以完全不同。</p>
      </div>
      <div class="toolbar-actions">
        <el-select v-model="selectedTypeId" placeholder="选择资产类型" style="width: 170px" @change="loadTemplate">
          <el-option
            v-for="type in meta.assetTypes"
            :key="type.id"
            :label="type.isActive ? type.name : `${type.name}（已停用）`"
            :value="type.id"
          />
        </el-select>
        <el-button type="primary" :loading="saving" :disabled="!selectedTypeId" @click="save">
          <el-icon><Check /></el-icon>保存模板
        </el-button>
      </div>
    </div>

    <div class="template-summary">
      <span>当前类型：<strong>{{ currentType?.name || '—' }}</strong></span>
      <span class="divider" />
      <span>已启用 {{ includedCount }} 个字段</span>
      <span class="divider" />
      <span>必填 {{ requiredCount }} 个</span>
      <span class="hint">字段停用或删除后会自动从模板中移除</span>
    </div>

    <el-table v-loading="loading" :data="rows" class="config-table" row-key="fieldId">
      <el-table-column label="启用" width="80" align="center">
        <template #default="{ row }">
          <el-checkbox v-model="row.included" />
        </template>
      </el-table-column>
      <el-table-column label="字段名称" min-width="170">
        <template #default="{ row }">
          <span :class="{ 'row-disabled': !row.included }">{{ row.label }}</span>
        </template>
      </el-table-column>
      <el-table-column label="字段标识" width="150">
        <template #default="{ row }"><span class="mono field-key">{{ row.key }}</span></template>
      </el-table-column>
      <el-table-column label="类型" width="110">
        <template #default="{ row }"><span class="muted-note">{{ typeLabel(row.dataType) }}</span></template>
      </el-table-column>
      <el-table-column label="必填" width="90" align="center">
        <template #default="{ row }">
          <el-checkbox v-model="row.required" :disabled="!row.included" />
        </template>
      </el-table-column>
      <el-table-column label="列表显示" width="100" align="center">
        <template #default="{ row }">
          <el-checkbox v-model="row.showInList" :disabled="!row.included" />
        </template>
      </el-table-column>
      <el-table-column label="排序值" width="140" align="center">
        <template #default="{ row }">
          <el-input-number
            v-model="row.sortOrder"
            :min="0"
            :max="99999"
            :step="10"
            size="small"
            controls-position="right"
            :disabled="!row.included"
            style="width: 108px"
          />
        </template>
      </el-table-column>
      <template #empty>
        <div class="config-empty">
          暂无可用扩展字段，请先在“扩展字段”页签创建并启用字段。
        </div>
      </template>
    </el-table>

    <p class="panel-note">从模板中移除字段不会删除已录入的数据；重新启用后会再次显示。“列表显示”决定该字段是否出现在资产表格的“列设置”候选列中，用户可按需开启。</p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { dictApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';

const meta = useMetaStore();
const fields = ref([]);
const rows = ref([]);
const selectedTypeId = ref(null);
const loading = ref(false);
const saving = ref(false);

const typeOptions = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'date', label: '日期' },
  { value: 'select', label: '下拉选项' },
  { value: 'attachment', label: '附件标识' },
];
const typeLabel = (type) => typeOptions.find((t) => t.value === type)?.label || type;

const currentType = computed(() => meta.assetTypes.find((t) => t.id === selectedTypeId.value));
const includedCount = computed(() => rows.value.filter((r) => r.included).length);
const requiredCount = computed(() => rows.value.filter((r) => r.included && r.required).length);

async function loadTemplate() {
  if (!selectedTypeId.value) return;
  loading.value = true;
  try {
    const template = await dictApi.typeFields(selectedTypeId.value);
    const map = new Map(template.map((item) => [Number(item.id), item]));
    rows.value = fields.value
      .filter((field) => field.isActive)
      .map((field, index) => {
        const conf = map.get(Number(field.id));
        return {
          fieldId: field.id,
          label: field.label,
          key: field.key,
          dataType: field.dataType,
          included: Boolean(conf),
          required: conf?.required ?? false,
          showInList: conf?.showInList ?? true,
          sortOrder: conf?.sortOrder ?? (index + 1) * 10,
        };
      });
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!selectedTypeId.value) return;
  saving.value = true;
  try {
    const payload = rows.value
      .filter((row) => row.included)
      .map((row, index) => ({
        fieldId: row.fieldId,
        required: row.required,
        showInList: row.showInList,
        sortOrder: row.sortOrder ?? index * 10,
      }));
    await dictApi.saveTypeFields(selectedTypeId.value, payload);
    ElMessage.success('类型模板已保存');
    await Promise.all([loadTemplate(), meta.fetch(true)]);
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  await meta.fetch();
  fields.value = await dictApi.fields();
  selectedTypeId.value = meta.assetTypes[0]?.id ?? null;
  if (selectedTypeId.value) await loadTemplate();
});
</script>

<style scoped>
.panel { background: #fff; border: 1px solid var(--border); border-radius: 15px; padding: 20px 22px; }
.panel-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 15px; }
.panel-toolbar h3 { margin: 0; font-size: 15px; color: var(--ink); }
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 680px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; align-items: center; }
.template-summary {
  display: flex; align-items: center; flex-wrap: wrap; gap: 10px;
  padding: 9px 12px; margin-bottom: 13px;
  background: #f8fafc; border: 1px solid #eef2f7; border-radius: 8px;
  font-size: 11.5px; color: #475569;
}
.template-summary strong { color: var(--ink); }
.divider { width: 1px; height: 11px; background: #e2e8f0; }
.hint { margin-left: auto; color: var(--muted-light); font-size: 10.5px; }
.field-key { font-size: 11px; color: #475569; background: #f8fafc; border: 1px solid #eef2f7; border-radius: 4px; padding: 2px 6px; }
.muted-note { font-size: 11px; color: var(--muted-light); }
.row-disabled { color: #94a3b8; }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
@media (max-width: 820px) {
  .panel-toolbar { flex-direction: column; }
  .toolbar-actions { width: 100%; }
  .hint { margin-left: 0; }
}
</style>
