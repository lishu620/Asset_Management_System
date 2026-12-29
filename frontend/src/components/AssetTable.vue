<template>
  <div class="asset-table-wrap">
    <vxe-table
      ref="tableRef"
      :data="items"
      :loading="loading"
      :row-config="{ keyField: 'id', isHover: true }"
      :checkbox-config="{ highlight: true, range: false }"
      :sort-config="{ remote: true, trigger: 'cell' }"
      :scroll-x="{ enabled: true, gt: 40 }"
      border="inner"
      size="medium"
      @cell-click="handleCellClick"
      @checkbox-change="emitSelection"
      @checkbox-all="emitSelection"
      @sort-change="handleSort"
    >
      <vxe-column v-if="selectable" type="checkbox" width="46" fixed="left" />

      <vxe-column
        v-for="col in columns"
        :key="col.key"
        :field="col.key"
        :title="col.label"
        :width="col.width"
        :min-width="col.minWidth || col.width || 110"
        :fixed="col.fixed || undefined"
        :sortable="Boolean(col.sortable)"
      >
        <template #default="{ row }">
          <template v-if="col.key === 'photo'">
            <span class="thumb">
              <el-image v-if="row.coverAttachmentId" :src="photoUrl(row)" fit="cover" lazy>
                <template #error>
                  <span class="thumb-placeholder"><el-icon><Picture /></el-icon></span>
                </template>
              </el-image>
              <span v-else class="thumb-placeholder"><el-icon><Picture /></el-icon></span>
            </span>
          </template>

          <template v-else-if="col.key === 'internalCode'">
            <span class="code-text mono">{{ row.internalCode }}</span>
          </template>
          <template v-else-if="col.value">
            <span class="cell-text" :title="columnCellValue(row, col)">{{ columnCellValue(row, col) || '—' }}</span>
          </template>

          <template v-else-if="col.key === 'name'">
            <span class="asset-name" :title="row.name">{{ row.name }}</span>
          </template>

          <template v-else-if="col.key === 'type'">
            <span class="type-text">{{ row.type.name }}</span>
          </template>

          <template v-else-if="col.key === 'status'">
            <span class="status-pill" :style="statusStyle(row.status.color)">
              <span class="dot" />{{ row.status.name }}
            </span>
          </template>

          <template v-else-if="col.key === 'department'">
            <span class="cell-text" :title="row.department?.name || ''">{{ row.department?.name || '—' }}</span>
          </template>
          <template v-else-if="col.key === 'area'">
            <span class="cell-text" :title="row.area?.name || ''">{{ row.area?.name || '—' }}</span>
          </template>
          <template v-else-if="col.key === 'location'">
            <span class="cell-text" :title="locationLabel(row.location)">{{ locationLabel(row.location) || '—' }}</span>
          </template>
          <template v-else-if="col.key === 'model'">
            <span class="cell-text" :title="row.model || ''">{{ row.model || '—' }}</span>
          </template>
          <template v-else-if="col.key === 'financeCode'">
            <span v-if="row.financeCode" class="mono finance-code cell-text" :title="row.financeCode">{{ row.financeCode }}</span>
            <span v-else class="dash">—</span>
          </template>
          <template v-else-if="col.key === 'group'">
            <span v-if="row.group" class="group-chip">
              <el-icon v-if="row.group.isPrimary" class="primary-star"><StarFilled /></el-icon>
              {{ row.group.name }}
            </span>
            <span v-else class="dash">—</span>
          </template>
          <template v-else-if="col.fieldId">
            <span class="cell-text" :title="customValue(row, col.fieldId)">{{ customValue(row, col.fieldId) || '—' }}</span>
          </template>
          <template v-else>{{ row[col.key] || '—' }}</template>
        </template>
      </vxe-column>

      <vxe-column v-if="canEdit" field="__actions" title="操作" width="82" fixed="right" align="center">
        <template #default="{ row }">
          <el-button type="primary" link size="small" class="edit-btn" @click.stop="editRow(row)">
            <el-icon><EditPen /></el-icon>
            <span>编辑</span>
          </el-button>
        </template>
      </vxe-column>

      <template #empty>
        <div class="table-empty">
          <div class="empty-icon"><el-icon><Box /></el-icon></div>
          <h4>{{ emptyTitle }}</h4>
          <p>{{ emptyText }}</p>
        </div>
      </template>
    </vxe-table>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { columnCellValue, locationLabel, statusStyle } from '@/utils/index.js';
import { resolveApiUrl } from '@/utils/runtime.js';

const props = defineProps({
  items: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  columns: { type: Array, default: () => [] },
  selectable: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
  emptyTitle: { type: String, default: '暂无资产' },
  emptyText: { type: String, default: '调整筛选条件，或等待资产录入后再查看。' },
});
const emit = defineEmits(['open', 'edit', 'selection-change', 'sort-change']);

const tableRef = ref(null);

function photoUrl(row) {
  return resolveApiUrl(`/api/public/attachments/${row.coverAttachmentId}/content`);
}

function customValue(row, fieldId) {
  return row.customFields?.find((f) => Number(f.fieldId) === Number(fieldId))?.value || '';
}

function handleCellClick({ row, column }) {
  if (!row) return;
  if (column?.type === 'checkbox') return;
  if (column?.field === '__actions') return;
  emit('open', row);
}

function editRow(row) {
  emit('edit', row);
}

function emitSelection() {
  const records = tableRef.value?.getCheckboxRecords?.() || [];
  emit('selection-change', records);
}

function handleSort({ field, order }) {
  emit('sort-change', { field, order });
}

function clearSelection() {
  tableRef.value?.clearCheckboxRow?.();
  tableRef.value?.clearCurrentRow?.();
}

watch(() => props.items, () => clearSelection());

defineExpose({ clearSelection });
</script>

<style scoped>
.asset-table-wrap { width: 100%; }
.thumb {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  overflow: hidden;
  display: inline-flex;
  border: 1px solid #e8edf5;
  background: #f8fafc;
  vertical-align: middle;
}
.thumb :deep(.el-image) { width: 100%; height: 100%; }
.thumb-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9fb0c7;
  font-size: 16px;
  background: linear-gradient(135deg, #f8fafc, #eef2f8);
}
.asset-name { color: var(--ink); font-weight: 500; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.type-text { color: #475569; }
.cell-text { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.finance-code { color: #334155; font-size: 12.5px; }
.dash { color: #c0c9d8; }
.group-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #e5eaf2;
  border-radius: 6px;
  padding: 2px 7px;
}
.primary-star { color: #d97706; font-size: 11px; }
.edit-btn { font-size: 12.5px; }
.edit-btn .el-icon { margin-right: 2px; }
.table-empty { padding: 54px 20px; text-align: center; }
.empty-icon {
  width: 54px; height: 54px; margin: 0 auto 12px;
  border-radius: 16px; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #eef4fe, #f5f8ff);
  color: #93b4f7; font-size: 24px;
}
.table-empty h4 { margin: 0 0 6px; font-size: 14px; color: var(--text); font-weight: 600; }
.table-empty p { margin: 0; font-size: 12.5px; color: var(--muted); }
:deep(.vxe-body--column) { vertical-align: middle; }
@media (max-width: 700px) {
  .edit-btn { min-height: 40px; font-size: 13px; }
  :deep(.vxe-table--render-default .vxe-body--column) { height: 58px; }
}
</style>
