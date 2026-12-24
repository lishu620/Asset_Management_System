<template>
  <div class="admin-stats">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">INSIGHTS</span>
        <h1>统计分析</h1>
        <p>状态、类型、部门与区域的全景分布，帮助快速掌握资产结构。</p>
      </div>
      <router-link to="/admin/assets">
        <el-button>
          <el-icon><List /></el-icon>
          返回资产列表
        </el-button>
      </router-link>
    </div>

    <StatsPanel />
  </div>
</template>

<script setup>
import StatsPanel from '@/components/StatsPanel.vue';
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); }
@media (max-width: 720px) {
  .admin-heading { flex-direction: column; align-items: flex-start; }
}
</style>
