<template>
  <el-popover placement="bottom-end" :width="272" trigger="click" :show-arrow="false" :offset="6">
    <template #reference>
      <el-button class="column-btn">
        <el-icon><Operation /></el-icon>
        <span>列设置</span>
      </el-button>
    </template>
    <div class="column-panel">
      <div class="panel-head">
        <span>显示列</span>
        <button type="button" class="reset-link" @click="reset">恢复默认</button>
      </div>
      <div class="column-list">
        <div v-for="column in columns" :key="column.key" class="column-row" @click="toggle(column)">
          <el-checkbox
            :model-value="modelValue.includes(column.key)"
            :disabled="column.locked"
            @click.stop
            @change="toggle(column)"
          />
          <span class="column-label">{{ column.label }}</span>
          <span v-if="column.locked" class="locked-tip">固定</span>
        </div>
      </div>
      <div class="panel-foot">已显示 {{ modelValue.length }} / {{ columns.length }} 列</div>
    </div>
  </el-popover>
</template>

<script setup>
const props = defineProps({
  columns: { type: Array, default: () => [] },
  modelValue: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:modelValue']);

function toggle(column) {
  if (column.locked) return;
  const set = new Set(props.modelValue);
  if (set.has(column.key)) set.delete(column.key);
  else set.add(column.key);
  emit('update:modelValue', props.columns.map((c) => c.key).filter((key) => set.has(key)));
}

function reset() {
  emit(
    'update:modelValue',
    props.columns.filter((c) => c.defaultVisible !== false || c.locked).map((c) => c.key),
  );
}
</script>

<style scoped>
.column-btn { color: #475569; border-color: var(--border-strong); background: #fff; }
.column-panel { padding: 2px; }
.panel-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 2px 2px 10px; border-bottom: 1px solid var(--border);
  font-size: 13px; font-weight: 600; color: var(--ink);
}
.reset-link {
  border: 0; background: none; color: var(--brand-600);
  font-size: 12px; font-weight: 400; cursor: pointer;
}
.reset-link:hover { text-decoration: underline; }
.column-list { padding: 6px 0; max-height: 320px; overflow-y: auto; }
.column-row {
  display: flex; align-items: center; gap: 8px; height: 32px;
  padding: 0 4px; border-radius: 6px; cursor: pointer; font-size: 13px;
}
.column-row:hover { background: #f5f8fd; }
.column-label { flex: 1; color: #334155; }
.locked-tip { font-size: 10px; color: var(--muted-light); background: #f1f5f9; padding: 1px 5px; border-radius: 4px; }
.panel-foot { border-top: 1px solid var(--border); padding: 9px 2px 2px; font-size: 11.5px; color: var(--muted); }
</style>
