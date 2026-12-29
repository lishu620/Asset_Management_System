<template>
  <div class="asset-filters">
    <el-input
      v-model="local.keyword"
      class="keyword-input"
      clearable
      placeholder="搜索编号、名称、财务编号、型号"
    >
      <template #prefix><el-icon><Search /></el-icon></template>
    </el-input>

    <ExcelFilter
      v-model="local.statusIds"
      label="资产状态"
      :options="statusOptions"
    />

    <button
      v-if="inUseStatus"
      type="button"
      class="quick-chip"
      :class="{ active: onlyInUse }"
      @click="toggleOnlyInUse"
    >
      <el-icon><CircleCheck /></el-icon>
      仅看使用中
    </button>

    <ExcelFilter
      v-model="local.typeIds"
      label="资产类型"
      :options="typeOptions"
    />

    <ExcelFilter
      v-if="codeTypeOptions.length"
      v-model="local.codeTypeIds"
      label="编号类型"
      :options="codeTypeOptions"
    />

    <el-tree-select
      v-model="local.departmentId"
      class="tree-select"
      :data="meta.departmentTree"
      :props="{ label: 'name', children: 'children' }"
      node-key="id"
      check-strictly
      clearable
      filterable
      :render-after-expand="false"
      placeholder="全部部门"
    />
    <el-tree-select
      v-model="local.areaId"
      class="tree-select"
      :data="meta.areaTree"
      :props="{ label: 'name', children: 'children' }"
      node-key="id"
      check-strictly
      clearable
      filterable
      :render-after-expand="false"
      placeholder="全部区域"
    />
    <el-select
      v-model="local.locationId"
      class="tree-select"
      :disabled="!local.areaId"
      clearable
      filterable
      :placeholder="local.areaId ? '全部位置' : '先选区域'"
    >
      <el-option
        v-for="location in locationOptions"
        :key="location.id"
        :label="locationLabel(location)"
        :value="location.id"
      />
    </el-select>

    <button v-if="hasActiveFilters" type="button" class="reset-btn" @click="reset">
      <el-icon><RefreshLeft /></el-icon>
      重置
    </button>
  </div>
</template>

<script setup>
import { computed, reactive, watch } from 'vue';
import ExcelFilter from './ExcelFilter.vue';
import { useMetaStore } from '@/stores/meta.js';
import { locationLabel } from '@/utils/index.js';

const props = defineProps({
  modelValue: { type: Object, required: true },
});
const emit = defineEmits(['update:modelValue', 'change']);
const meta = useMetaStore();

const defaults = {
  keyword: '',
  statusIds: [],
  typeIds: [],
  codeTypeIds: [],
  departmentId: null,
  areaId: null,
  locationId: null,
};
const local = reactive({ ...defaults });
let lastSerialized = JSON.stringify(local);
let timer = null;

function plain() {
  return JSON.parse(JSON.stringify(local));
}

watch(
  () => props.modelValue,
  (value) => {
    Object.assign(local, defaults, value || {});
    lastSerialized = JSON.stringify(plain());
  },
  { deep: true, immediate: true },
);

watch(
  local,
  () => {
    const serialized = JSON.stringify(plain());
    if (serialized === lastSerialized) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      lastSerialized = serialized;
      const value = plain();
      emit('update:modelValue', value);
      emit('change', value);
    }, 280);
  },
  { deep: true },
);

const statusOptions = computed(() =>
  meta.statuses.map((s) => ({
    label: s.isActive ? s.name : `${s.name}（已停用）`,
    value: s.id,
    color: s.color,
  })),
);

const typeOptions = computed(() =>
  meta.assetTypes.map((t) => ({
    label: t.isActive ? t.name : `${t.name}（已停用）`,
    value: t.id,
  })),
);

const codeTypeOptions = computed(() =>
  meta.codeTypes.map((t) => ({
    label: t.isActive ? t.name : `${t.name}（已停用）`,
    value: t.id,
  })),
);

const locationOptions = computed(() =>
  local.areaId
    ? meta.locations.filter((location) => Number(location.areaId) === Number(local.areaId))
    : [],
);

watch(
  () => local.areaId,
  (areaId) => {
    if (!local.locationId) return;
    const selected = meta.locations.find((location) => Number(location.id) === Number(local.locationId));
    if (!selected || Number(selected.areaId) !== Number(areaId)) local.locationId = null;
  },
);

const inUseStatus = computed(() => meta.statuses.find((s) => s.name === '使用中' && s.isActive));
const onlyInUse = computed(
  () => local.statusIds.length === 1 && Number(local.statusIds[0]) === Number(inUseStatus.value?.id),
);

const hasActiveFilters = computed(() =>
  Boolean(local.keyword) ||
  local.statusIds.length > 0 ||
  local.typeIds.length > 0 ||
  local.codeTypeIds.length > 0 ||
  local.departmentId != null ||
  local.areaId != null ||
  local.locationId != null,
);

function toggleOnlyInUse() {
  if (!inUseStatus.value) return;
  local.statusIds = onlyInUse.value ? [] : [inUseStatus.value.id];
}

function reset() {
  Object.assign(local, defaults);
}
</script>

<style scoped>
.asset-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.keyword-input { width: 286px; }
.tree-select { width: 142px; }
.quick-chip {
  height: 34px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 11px;
  border: 1px dashed #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #64748b;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.18s;
}
.quick-chip:hover { border-color: #86b3f8; color: var(--brand-600); }
.quick-chip.active {
  border-style: solid;
  border-color: #86efac;
  background: #f0fdf4;
  color: #15803d;
}
.reset-btn {
  height: 34px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 12.5px;
  cursor: pointer;
  padding: 0 6px;
  margin-left: auto;
}
.reset-btn:hover { color: var(--brand-600); }

@media (max-width: 1200px) {
  .keyword-input { width: 240px; }
}
@media (max-width: 900px) {
  .keyword-input { width: 100%; }
  .tree-select { width: calc(33% - 8px); min-width: 118px; }
  .reset-btn { margin-left: 0; }
}
</style>
