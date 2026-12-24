<template>
  <div class="admin-groups">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">ASSET SETS</span>
        <h1>资产组</h1>
        <p>将同一套设备编为一组，成员各自保留独立编号，组内唯一主设备。</p>
      </div>
      <div class="heading-actions">
        <el-button :loading="loading" @click="load">
          <el-icon><Refresh /></el-icon>刷新
        </el-button>
        <el-button v-if="auth.isOperator" type="primary" @click="openCreate">
          <el-icon><Plus /></el-icon>新建资产组
        </el-button>
      </div>
    </div>

    <div v-if="!auth.isOperator" class="readonly-banner">
      <el-icon><View /></el-icon>
      <span>只读模式：管理员可以查看资产组及成员，不可新建、编辑或调整编组。</span>
    </div>

    <div class="filter-card group-filter">
      <el-input
        v-model="keyword"
        class="group-search"
        clearable
        placeholder="搜索资产组名称"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <span class="filter-note">组归属仅作为新增成员时的默认值，成员可单独覆盖</span>
    </div>

    <div class="table-card">
      <el-table
        v-loading="loading"
        :data="groups"
        row-key="id"
        class="group-table"
        @row-click="openMembers"
      >
        <el-table-column label="资产组" min-width="220">
          <template #default="{ row }">
            <div class="group-cell">
              <span class="group-icon"><el-icon><Collection /></el-icon></span>
              <div class="group-text">
                <strong>{{ row.name }}</strong>
                <small>{{ row.description || '暂无描述' }}</small>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="成员数" width="100" align="center">
          <template #default="{ row }">
            <span class="member-badge">{{ row.memberCount }} 台</span>
          </template>
        </el-table-column>
        <el-table-column label="主设备" min-width="210">
          <template #default="{ row }">
            <div v-if="row.primaryAsset" class="primary-cell">
              <el-icon><StarFilled /></el-icon>
              <div>
                <span class="mono primary-code">{{ row.primaryAsset.internalCode }}</span>
                <small>{{ row.primaryAsset.name }}</small>
              </div>
            </div>
            <span v-else class="dash">未设置</span>
          </template>
        </el-table-column>
        <el-table-column label="归属" min-width="220">
          <template #default="{ row }">
            <div class="attr-cell">
              <span v-if="row.department"><el-icon><OfficeBuilding /></el-icon>{{ row.department.name }}</span>
              <span v-if="row.location"><el-icon><Location /></el-icon>{{ locationLabel(row.location) }}</span>
              <span v-if="!row.department && !row.location" class="dash">—</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="170" align="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click.stop="openMembers(row)">
              查看成员
            </el-button>
            <template v-if="auth.isOperator">
              <el-button link size="small" @click.stop="openEdit(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click.stop="removeGroup(row)">删除</el-button>
            </template>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty-block">
            <el-icon class="icon"><Collection /></el-icon>
            <h4>暂无资产组</h4>
            <p>{{ auth.isOperator ? '点击“新建资产组”将同一套设备编组。' : '操作员尚未创建资产组。' }}</p>
          </div>
        </template>
      </el-table>
      <div class="table-footer">
        <span class="summary">共 {{ total }} 个资产组</span>
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="sizes, prev, pager, next"
          background
          @current-change="load"
          @size-change="onSizeChange"
        />
      </div>
    </div>

    <el-dialog
      v-model="formVisible"
      :title="editingGroup ? '编辑资产组' : '新建资产组'"
      width="560px"
      :close-on-click-modal="false"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="资产组名称" prop="name">
          <el-input v-model="form.name" maxlength="128" placeholder="例如：财务部主机套装" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="2000"
            placeholder="选填，例如用途、存放说明"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="默认部门">
            <el-tree-select
              v-model="form.departmentId"
              :data="meta.departmentTree"
              :props="{ label: 'name', children: 'children' }"
              node-key="id"
              check-strictly
              clearable
              filterable
              :render-after-expand="false"
              placeholder="选填"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="默认区域">
            <el-tree-select
              v-model="form.areaId"
              :data="meta.areaTree"
              :props="{ label: 'name', children: 'children' }"
              node-key="id"
              check-strictly
              clearable
              filterable
              :render-after-expand="false"
              placeholder="选填"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="默认位置">
            <el-select
              v-model="form.locationId"
              clearable
              filterable
              :disabled="!form.areaId"
              :placeholder="form.areaId ? '选填' : '请先选择区域'"
              style="width: 100%"
            >
              <el-option v-for="location in locationOptions" :key="location.id" :label="locationLabel(location)" :value="location.id" />
            </el-select>
          </el-form-item>
        </div>
        <p class="form-hint">组归属仅作为新增成员时的默认填充，不覆盖已有归属；位置必须属于所选区域。</p>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveGroup">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="memberVisible" size="700px" append-to-body>
      <template #header>
        <div class="drawer-head">
          <span class="eyebrow">GROUP MEMBERS</span>
          <div class="drawer-title">
            <h3>{{ currentGroup?.name || '资产组成员' }}</h3>
            <span class="member-badge">{{ currentGroup?.members?.length || 0 }} 台成员</span>
          </div>
        </div>
      </template>

      <div v-loading="memberLoading" class="member-body">
        <template v-if="currentGroup">
          <p class="group-desc">{{ currentGroup.description || '暂无描述' }}</p>
          <div class="detail-attrs">
            <span><el-icon><OfficeBuilding /></el-icon>{{ currentGroup.department?.name || '未设置部门' }}</span>
            <span><el-icon><MapLocation /></el-icon>{{ currentGroup.area?.name || '未设置区域' }}</span>
            <span><el-icon><Location /></el-icon>{{ locationLabel(currentGroup.location) || '未设置位置' }}</span>
          </div>

          <div v-if="auth.isOperator" class="add-member">
            <el-select
              v-model="pendingAssetId"
              filterable
              remote
              clearable
              :remote-method="searchAssets"
              :loading="assetSearching"
              placeholder="搜索内部编号或资产名称，添加到组"
              style="flex: 1"
            >
              <el-option
                v-for="asset in assetOptions"
                :key="asset.id"
                :label="`${asset.internalCode} · ${asset.name}`"
                :value="asset.id"
                :disabled="Boolean(asset.group)"
              >
                <div class="asset-option">
                  <span class="mono">{{ asset.internalCode }}</span>
                  <span class="option-name">{{ asset.name }}</span>
                  <span v-if="asset.group" class="option-tag">已在「{{ asset.group.name }}」</span>
                  <span v-else class="option-tag free">可加入</span>
                </div>
              </el-option>
            </el-select>
            <el-button type="primary" :disabled="!pendingAssetId" :loading="addingMember" @click="addMember">
              添加
            </el-button>
          </div>

          <div class="member-list">
            <div v-for="member in currentGroup.members" :key="member.id" class="member-row">
              <button type="button" class="member-open" @click="openAsset(member.id)">
                <span class="member-code mono">{{ member.internalCode }}</span>
                <span class="member-name">{{ member.name }}</span>
              </button>
              <span class="member-type">{{ member.type }}</span>
              <span class="status-pill" :style="statusStyle(member.status.color)">
                <span class="dot" />{{ member.status.name }}
              </span>
              <span v-if="member.isPrimary" class="primary-badge">
                <el-icon><StarFilled /></el-icon>主设备
              </span>
              <div v-if="auth.isOperator" class="member-actions">
                <el-button
                  v-if="!member.isPrimary"
                  link
                  type="primary"
                  size="small"
                  @click="makePrimary(member)"
                >设为主设备</el-button>
                <el-button link type="danger" size="small" @click="removeMember(member)">移出</el-button>
              </div>
            </div>
            <div v-if="!currentGroup.members.length" class="empty-members">
              暂无成员。{{ auth.isOperator ? '请从上方搜索资产加入。' : '' }}
            </div>
          </div>
          <p class="member-hint">一个资产只能属于一个资产组；主设备退役或删除后需重新指定。</p>
        </template>
      </div>

      <template #footer>
        <div class="drawer-footer">
          <span class="footer-spacer" />
          <el-button @click="memberVisible = false">关闭</el-button>
        </div>
      </template>
    </el-drawer>

    <AssetDetailDrawer
      v-model="detailVisible"
      :asset-id="selectedAssetId"
      :allow-edit="false"
      @open-asset="openAsset"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { assetApi, groupApi } from '@/api/index.js';
import AssetDetailDrawer from '@/components/AssetDetailDrawer.vue';
import { useAuthStore } from '@/stores/auth.js';
import { useMetaStore } from '@/stores/meta.js';
import { locationLabel, statusStyle } from '@/utils/index.js';

const auth = useAuthStore();
const meta = useMetaStore();

const groups = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const keyword = ref('');
const loading = ref(false);

const formVisible = ref(false);
const saving = ref(false);
const formRef = ref(null);
const editingGroup = ref(null);
const form = reactive({ name: '', description: '', departmentId: null, areaId: null, locationId: null });
const rules = { name: [{ required: true, message: '请输入资产组名称', trigger: 'blur' }] };
const locationOptions = computed(() =>
  form.areaId
    ? meta.locations.filter((location) => Number(location.areaId) === Number(form.areaId))
    : [],
);
watch(
  () => form.areaId,
  (areaId) => {
    if (!form.locationId) return;
    const selected = meta.locations.find((location) => Number(location.id) === Number(form.locationId));
    if (!selected || Number(selected.areaId) !== Number(areaId)) form.locationId = null;
  },
);

const memberVisible = ref(false);
const memberLoading = ref(false);
const currentGroup = ref(null);
const pendingAssetId = ref(null);
const assetOptions = ref([]);
const assetSearching = ref(false);
const addingMember = ref(false);

const detailVisible = ref(false);
const selectedAssetId = ref(null);

let keywordTimer = null;
let assetTimer = null;

async function load() {
  loading.value = true;
  try {
    const data = await groupApi.list({
      keyword: keyword.value.trim() || undefined,
      page: page.value,
      pageSize: pageSize.value,
    });
    groups.value = data.items;
    total.value = data.total;
  } finally {
    loading.value = false;
  }
}

watch(keyword, () => {
  clearTimeout(keywordTimer);
  keywordTimer = setTimeout(() => { page.value = 1; load(); }, 300);
});

function onSizeChange() {
  page.value = 1;
  load();
}

function openCreate() {
  editingGroup.value = null;
  form.name = '';
  form.description = '';
  form.departmentId = null;
  form.areaId = null;
  form.locationId = null;
  formVisible.value = true;
  formRef.value?.clearValidate?.();
}

function openEdit(group) {
  editingGroup.value = group;
  form.name = group.name;
  form.description = group.description || '';
  form.departmentId = group.department?.id ?? null;
  form.areaId = group.area?.id ?? null;
  form.locationId = group.location?.id ?? null;
  formVisible.value = true;
  formRef.value?.clearValidate?.();
}

async function saveGroup() {
  try {
    await formRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    const payload = {
      name: form.name,
      description: form.description,
      departmentId: form.departmentId ?? null,
      areaId: form.areaId ?? null,
      locationId: form.locationId ?? null,
    };
    if (editingGroup.value) {
      await groupApi.update(editingGroup.value.id, payload);
      ElMessage.success('资产组已更新');
    } else {
      await groupApi.create(payload);
      ElMessage.success('资产组已创建');
    }
    formVisible.value = false;
    await load();
    if (memberVisible.value && currentGroup.value) await refreshCurrentGroup();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function removeGroup(group) {
  try {
    await ElMessageBox.confirm(
      `确定删除资产组「${group.name}」吗？组内成员需先移出。`,
      '删除资产组',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    );
  } catch { return; }
  try {
    await groupApi.remove(group.id);
    ElMessage.success('资产组已删除');
    if (currentGroup.value?.id === group.id) memberVisible.value = false;
    await load();
  } catch {
    // 拦截器提示
  }
}

async function openMembers(group) {
  memberVisible.value = true;
  memberLoading.value = true;
  pendingAssetId.value = null;
  assetOptions.value = [];
  try {
    currentGroup.value = await groupApi.detail(group.id);
    if (auth.isOperator) searchAssets('');
  } catch {
    currentGroup.value = null;
  } finally {
    memberLoading.value = false;
  }
}

async function refreshCurrentGroup() {
  if (!currentGroup.value) return;
  try {
    currentGroup.value = await groupApi.detail(currentGroup.value.id);
  } catch {
    currentGroup.value = null;
  }
}

function searchAssets(query) {
  clearTimeout(assetTimer);
  assetTimer = setTimeout(async () => {
    assetSearching.value = true;
    try {
      const data = await assetApi.list({ keyword: query || undefined, page: 1, pageSize: 30 });
      assetOptions.value = data.items;
    } finally {
      assetSearching.value = false;
    }
  }, 260);
}

async function addMember() {
  if (!pendingAssetId.value) return;
  addingMember.value = true;
  try {
    currentGroup.value = await groupApi.addMember(currentGroup.value.id, pendingAssetId.value);
    pendingAssetId.value = null;
    ElMessage.success('已加入资产组');
    await load();
  } catch {
    // 拦截器提示
  } finally {
    addingMember.value = false;
  }
}

async function makePrimary(member) {
  try {
    currentGroup.value = await groupApi.setPrimary(currentGroup.value.id, member.id);
    ElMessage.success(`已将 ${member.internalCode} 设为主设备`);
    await load();
  } catch {
    // 拦截器提示
  }
}

async function removeMember(member) {
  try {
    await ElMessageBox.confirm(
      `确定将「${member.name}」移出资产组吗？资产本身不会被删除。`,
      '移出资产组',
      { type: 'warning', confirmButtonText: '移出', cancelButtonText: '取消' },
    );
  } catch { return; }
  try {
    currentGroup.value = await groupApi.removeMember(currentGroup.value.id, member.id);
    ElMessage.success('已移出资产组');
    await load();
  } catch {
    // 拦截器提示
  }
}

function openAsset(id) {
  selectedAssetId.value = id;
  detailVisible.value = true;
}

onMounted(async () => {
  await meta.fetch();
  await load();
});
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
.heading-actions { display: flex; align-items: center; gap: 9px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: #7c3aed; }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); }
.readonly-banner {
  display: flex; align-items: center; gap: 7px;
  margin-bottom: 14px; padding: 9px 13px;
  border: 1px solid #dbeafe; background: #f0f7ff; color: #1e5aa8;
  border-radius: 9px; font-size: 12px;
}
.group-filter { display: flex; align-items: center; gap: 14px; padding: 13px 16px; }
.group-search { width: 300px; }
.filter-note { font-size: 11.5px; color: var(--muted-light); }
.group-table :deep(.el-table__row) { cursor: pointer; }
.group-cell { display: flex; align-items: center; gap: 10px; }
.group-icon {
  width: 34px; height: 34px; border-radius: 9px; flex-shrink: 0;
  background: #f5f3ff; color: #7c3aed; display: flex; align-items: center; justify-content: center;
}
.group-text { display: flex; flex-direction: column; min-width: 0; }
.group-text strong { font-size: 13px; color: var(--ink); font-weight: 600; }
.group-text small { font-size: 10.5px; color: var(--muted-light); margin-top: 3px; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-badge { font-size: 10.5px; color: #475569; background: #f1f5f9; border: 1px solid #e8edf5; border-radius: 999px; padding: 2px 8px; }
.primary-cell { display: flex; align-items: center; gap: 7px; color: #b45309; }
.primary-cell .el-icon { font-size: 13px; }
.primary-code { display: block; font-size: 10.5px; color: #92400e; }
.primary-cell small { display: block; font-size: 10.5px; color: var(--muted); margin-top: 2px; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.attr-cell { display: flex; flex-wrap: wrap; gap: 10px; color: var(--muted); font-size: 11.5px; }
.attr-cell span { display: inline-flex; align-items: center; gap: 4px; }
.dash { color: var(--muted-light); }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.form-grid :deep(.el-form-item:last-child) { grid-column: 1 / -1; }
.form-hint { font-size: 11px; color: var(--muted-light); line-height: 1.6; margin: 2px 0 0; }
.drawer-head { display: flex; flex-direction: column; gap: 6px; }
.drawer-title { display: flex; align-items: center; gap: 10px; }
.drawer-title h3 { margin: 0; font-size: 19px; color: var(--ink); }
.member-body { min-height: 200px; }
.group-desc { margin: 0 0 12px; font-size: 12.5px; color: var(--muted); line-height: 1.7; }
.detail-attrs { display: flex; flex-wrap: wrap; gap: 14px; color: #475569; font-size: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
.detail-attrs span { display: inline-flex; align-items: center; gap: 4px; }
.add-member { display: flex; gap: 9px; margin: 16px 0; padding: 12px; background: #f8fafc; border: 1px solid #eef2f7; border-radius: 10px; }
.asset-option { display: flex; align-items: center; gap: 10px; width: 100%; }
.asset-option .mono { font-size: 11px; color: var(--brand-700); }
.option-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.option-tag { font-size: 10px; color: #94a3b8; }
.option-tag.free { color: #16a34a; }
.member-list { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.member-row { display: flex; align-items: center; gap: 9px; padding: 10px 13px; border-bottom: 1px solid var(--border); }
.member-row:last-child { border-bottom: 0; }
.member-open { border: 0; background: none; padding: 0; display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1; text-align: left; cursor: pointer; }
.member-code { font-size: 11px; color: var(--brand-700); flex-shrink: 0; }
.member-name { font-size: 12.5px; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-open:hover .member-name { color: var(--brand-600); }
.member-type { font-size: 11px; color: var(--muted); width: 55px; }
.primary-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 10px; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; border-radius: 999px; padding: 1px 6px; }
.member-actions { display: flex; align-items: center; margin-left: 4px; }
.empty-members { padding: 36px; text-align: center; color: var(--muted-light); font-size: 12.5px; }
.member-hint { margin: 12px 0 0; font-size: 11px; color: var(--muted-light); }
.drawer-footer { display: flex; align-items: center; width: 100%; }
.footer-spacer { flex: 1; }
@media (max-width: 760px) {
  .admin-heading { flex-direction: column; align-items: flex-start; }
  .group-filter { flex-direction: column; align-items: stretch; }
  .group-search { width: 100%; }
  .form-grid { grid-template-columns: 1fr; }
  .form-grid :deep(.el-form-item:last-child) { grid-column: auto; }
}
</style>
