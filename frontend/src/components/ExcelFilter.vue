<template>
  <el-popover
    v-model:visible="open"
    placement="bottom-start"
    :width="276"
    trigger="click"
    popper-class="excel-filter-popper"
    :show-arrow="false"
    :offset="6"
  >
    <template #reference>
      <button type="button" class="filter-trigger" :class="{ selected: selectedCount > 0 }">
        <span class="trigger-label">{{ label }}</span>
        <span v-if="selectedCount" class="trigger-count">{{ selectedCount }}</span>
        <el-icon class="trigger-arrow"><ArrowDown /></el-icon>
        <span
          v-if="selectedCount"
          class="trigger-clear"
          title="清除筛选"
          @click.stop.prevent="clearAll"
        >
          <el-icon><Close /></el-icon>
        </span>
      </button>
    </template>

    <div class="excel-panel">
      <el-input v-model="search" size="small" clearable placeholder="搜索选项">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>

      <div class="panel-actions">
        <el-checkbox
          :model-value="allVisibleSelected"
          :indeterminate="someVisibleSelected"
          @change="toggleAll"
        >
          全选
        </el-checkbox>
        <span class="action-spacer" />
        <button type="button" class="text-action" @click="clearAll">清空</button>
      </div>

      <div class="option-list">
        <div
          v-for="option in filteredOptions"
          :key="String(option.value)"
          class="option-row"
          :class="{ checked: isChecked(option.value) }"
          @click="toggle(option.value)"
        >
          <el-checkbox
            :model-value="isChecked(option.value)"
            @click.stop
            @change="toggle(option.value)"
          />
          <span v-if="option.color" class="option-dot" :style="{ background: option.color }" />
          <span class="option-label">{{ option.label }}</span>
          <span v-if="option.count !== undefined" class="option-count">{{ option.count }}</span>
        </div>
        <div v-if="!filteredOptions.length" class="option-empty">没有匹配的选项</div>
      </div>

      <div class="panel-footer">
        <span>已选 {{ selectedCount }} 项</span>
        <el-button type="primary" link size="small" @click="open = false">完成</el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
  label: { type: String, required: true },
  options: { type: Array, default: () => [] },
  modelValue: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:modelValue']);

const open = ref(false);
const search = ref('');

const selectedCount = computed(() => props.modelValue.length);

const filteredOptions = computed(() => {
  const kw = search.value.trim().toLowerCase();
  if (!kw) return props.options;
  return props.options.filter((o) => String(o.label).toLowerCase().includes(kw));
});

const allVisibleSelected = computed(() =>
  filteredOptions.value.length > 0 &&
  filteredOptions.value.every((o) => props.modelValue.includes(o.value)),
);
const someVisibleSelected = computed(() =>
  filteredOptions.value.some((o) => props.modelValue.includes(o.value)) && !allVisibleSelected.value,
);

function isChecked(value) {
  return props.modelValue.includes(value);
}

function toggle(value) {
  const set = new Set(props.modelValue);
  if (set.has(value)) set.delete(value);
  else set.add(value);
  emit('update:modelValue', [...set]);
}

function toggleAll(checked) {
  const set = new Set(props.modelValue);
  if (checked) filteredOptions.value.forEach((o) => set.add(o.value));
  else filteredOptions.value.forEach((o) => set.delete(o.value));
  emit('update:modelValue', [...set]);
}

function clearAll() {
  emit('update:modelValue', []);
}
</script>

<style scoped>
.filter-trigger {
  height: 34px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  background: #fff;
  color: #475569;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.18s, box-shadow 0.18s, color 0.18s;
}
.filter-trigger:hover { border-color: #94a3b8; }
.filter-trigger.selected {
  border-color: var(--brand-500);
  color: var(--brand-700);
  background: #f6f9ff;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.07);
}
.trigger-label { white-space: nowrap; }
.trigger-count {
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--brand-600);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
}
.trigger-arrow { font-size: 11px; color: #94a3b8; }
.trigger-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  color: #94a3b8;
  margin-left: -1px;
}
.trigger-clear:hover { background: #e2e8f0; color: #475569; }
.excel-panel { padding: 2px; }
.panel-actions {
  display: flex;
  align-items: center;
  padding: 8px 2px 4px;
  border-bottom: 1px solid var(--border);
}
.action-spacer { flex: 1; }
.text-action {
  border: 0;
  background: none;
  color: var(--brand-600);
  font-size: 12px;
  cursor: pointer;
  padding: 2px 4px;
}
.text-action:hover { text-decoration: underline; }
.option-list {
  max-height: 238px;
  overflow-y: auto;
  padding: 4px 0;
  margin: 0 -2px;
}
.option-row {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 6px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  color: #334155;
}
.option-row:hover { background: #f5f8fd; }
.option-row.checked { color: var(--brand-700); background: #f6f9ff; }
.option-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.option-label { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.option-count { color: var(--muted-light); font-size: 11px; }
.option-empty { text-align: center; color: var(--muted-light); font-size: 12px; padding: 22px 0; }
.panel-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 4px 0;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 11.5px;
}
</style>
