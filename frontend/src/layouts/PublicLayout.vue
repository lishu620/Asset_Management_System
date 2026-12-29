<template>
  <div class="public-layout">
    <header class="site-header">
      <div class="header-inner">
        <router-link to="/" class="brand">
          <span class="brand-mark"><i /><i /><i /><i /></span>
          <span class="brand-text">
            <strong>资产台账</strong>
            <small>ASSET LEDGER</small>
          </span>
        </router-link>

        <nav class="site-nav">
          <router-link to="/" class="nav-link" :class="{ active: route.name === 'portal' }">资产台账</router-link>
          <router-link to="/stats" class="nav-link" :class="{ active: route.name === 'public-stats' }">统计分析</router-link>
          <router-link to="/groups" class="nav-link" :class="{ active: route.name === 'public-groups' }">套视图</router-link>
          <router-link to="/floorplans" class="nav-link" :class="{ active: route.name === 'public-floorplans' }">平面图</router-link>
        </nav>

        <div class="header-actions">
          <router-link v-if="auth.isAuthenticated" to="/admin/assets">
            <el-button type="primary" class="console-btn">
              进入控制台
              <el-icon class="el-icon--right"><ArrowRight /></el-icon>
            </el-button>
          </router-link>
          <router-link v-else to="/login">
            <el-button class="login-btn">管理登录</el-button>
          </router-link>
        </div>
      </div>

      <nav class="mobile-nav">
        <router-link to="/" class="mobile-link" :class="{ active: route.name === 'portal' }">
          <el-icon><Box /></el-icon>资产台账
        </router-link>
        <router-link to="/stats" class="mobile-link" :class="{ active: route.name === 'public-stats' }">
          <el-icon><DataAnalysis /></el-icon>统计分析
        </router-link>
        <router-link to="/groups" class="mobile-link" :class="{ active: route.name === 'public-groups' }">
          <el-icon><Collection /></el-icon>套视图
        </router-link>
        <router-link to="/floorplans" class="mobile-link" :class="{ active: route.name === 'public-floorplans' }">
          <el-icon><MapLocation /></el-icon>平面图
        </router-link>
      </nav>
    </header>

    <main class="site-main">
      <router-view />
    </main>

    <footer class="site-footer">
      <div class="footer-inner">
        <span>资产台账 · 内部资产管理系统</span>
        <span class="dot-sep">·</span>
        <span>数据仅限内网访问</span>
        <span class="grow" />
        <span>© {{ year }}</span>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth.js';

const route = useRoute();
const auth = useAuthStore();
const year = computed(() => new Date().getFullYear());
</script>

<style scoped>
.public-layout { min-height: 100vh; display: flex; flex-direction: column; }
.site-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid rgba(226, 232, 240, 0.9);
}
.header-inner {
  max-width: 1500px;
  margin: 0 auto;
  padding: 0 32px;
  height: 68px;
  display: flex;
  align-items: center;
  gap: 34px;
}
.brand { display: flex; align-items: center; gap: 11px; flex-shrink: 0; }
.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: linear-gradient(135deg, #1d4ed8, #3b82f6);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  padding: 8px;
  box-shadow: 0 4px 10px rgba(37, 99, 235, 0.25);
}
.brand-mark i { background: rgba(255, 255, 255, 0.9); border-radius: 2px; }
.brand-mark i:nth-child(1) { opacity: 1; }
.brand-mark i:nth-child(2) { opacity: 0.7; }
.brand-mark i:nth-child(3) { opacity: 0.7; }
.brand-mark i:nth-child(4) { opacity: 0.4; }
.brand-text { display: flex; flex-direction: column; line-height: 1.1; }
.brand-text strong { font-size: 17px; color: var(--ink); letter-spacing: 0.02em; }
.brand-text small { font-size: 8px; letter-spacing: 0.22em; color: var(--muted-light); margin-top: 3px; }
.site-nav { display: flex; align-items: center; gap: 6px; height: 100%; }
.nav-link {
  position: relative;
  height: 100%;
  display: inline-flex;
  align-items: center;
  padding: 0 16px;
  color: #475569;
  font-size: 14px;
  font-weight: 500;
  transition: color 0.2s;
}
.nav-link::after {
  content: "";
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 0;
  height: 2px;
  border-radius: 2px;
  background: var(--brand-600);
  transform: scaleX(0);
  transition: transform 0.22s ease;
}
.nav-link:hover { color: var(--brand-700); }
.nav-link.active { color: var(--brand-700); font-weight: 600; }
.nav-link.active::after { transform: scaleX(1); }
.header-actions { margin-left: auto; display: flex; align-items: center; gap: 10px; }
.login-btn { border-color: var(--border-strong); color: #334155; }
.console-btn { padding-left: 18px; padding-right: 14px; }
.site-main { flex: 1; }
.site-footer { border-top: 1px solid var(--border); background: #fff; }
.footer-inner {
  max-width: 1500px;
  margin: 0 auto;
  padding: 18px 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted-light);
  font-size: 12px;
}
.dot-sep { color: #cbd5e1; }
.grow { flex: 1; }
.mobile-nav { display: none; }
@media (max-width: 900px) {
  .header-inner { padding: 0 18px; gap: 16px; }
  .site-nav { gap: 0; }
  .nav-link { padding: 0 10px; font-size: 13px; }
  .nav-link::after { left: 10px; right: 10px; }
  .brand-text small { display: none; }
  .console-btn { padding-left: 12px; padding-right: 10px; }
  .footer-inner { padding: 16px 18px; flex-wrap: wrap; }
}
@media (max-width: 620px) {
  .header-inner { height: 60px; }
  .brand-text strong { font-size: 15px; }
  .brand-mark { width: 30px; height: 30px; padding: 7px; }
  .site-nav { display: none; }
  .mobile-nav {
    display: flex;
    border-top: 1px solid #eef2f8;
    padding: 0 12px;
    gap: 4px;
    background: rgba(255, 255, 255, 0.96);
  }
  .mobile-link {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 42px;
    font-size: 12px;
    color: #64748b;
    border-bottom: 2px solid transparent;
  }
  .mobile-link.active { color: var(--brand-700); font-weight: 600; border-bottom-color: var(--brand-600); }
  .mobile-link .el-icon { font-size: 14px; }
}
</style>
