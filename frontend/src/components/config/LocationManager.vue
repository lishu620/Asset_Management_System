<template>
  <div class="panel">
    <div class="panel-toolbar">
      <div>
        <h3>位置管理</h3>
        <p>位置必须归属一个区域。资产录入时先选区域，再选择该区域下的位置；同一区域中位置名称唯一，门牌号选填。</p>
      </div>
      <div class="toolbar-actions">
        <el-button :loading="loading" @click="load"><el-icon><Refresh /></el-icon>刷新</el-button>
        <el-button type="primary" :disabled="!areas.length" @click="openCreate">
          <el-icon><Plus /></el-icon>新增位置
        </el-button>
      </div>
    </div>

    <div class="location-filter">
      <el-tree-select
        v-model="filterAreaId"
        :data="areaTree"
        :props="{ label: 'name', children: 'children' }"
        node-key="id"
        check-strictly
        clearable
        filterable
        :render-after-expand="false"
        placeholder="全部区域"
        style="width: 240px"
      />
      <span class="filter-note">
        共 {{ filteredLocations.length }} 个位置
        <span v-if="unassignedCount" class="legacy-note">· {{ unassignedCount }} 个历史位置尚未归属区域，请编辑补齐</span>
      </span>
    </div>

    <el-table v-loading="loading" :data="filteredLocations" class="config-table" row-key="id">
      <el-table-column label="位置名称" min-width="200">
        <template #default="{ row }">
          <span class="location-name"><el-icon><Location /></el-icon>{{ row.name }}</span>
        </template>
      </el-table-column>
      <el-table-column label="所属区域" min-width="180">
        <template #default="{ row }">
          <span v-if="row.areaId" class="area-name">{{ areaMap.get(Number(row.areaId))?.name || '—' }}</span>
          <span v-else class="unassigned">未分配区域</span>
        </template>
      </el-table-column>
      <el-table-column label="门牌号" min-width="130">
        <template #default="{ row }">
          <span v-if="row.doorNo" class="door-no">{{ row.doorNo }}</span>
          <span v-else class="dash">—</span>
        </template>
      </el-table-column>
      <el-table-column prop="sortOrder" label="排序值" width="100" align="center" />
      <el-table-column label="平面图" width="90" align="center">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="openPlanDialog(row)">
            {{ planLinkCount(row.id) ? `已标注 ${planLinkCount(row.id)}` : '定位' }}
          </el-button>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150" align="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <div class="config-empty">
          {{ areas.length ? '该区域下暂无位置，点击右上角新增。' : '请先在“区域”中创建区域，再维护位置。' }}
        </div>
      </template>
    </el-table>

    <p class="panel-note">被资产或资产组使用的位置不能删除；已有归属数据的位置不能直接修改所属区域，需先调整资产/资产组归属。区域下存在位置时也不能删除该区域。</p>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑位置' : '新增位置'" width="480px">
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
        <el-form-item label="位置名称" prop="name">
          <el-input v-model="form.name" maxlength="64" placeholder="例如：2002室、3F 机房" />
        </el-form-item>
        <el-form-item label="门牌号（选填）">
          <el-input v-model="form.doorNo" maxlength="64" placeholder="例如：A-03、3号门；没有可留空" />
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

    <el-dialog v-model="planDialogVisible" :title="`平面图定位 · ${planTarget?.name || ''}`" width="820px" destroy-on-close>
      <div v-if="planTarget" class="plan-dialog">
        <div v-if="planTarget.areaId == null" class="plan-warning">
          该位置尚未归属区域，请先编辑位置选择所属区域。
        </div>
        <template v-else>
          <div class="plan-toolbar">
            <el-select v-model="planChoice" placeholder="选择该区域的平面图" style="width: 280px" @change="loadPlanForDialog">
              <el-option v-for="p in areaPlans" :key="p.id" :label="`${p.title}${p.isPublished ? '' : '（未发布）'}`" :value="p.id" />
            </el-select>
            <el-button :type="planPlacing ? 'warning' : 'primary'" :disabled="!planChoice" @click="togglePlanPlacing">
              <el-icon><Location /></el-icon>{{ planPlacing ? '取消放置' : '在平面图上点击定位' }}
            </el-button>
            <span class="plan-tip">已有标注点可拖动调整；也可直接点图上任意位置。</span>
          </div>
          <FloorPlanCanvas
            v-if="planChoice"
            :markers="dialogMarkers"
            :image-url="dialogImageUrl"
            :active-id="dialogMarkerId"
            interactive
            :placing="planPlacing ? { label: planTarget.name } : null"
            :show-unlinked="true"
            @place="onPlanPlace"
            @move="onPlanMove"
            @select="onPlanSelect"
          />
          <p v-else class="plan-tip">该区域还没有平面图，请到“基础配置 → 平面图”上传。</p>
        </template>
      </div>
      <template #footer>
        <el-button @click="planDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { dictApi, floorPlanApi } from '@/api/index.js';
import FloorPlanCanvas from '@/components/FloorPlanCanvas.vue';
import { useMetaStore } from '@/stores/meta.js';
import { buildTree } from '@/utils/index.js';
import { resolveApiUrl } from '@/utils/runtime.js';

const meta = useMetaStore();
const areas = ref([]);
const locations = ref([]);
const filterAreaId = ref(null);
const loading = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref(null);
const formRef = ref(null);
const form = reactive({ name: '', areaId: null, doorNo: '', sortOrder: 0 });
const rules = {
  areaId: [{ required: true, message: '请选择所属区域', trigger: 'change' }],
  name: [{ required: true, message: '请输入位置名称', trigger: 'blur' }],
};

const planDialogVisible = ref(false);
const planTarget = ref(null);
const areaPlans = ref([]);
const planChoice = ref(null);
const planDetail = ref(null);
const planPlacing = ref(false);
const dialogMarkerId = ref(null);
const linksByLocation = ref(new Map());

const areaTree = computed(() => buildTree(areas.value));
const dialogMarkers = computed(() => planDetail.value?.markers || []);
const dialogImageUrl = computed(() => (planDetail.value ? resolveApiUrl(floorPlanApi.imageUrl(planDetail.value.id, { admin: true })) : ''));

function planLinkCount(locationId) {
  return linksByLocation.value.get(Number(locationId))?.length || 0;
}

async function loadPlanLinks() {
  // 列表里只展示每个位置已在多少张图上标注
  try {
    const plans = await floorPlanApi.list();
    const entries = new Map();
    await Promise.all(plans.map(async (plan) => {
      const detail = await floorPlanApi.detail(plan.id).catch(() => null);
      for (const marker of detail?.markers || []) {
        if (!marker.locationId) continue;
        const list = entries.get(Number(marker.locationId)) || [];
        list.push({ floorPlanId: plan.id, markerId: marker.id });
        entries.set(Number(marker.locationId), list);
      }
    }));
    linksByLocation.value = entries;
  } catch {
    // 平面图为可选功能，读取失败不影响位置管理
  }
}

async function openPlanDialog(row) {
  planTarget.value = row;
  planDialogVisible.value = true;
  planPlacing.value = false;
  dialogMarkerId.value = null;
  planDetail.value = null;
  planChoice.value = null;
  if (row.areaId == null) return;
  const all = await floorPlanApi.list().catch(() => []);
  areaPlans.value = all.filter((p) => Number(p.areaId) === Number(row.areaId));
  planChoice.value = areaPlans.value[0]?.id ?? null;
  await loadPlanForDialog();
}

async function loadPlanForDialog() {
  if (!planChoice.value) { planDetail.value = null; return; }
  planDetail.value = await floorPlanApi.detail(planChoice.value).catch(() => null);
  const mine = (planDetail.value?.markers || []).find((m) => Number(m.locationId) === Number(planTarget.value?.id));
  dialogMarkerId.value = mine?.id ?? null;
}

function togglePlanPlacing() {
  planPlacing.value = !planPlacing.value;
}

async function onPlanPlace({ x, y }) {
  try {
    const marker = await floorPlanApi.addMarker(planChoice.value, {
      label: planTarget.value.name, locationId: planTarget.value.id, x, y,
    });
    dialogMarkerId.value = marker.id;
    planPlacing.value = false;
    ElMessage.success('已在该位置添加平面图标注');
  } catch (err) {
    ElMessage.error(err?.message || '标注失败');
  }
  await loadPlanForDialog();
  await loadPlanLinks();
}

async function onPlanMove({ id, x, y }) {
  try {
    await floorPlanApi.updateMarker(planChoice.value, id, { x, y });
    await loadPlanForDialog();
  } catch (err) {
    ElMessage.error(err?.message || '移动失败');
  }
}

function onPlanSelect(marker) {
  dialogMarkerId.value = marker?.id ?? null;
}
const areaMap = computed(() => new Map(areas.value.map((a) => [Number(a.id), a])));
const unassignedCount = computed(() => locations.value.filter((l) => l.areaId == null).length);
const filteredLocations = computed(() => {
  if (!filterAreaId.value) return locations.value;
  return locations.value.filter((l) => Number(l.areaId) === Number(filterAreaId.value));
});

async function load() {
  loading.value = true;
  try {
    const [areaRows, locationRows] = await Promise.all([
      dictApi.tree('areas'),
      dictApi.tree('locations'),
    ]);
    areas.value = areaRows;
    locations.value = locationRows;
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  form.name = '';
  form.areaId = filterAreaId.value || null;
  form.doorNo = '';
  form.sortOrder = 0;
  dialogVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(row) {
  editing.value = row;
  form.name = row.name;
  form.areaId = row.areaId ?? null;
  form.doorNo = row.doorNo || '';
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
    const payload = {
      name: form.name,
      areaId: form.areaId,
      doorNo: form.doorNo.trim() || null,
      sortOrder: form.sortOrder,
    };
    if (editing.value) {
      await dictApi.updateNode('locations', editing.value.id, payload);
      ElMessage.success('位置已更新');
    } else {
      await dictApi.createNode('locations', payload);
      ElMessage.success('位置已创建');
    }
    dialogVisible.value = false;
    await Promise.all([load(), meta.fetch(true)]);
    await loadPlanLinks();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除位置「${row.name}」吗？被资产或资产组引用时无法删除。`,
      '删除位置',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    const result = await dictApi.deleteNode('locations', row.id);
    ElMessage.success(result?.unlinkedMarkers ? `位置已删除，平面图上的 ${result.unlinkedMarkers} 个标注已变为未关联` : '位置已删除');
    await Promise.all([load(), meta.fetch(true)]);
    await loadPlanLinks();
  } catch {
    // 拦截器提示
  }
}

function onAreaLocationsChanged() {
  load();
}

onMounted(() => {
  load();
  loadPlanLinks();
  window.addEventListener('area-locations:changed', onAreaLocationsChanged);
});
onUnmounted(() => {
  window.removeEventListener('area-locations:changed', onAreaLocationsChanged);
});
</script>

<style scoped>
.panel { background: #fff; border: 1px solid var(--border); border-radius: 15px; padding: 20px 22px; }
.panel-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 16px; }
.panel-toolbar h3 { margin: 0; font-size: 15px; color: var(--ink); }
.panel-toolbar p { margin: 5px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.65; max-width: 680px; }
.toolbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.location-filter { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.filter-note { font-size: 11px; color: var(--muted-light); }
.legacy-note { color: #b45309; }
.location-name { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text); }
.location-name .el-icon { color: #94a3b8; }
.area-name { font-size: 12px; color: #475569; }
.door-no { font-size: 12px; color: #334155; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.dash { color: var(--muted-light); }
.unassigned { font-size: 11px; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; padding: 1px 6px; border-radius: 4px; }
.config-empty { padding: 30px; text-align: center; color: var(--muted-light); font-size: 12px; }
.plan-dialog { display: flex; flex-direction: column; gap: 12px; }
.plan-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.plan-tip { font-size: 11.5px; color: var(--muted-light); }
.plan-warning { padding: 10px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; color: #b45309; font-size: 12px; }
.panel-note { margin: 13px 2px 0; font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
@media (max-width: 720px) {
  .panel-toolbar { flex-direction: column; }
  .location-filter { flex-direction: column; align-items: stretch; }
  .location-filter :deep(.el-tree-select) { width: 100% !important; }
}
</style>
