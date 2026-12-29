<template>
  <div class="floorplan-page">
    <div class="dp-toolbar">
      <el-select
        v-model="planId"
        placeholder="选择平面图"
        class="plan-select"
        :loading="loadingPlans"
        @change="loadPlan"
      >
        <el-option
          v-for="plan in plans"
          :key="plan.id"
          :label="`${plan.title}${plan.areaName ? ` · ${plan.areaName}` : ''}${plan.isPublished ? '' : '（未发布）'}`"
          :value="plan.id"
        />
      </el-select>
      <span v-if="plan" class="plan-meta">
        <el-tag v-if="!plan.isPublished" size="small" type="warning">未发布</el-tag>
        <span>{{ plan.markers.filter((m) => m.locationId).length }} 个位置标注</span>
      </span>
      <span class="grow" />
      <template v-if="canManage">
        <el-input
          v-model="newLabel"
          class="label-input"
          placeholder="新标注名称（如 8014-1 或 库房）"
          clearable
          @keyup.enter="startPlacement"
        />
        <el-button :type="placing ? 'warning' : 'primary'" @click="startPlacement">
          <el-icon><Location /></el-icon>
          {{ placing ? '取消放置' : '在图上添加位置' }}
        </el-button>
      </template>
    </div>

    <div v-loading="loading" class="dp-body">
      <FloorPlanCanvas
        v-if="plan"
        :markers="markers"
        :image-url="imageUrl"
        :title="plan.title"
        :active-id="selectedMarkerId"
        :interactive="canManage"
        :placing="placing"
        :show-unlinked="true"
        @place="onPlace"
        @select="onSelectMarker"
        @move="onMoveMarker"
      />
      <div v-else-if="!loading" class="dp-empty">
        <el-icon><MapLocation /></el-icon>
        <p>暂无平面图。请在“基础配置 → 平面图”中上传。</p>
        <router-link v-if="canManage" to="/admin/dictionaries?tab=floorplans">
          <el-button>去上传平面图</el-button>
        </router-link>
      </div>
    </div>

    <div v-if="plan" class="dp-marker-list">
      <div class="list-head">
        <span class="list-title">位置标注</span>
        <span class="list-count">{{ markers.length }} 个</span>
      </div>
      <el-table :data="markers" size="small" class="marker-table" :max-height="260" @row-click="onSelectMarker">
        <el-table-column prop="label" label="标注名称" min-width="150" />
        <el-table-column label="关联位置" min-width="150">
          <template #default="{ row }">
            <span v-if="row.locationId">{{ row.locationName }}<small v-if="row.doorNo"> · {{ row.doorNo }}</small></span>
            <span v-else class="muted">未关联位置</span>
          </template>
        </el-table-column>
        <el-table-column label="资产" width="80" align="center">
          <template #default="{ row }">{{ row.locationId ? (row.assetCount ?? 0) : '—' }}</template>
        </el-table-column>
        <template v-if="canManage" #default>
          <el-table-column width="70" align="right">
            <template #default="{ row }">
              <el-button link type="danger" size="small" @click.stop="removeMarker(row)">删除</el-button>
            </template>
          </el-table-column>
        </template>
      </el-table>
      <p class="list-note">
        图标上的数字表示该位置关联的资产数量；登记资产时选择“区域 + 位置”即可自动统计。
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import FloorPlanCanvas from '@/components/FloorPlanCanvas.vue';
import { floorPlanApi } from '@/api/index.js';
import { useAuthStore } from '@/stores/auth.js';
import { resolveApiUrl } from '@/utils/runtime.js';

const props = defineProps({
  // 管理员以 v-model:plan 同步到地址栏；访客视图使用路由参数 /floorplans/:id
  plan: { type: [Number, String], default: null },
});
const emit = defineEmits(['update:plan']);
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const canManage = computed(() => auth.isOperator && route.name === 'admin-floorplans');

const plans = ref([]);
const planId = ref(null);
const plan = ref(null);
const loading = ref(false);
const loadingPlans = ref(false);
const selectedMarkerId = ref(null);
const placing = ref(null);
const newLabel = ref('');

const markers = computed(() => {
  const list = [...(plan.value?.markers || [])];
  if (placing.value?.preview) list.push(placing.value.preview);
  return list;
});
const imageUrl = computed(() => {
  if (!plan.value) return '';
  const raw = canManage.value ? floorPlanApi.imageUrl(plan.value.id, { admin: true }) : plan.value.imageUrl;
  return resolveApiUrl(raw);
});

const planParam = computed(() => props.plan ?? route.params.id ?? null);

async function loadPlans() {
  loadingPlans.value = true;
  try {
    plans.value = canManage.value ? await floorPlanApi.list() : await floorPlanApi.published();
  } catch {
    plans.value = [];
  } finally {
    loadingPlans.value = false;
  }
}

async function loadPlan() {
  if (!planId.value) { plan.value = null; return; }
  loading.value = true;
  try {
    plan.value = canManage.value ? await floorPlanApi.detail(planId.value) : await floorPlanApi.publishedDetail(planId.value);
    const marker = route.query.marker ? Number(route.query.marker) : null;
    selectedMarkerId.value = marker || selectedMarkerId.value;
  } catch (err) {
    plan.value = null;
    ElMessage.error(err?.message || '平面图加载失败');
  } finally {
    loading.value = false;
  }
  const query = route.query.marker ? { ...route.query, marker: undefined } : null;
  if (query) router.replace({ query });
}

onMounted(async () => {
  await loadPlans();
  const wanted = planParam.value ? Number(planParam.value) : plans.value[0]?.id;
  if (wanted && plans.value.some((p) => Number(p.id) === wanted)) planId.value = wanted;
  else planId.value = plans.value[0]?.id ?? null;
  await loadPlan();
});

watch(planId, (value) => {
  if (canManage.value && Number(value || 0) !== Number(props.plan || 0)) emit('update:plan', value || null);
});

watch(planParam, async (value) => {
  if (value && Number(value) !== Number(planId.value) && plans.value.some((p) => Number(p.id) === Number(value))) {
    planId.value = Number(value);
    await loadPlan();
  }
});

function startPlacement() {
  if (placing.value) { placing.value = null; return; }
  const label = newLabel.value.trim();
  if (!label) { ElMessage.warning('请先填写标注名称'); return; }
  placing.value = { label, preview: { id: 'draft', label, x: 0, y: 0, draft: true, locationId: null } };
}

function onSelectMarker(marker) {
  selectedMarkerId.value = marker ? marker.id : null;
}

async function onPlace({ x, y }) {
  if (!placing.value) return;
  placing.value.preview.x = x;
  placing.value.preview.y = y;
  try {
    // 标注名称与“位置”同名时自动绑定该位置（位置需属于当前平面图所在区域）
    const locationId = await findLocationId(placing.value.label);
    const marker = await floorPlanApi.addMarker(plan.value.id, { label: placing.value.label, x, y, locationId });
    selectedMarkerId.value = marker.id;
    newLabel.value = '';
    placing.value = null;
    await loadPlan();
    ElMessage.success(locationId ? `已添加标注并关联位置「${marker.locationName}」` : '已添加标注（可稍后在资产录入或位置管理中关联）');
  } catch (err) {
    ElMessage.error(err?.message || '添加标注失败');
  }
}

async function findLocationId(label) {
  const { dictApi } = await import('@/api/index.js');
  try {
    const locations = await dictApi.tree('locations');
    const hit = locations.find((l) => Number(l.areaId) === Number(plan.value.areaId)
      && String(l.name).trim().toLowerCase() === label.toLowerCase());
    return hit ? hit.id : null;
  } catch {
    return null;
  }
}

async function onMoveMarker({ id, x, y }) {
  try {
    await floorPlanApi.updateMarker(plan.value.id, id, { x, y });
    await loadPlan();
  } catch (err) {
    ElMessage.error(err?.message || '移动标注失败');
  }
}

async function removeMarker(marker) {
  try {
    await ElMessageBox.confirm(`确定删除标注「${marker.label}」吗？只删除平面图上的标记，不影响位置和资产。`, '删除标注', { type: 'warning' });
  } catch { return; }
  try {
    await floorPlanApi.removeMarker(plan.value.id, marker.id);
    await loadPlan();
  } catch (err) {
    ElMessage.error(err?.message || '删除失败');
  }
}

</script>

<style scoped>
.floorplan-page { display: flex; flex-direction: column; gap: 14px; }
.dp-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.plan-select { width: 300px; }
.plan-meta { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
.grow { flex: 1; }
.label-input { width: 230px; }
.dp-body { background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 14px; min-height: 220px; }
.dp-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 50px 0; color: var(--muted); font-size: 13px; }
.dp-marker-list { background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; }
.list-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.list-title { font-size: 13px; color: var(--ink); font-weight: 600; }
.list-count { font-size: 11.5px; color: var(--muted); }
.marker-table { cursor: pointer; }
.muted { color: var(--muted-light); }
.list-note { margin: 10px 2px 0; font-size: 11px; color: var(--muted-light); }
@media (max-width: 720px) {
  .plan-select, .label-input { width: 100%; }
}
</style>
