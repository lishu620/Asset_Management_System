<template>
  <div class="dictionary-page">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">CONFIGURATION</span>
        <h1>基础配置</h1>
        <p>维护状态、资产类型、编号类型、组织与位置、编号前缀、扩展字段、类型模板和平面图。所有配置变更即时生效并同步到前台台账。</p>
      </div>
    </div>

    <AreaLocationExcelTools />

    <el-tabs v-model="activeTab" class="config-tabs">
      <el-tab-pane label="状态管理" name="status" lazy>
        <StatusManager />
      </el-tab-pane>
      <el-tab-pane label="资产类型" name="asset-types" lazy>
        <AssetTypeManager />
      </el-tab-pane>
      <el-tab-pane label="编号类型" name="code-types" lazy>
        <CodeTypeManager />
      </el-tab-pane>
      <el-tab-pane label="平面图" name="floorplans" lazy>
        <FloorPlanManager />
      </el-tab-pane>
      <el-tab-pane label="部门" name="departments" lazy>
        <TreeDictManager
          table="departments"
          label="部门"
          description="部门树用于资产归属与筛选。删除受资产与资产组引用保护，筛选部门时自动包含全部下级。"
        />
      </el-tab-pane>
      <el-tab-pane label="区域" name="areas" lazy>
        <TreeDictManager
          table="areas"
          label="区域"
          description="区域树用于表达资产所在区域。位置必须归属到某个区域；区域下还有位置时不能删除。"
        />
      </el-tab-pane>
      <el-tab-pane label="位置" name="locations" lazy>
        <LocationManager />
      </el-tab-pane>
      <el-tab-pane label="编号前缀" name="prefixes" lazy>
        <PrefixManager />
      </el-tab-pane>
      <el-tab-pane label="扩展字段" name="fields" lazy>
        <FieldManager />
      </el-tab-pane>
      <el-tab-pane label="类型模板" name="templates" lazy>
        <TemplateManager />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import AreaLocationExcelTools from '@/components/config/AreaLocationExcelTools.vue';
import StatusManager from '@/components/config/StatusManager.vue';
import AssetTypeManager from '@/components/config/AssetTypeManager.vue';
import CodeTypeManager from '@/components/config/CodeTypeManager.vue';
import FloorPlanManager from '@/components/config/FloorPlanManager.vue';
import LocationManager from '@/components/config/LocationManager.vue';
import TreeDictManager from '@/components/config/TreeDictManager.vue';
import PrefixManager from '@/components/config/PrefixManager.vue';
import FieldManager from '@/components/config/FieldManager.vue';
import TemplateManager from '@/components/config/TemplateManager.vue';

const route = useRoute();
const activeTab = ref(route.query.tab || 'status');
watch(() => route.query.tab, (tab) => { if (tab) activeTab.value = String(tab); });
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: 16px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.6; }
.config-tabs :deep(.el-tabs__header) { margin-bottom: 14px; }
.config-tabs :deep(.el-tabs__item) { font-size: 13px; }
.config-tabs :deep(.el-tabs__nav-wrap::after) { height: 1px; background: var(--border); }
</style>
