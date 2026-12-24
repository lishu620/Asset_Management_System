<template>
  <div class="page-shell stats-page">
    <section class="stats-hero">
      <div>
        <span class="eyebrow">ASSET INSIGHTS</span>
        <h1>资产统计分析</h1>
        <p>从状态、类型、部门与区域四个视角了解全公司资产结构。数据随台账实时更新，访客亦可查看。</p>
      </div>
      <router-link to="/">
        <el-button class="hero-btn">
          <el-icon><List /></el-icon>
          查看资产列表
        </el-button>
      </router-link>
    </section>

    <StatsPanel />
  </div>
</template>

<script setup>
import StatsPanel from '@/components/StatsPanel.vue';
</script>

<style scoped>
.stats-page { padding-top: 28px; }
.stats-hero {
  display: flex; align-items: flex-end; justify-content: space-between; gap: 24px;
  padding: 28px 32px; margin-bottom: 20px;
  border-radius: 20px; border: 1px solid #e2eaf8;
  background:
    radial-gradient(ellipse at 90% -20%, rgba(20, 184, 166, 0.1), transparent 46%),
    linear-gradient(135deg, #fff, #f7fbff 65%, #f0fdfa);
}
.eyebrow { font-size: 9.5px; font-weight: 700; letter-spacing: .26em; color: #0f766e; }
.stats-hero h1 { margin: 12px 0 10px; font-size: 30px; letter-spacing: -.03em; color: var(--ink); }
.stats-hero p { margin: 0; max-width: 660px; color: var(--muted); font-size: 13px; line-height: 1.8; }
.hero-btn { border-color: #bae6fd; color: #0e7490; background: #f0fdff; }
@media (max-width: 760px) {
  .stats-hero { padding: 22px; flex-direction: column; align-items: flex-start; }
}
</style>
