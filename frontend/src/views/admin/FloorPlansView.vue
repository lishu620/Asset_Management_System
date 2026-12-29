<template>
  <div class="floorplan-admin">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">FLOOR PLAN</span>
        <h1>平面图标注</h1>
        <p>
          在平面图上点击即可添加固定资产位置标注：标注名称与“位置”同名时自动关联该位置；
          之后在资产录入时选择“区域 + 位置”，该资产就会出现在图上并可点击查看。
        </p>
      </div>
      <router-link to="/admin/dictionaries?tab=floorplans">
        <el-button>管理平面图</el-button>
      </router-link>
    </div>
    <FloorPlanViewer v-model:plan="currentPlanId" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import FloorPlanViewer from '@/components/FloorPlanViewer.vue';

const route = useRoute();
const router = useRouter();
const currentPlanId = computed({
  get: () => route.query.plan || null,
  set: (value) => router.replace({ query: { ...route.query, plan: value || undefined } }),
});
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.65; max-width: 720px; }
</style>
