<template>
  <div class="floorplan-public">
    <div class="page-shell">
      <div class="pub-head">
        <div>
          <span class="eyebrow">FLOOR PLAN</span>
          <h1>{{ plan ? plan.title : '平面图' }}</h1>
          <p v-if="plan">
            {{ plan.areaName || '' }} · 点击图上的资产直接查看设备，点击房间查看该位置的全部资产
          </p>
        </div>
        <el-select v-if="plans.length > 1" v-model="planId" class="plan-select" @change="loadPlan">
          <el-option
            v-for="p in plans"
            :key="p.id"
            :label="`${p.title}${p.areaName ? ` · ${p.areaName}` : ''}`"
            :value="p.id"
          />
        </el-select>
      </div>

      <div v-loading="loading" class="pub-body">
        <FloorPlanCanvas
          v-if="plan"
          :markers="plan.markers"
          :image-url="imageUrl"
          :title="plan.title"
          :active-id="selected?.id"
          :show-unlinked="false"
          @select="onSelect"
        />
        <div v-else-if="!loading" class="pub-empty">
          <el-icon><MapLocation /></el-icon>
          <p>暂无可查看的平面图。</p>
        </div>
      </div>

      <section v-if="selected?.kind === 'asset'" class="room-card">
        <div class="room-head">
          <div>
            <el-tag size="small" type="primary" effect="plain">资产标注</el-tag>
            <h2>{{ selected.asset?.internalCode }} · {{ selected.asset?.name || selected.label }}</h2>
            <small>
              {{ selected.asset?.typeName || '—' }}
              <template v-if="selected.asset?.statusName"> · {{ selected.asset.statusName }}</template>
              <template v-if="selected.asset?.model"> · {{ selected.asset.model }}</template>
              <template v-if="selected.locationName"> · {{ selected.locationName }}</template>
            </small>
          </div>
          <el-button v-if="selected.assetId" size="small" @click="openAssetById(selected.assetId)">查看资产详情</el-button>
        </div>
      </section>

      <section v-else-if="selected" class="room-card">
        <div class="room-head">
          <div>
            <h2>{{ selected.label }}</h2>
            <small>
              {{ selected.locationName || '未关联位置' }}
              <template v-if="selected.doorNo"> · 门牌 {{ selected.doorNo }}</template>
              · {{ assets.length }} 台资产
            </small>
          </div>
          <router-link v-if="selected.locationId" :to="{ path: '/', query: { locationId: selected.locationId } }">
            <el-button size="small">在资产台账中查看</el-button>
          </router-link>
        </div>
        <el-table v-if="assets.length" :data="assets" size="small" :class="{ 'single-asset': selected?.kind === 'asset' }" @row-click="openAsset">
          <el-table-column prop="internalCode" label="编号" width="150">
            <template #default="{ row }"><span class="mono">{{ row.internalCode }}</span></template>
          </el-table-column>
          <el-table-column prop="name" label="资产名称" min-width="180" />
          <el-table-column label="类型" width="100">
            <template #default="{ row }">{{ row.type?.name || '—' }}</template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">{{ row.status?.name || '—' }}</template>
          </el-table-column>
          <el-table-column prop="model" label="型号" min-width="140" />
        </el-table>
        <p v-else-if="selected?.kind === 'asset'" class="room-empty">该资产已删除或不可见。</p>
        <p v-else class="room-empty">该位置暂无在册资产。</p>
      </section>

      <AssetDetailDrawer v-model="detailVisible" :asset-id="detailAssetId" />
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import FloorPlanCanvas from '@/components/FloorPlanCanvas.vue';
import AssetDetailDrawer from '@/components/AssetDetailDrawer.vue';
import { assetApi, floorPlanApi } from '@/api/index.js';
import { resolveApiUrl } from '@/utils/runtime.js';

const route = useRoute();
const router = useRouter();
const plans = ref([]);
const planId = ref(null);
const plan = ref(null);
const loading = ref(false);
const selected = ref(null);
const assets = ref([]);
const detailVisible = ref(false);
const detailAssetId = ref(null);

const imageUrl = computed(() => (plan.value ? resolveApiUrl(plan.value.imageUrl) : ''));

async function loadPlan() {
  if (!planId.value) { plan.value = null; return; }
  loading.value = true;
  try {
    plan.value = await floorPlanApi.publishedDetail(planId.value);
    const markerId = route.query.marker ? Number(route.query.marker) : null;
    const hit = markerId ? plan.value.markers.find((m) => Number(m.id) === markerId) : null;
    if (hit) await onSelect(hit);
    else { selected.value = null; assets.value = []; }
  } catch {
    plan.value = null;
  } finally {
    loading.value = false;
  }
  if (route.query.marker) router.replace({ query: { ...route.query, marker: undefined } });
}

async function onSelect(marker) {
  if (!marker) { selected.value = null; assets.value = []; return; }
  selected.value = marker;
  assets.value = [];
  // 资产标注：直接把点选中的那台资产放进房间卡列表
  if (marker.kind === 'asset') {
    if (marker.assetId) {
      try {
        const detail = await assetApi.detail(marker.assetId);
        assets.value = [detail];
      } catch {
        assets.value = [];
      }
    }
    return;
  }
  if (marker.locationId) {
    try {
      const res = await assetApi.list({ locationId: marker.locationId, pageSize: 50 });
      assets.value = res.items || [];
    } catch {
      assets.value = [];
    }
  }
}

function openAsset(row) {
  detailAssetId.value = row.id;
  detailVisible.value = true;
}

function openAssetById(id) {
  detailAssetId.value = id;
  detailVisible.value = true;
}

onMounted(async () => {
  const res = await floorPlanApi.published().catch(() => []);
  plans.value = res;
  const wanted = Number(route.params.id);
  planId.value = res.some((p) => Number(p.id) === wanted) ? wanted : (res[0]?.id ?? null);
  if (planId.value && wanted && Number(planId.value) !== wanted) {
    // 直接访问未发布/不存在的平面图时回到第一个可看平面图
    router.replace(`/floorplans/${planId.value}`);
  }
  await loadPlan();
});

watch(() => route.params.id, async (id) => {
  if (id && Number(id) !== Number(planId.value)) { planId.value = Number(id); await loadPlan(); }
});
</script>

<style scoped>
.floorplan-public { padding: 24px 0 40px; }
.page-shell { max-width: 1240px; margin: 0 auto; padding: 0 20px; }
.pub-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.pub-head h1 { margin: 6px 0 4px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.pub-head p { margin: 0; font-size: 12.5px; color: var(--muted); }
.plan-select { width: 280px; }
.pub-body { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 14px; min-height: 200px; }
.pub-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 60px 0; color: var(--muted); font-size: 13px; }
.room-card { margin-top: 14px; background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 16px 18px; }
.room-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.room-head h2 { margin: 0 0 4px; font-size: 16px; color: var(--ink); }
.room-head small { font-size: 11.5px; color: var(--muted); }
.room-empty { margin: 8px 0; font-size: 12px; color: var(--muted-light); }
/* 资产标注点进来的只有一台设备，表格不显示可点击的整行高亮 */
.single-asset :deep(.el-table__row) { cursor: pointer; }
@media (max-width: 720px) {
  .pub-head { flex-direction: column; align-items: stretch; }
  .plan-select { width: 100%; }
}
</style>
