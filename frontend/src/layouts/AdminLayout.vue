<template>
  <div class="admin-layout">
    <aside class="sidebar">
      <router-link to="/" class="side-brand">
        <span class="brand-mark"><i /><i /><i /><i /></span>
        <span class="brand-copy">
          <strong>资产台账</strong>
          <small>管理控制台</small>
        </span>
      </router-link>

      <div class="side-role">
        <span class="role-dot" :class="auth.user?.role?.toLowerCase()" />
        <span>{{ auth.roleLabel }}工作台</span>
        <span v-if="auth.isAdmin" class="readonly-tag">只读</span>
      </div>

      <nav class="side-nav">
        <router-link
          v-for="item in menus"
          :key="item.path"
          :to="item.path"
          class="side-link"
          :class="{ active: route.path === item.path }"
        >
          <el-icon class="side-icon"><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="side-footer">
        <router-link to="/" class="portal-link">
          <el-icon><Monitor /></el-icon>
          <span>返回前台台账</span>
        </router-link>
        <span class="version">{{ versionLabel }}</span>
      </div>
    </aside>

    <div class="admin-main">
      <header class="topbar">
        <div class="topbar-left">
          <span class="crumb">控制台</span>
          <span class="crumb-sep">/</span>
          <strong>{{ route.meta.title || '资产台账' }}</strong>
        </div>

        <div class="topbar-right">
          <span class="today hide-sm">{{ today }}</span>
          <el-dropdown trigger="click" @command="handleCommand">
            <div class="user-chip">
              <span class="avatar">{{ initial }}</span>
              <span class="user-meta hide-sm">
                <strong>{{ auth.user?.displayName }}</strong>
                <small>{{ auth.roleLabel }}</small>
              </span>
              <el-icon class="chev"><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile">
                  <el-icon><User /></el-icon>个人设置
                </el-dropdown-item>
                <el-dropdown-item v-if="native" command="server">
                  <el-icon><Setting /></el-icon>服务器设置
                </el-dropdown-item>
                <el-dropdown-item command="portal" divided>
                  <el-icon><Monitor /></el-icon>返回前台台账
                </el-dropdown-item>
                <el-dropdown-item command="logout">
                  <el-icon><SwitchButton /></el-icon>退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main class="admin-content">
        <router-view />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth.js';
import { isNativeApp } from '@/utils/runtime.js';

// 版本号格式为“年份-v大版本.修订号”（如 2026-v1.8）：年份与修订号由构建脚本按 Git 计算，
// 大版本写在仓库根目录 VERSION 文件。本地开发同样会拼出真实版本号。
const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
const versionLabel = computed(() => (appVersion ? `版本 ${appVersion}` : '内部版'));

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const native = isNativeApp;

const menus = computed(() => {
  const list = [
    { label: '资产管理', path: '/admin/assets', icon: 'Box' },
    { label: '资产组', path: '/admin/groups', icon: 'Collection' },
    { label: '统计分析', path: '/admin/stats', icon: 'DataAnalysis' },
  ];
  if (auth.isOperator) {
    list.push(
      { label: '导入导出', path: '/admin/import', icon: 'Upload' },
      { label: '平面图标注', path: '/admin/floorplans', icon: 'MapLocation' },
      { label: '基础配置', path: '/admin/dictionaries', icon: 'Setting' },
    );
  }
  if (auth.isAdmin) {
    list.push({ label: '用户管理', path: '/admin/users', icon: 'User' });
  }
  return list;
});

const initial = computed(() => (auth.user?.displayName || auth.user?.username || '?').slice(0, 1).toUpperCase());
const today = computed(() => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date()));

function handleCommand(command) {
  if (command === 'profile') router.push('/admin/profile');
  if (command === 'server') router.push('/server-settings');
  if (command === 'portal') router.push('/');
  if (command === 'logout') {
    auth.logout();
    ElMessage.success('已退出登录');
    router.push('/');
  }
}
</script>

<style scoped>
.admin-layout { min-height: 100vh; background: var(--bg); }
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: 238px;
  z-index: 200;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(ellipse at 20% 0%, rgba(59, 130, 246, 0.22), transparent 50%),
    linear-gradient(180deg, #0b1c3d 0%, #0e244c 60%, #0b1b38 100%);
  color: #dbe6fb;
  padding: 22px 16px 16px;
}
.side-brand { display: flex; align-items: center; gap: 11px; padding: 0 8px; }
.brand-mark {
  width: 34px; height: 34px; border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 8px;
  box-shadow: 0 4px 14px rgba(37, 99, 235, 0.35);
}
.brand-mark i { background: #fff; border-radius: 2px; }
.brand-mark i:nth-child(2), .brand-mark i:nth-child(3) { opacity: 0.65; }
.brand-mark i:nth-child(4) { opacity: 0.38; }
.brand-copy { display: flex; flex-direction: column; line-height: 1.15; }
.brand-copy strong { color: #fff; font-size: 16px; letter-spacing: 0.02em; }
.brand-copy small { color: rgba(203, 219, 247, 0.55); font-size: 10px; letter-spacing: 0.18em; margin-top: 4px; }
.side-role {
  display: flex; align-items: center; gap: 7px;
  margin: 24px 8px 12px; padding: 8px 10px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 9px;
  font-size: 12px; color: #b8cbec;
}
.role-dot { width: 6px; height: 6px; border-radius: 50%; background: #34d399; }
.role-dot.admin { background: #fbbf24; }
.readonly-tag {
  margin-left: auto; font-size: 10px; color: #c7d8f6;
  background: rgba(255, 255, 255, 0.09); padding: 1px 6px; border-radius: 4px;
}
.side-nav { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; }
.side-link {
  display: flex; align-items: center; gap: 11px;
  height: 42px; padding: 0 12px; border-radius: 9px;
  color: #a9bddc; font-size: 13.5px; font-weight: 500;
  transition: background 0.18s, color 0.18s, transform 0.18s;
}
.side-link:hover { background: rgba(255, 255, 255, 0.065); color: #fff; }
.side-link.active {
  background: linear-gradient(90deg, rgba(37, 99, 235, 0.95), rgba(37, 99, 235, 0.68));
  color: #fff;
  box-shadow: 0 6px 18px rgba(15, 57, 153, 0.35);
}
.side-icon { font-size: 17px; }
.side-footer { margin-top: auto; padding: 12px 8px 2px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.portal-link { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #a9bddc; padding: 9px 6px; border-radius: 7px; }
.portal-link:hover { color: #fff; background: rgba(255,255,255,.05); }
.version { display: block; padding: 8px 6px 0; font-size: 10px; color: rgba(169, 189, 220, 0.45); letter-spacing: .08em; }

.admin-main { margin-left: 238px; min-height: 100vh; display: flex; flex-direction: column; }
.topbar {
  height: 64px; position: sticky; top: 0; z-index: 100;
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 28px;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
}
.topbar-left { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--muted); }
.topbar-left strong { color: var(--ink); font-size: 15px; }
.crumb-sep { color: #cbd5e1; }
.topbar-right { display: flex; align-items: center; gap: 18px; }
.today { color: var(--muted-light); font-size: 12.5px; }
.user-chip { display: flex; align-items: center; gap: 9px; cursor: pointer; padding: 5px 8px; border-radius: 9px; transition: background .18s; }
.user-chip:hover { background: #f1f5f9; }
.avatar {
  width: 32px; height: 32px; border-radius: 9px;
  background: linear-gradient(135deg, #dbeafe, #bfdbfe);
  color: #1d4ed8; display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 13px;
}
.user-meta { display: flex; flex-direction: column; line-height: 1.2; }
.user-meta strong { font-size: 13px; color: var(--ink); font-weight: 600; }
.user-meta small { font-size: 10.5px; color: var(--muted); margin-top: 2px; }
.chev { color: var(--muted-light); font-size: 12px; }
.admin-content { padding: 24px 28px 44px; flex: 1; }

@media (max-width: 1100px) {
  .sidebar { width: 212px; padding-left: 12px; padding-right: 12px; }
  .admin-main { margin-left: 212px; }
  .admin-content { padding: 20px 20px 40px; }
  .topbar { padding: 0 20px; }
}
@media (max-width: 820px) {
  .sidebar { width: 74px; padding: 18px 10px 14px; align-items: stretch; }
  .brand-copy, .side-role span, .side-link span, .side-footer .version, .portal-link span { display: none; }
  .side-brand { justify-content: center; padding: 0; }
  .side-role { justify-content: center; margin: 20px 0 10px; padding: 8px; }
  .side-link { justify-content: center; padding: 0; }
  .side-icon { font-size: 19px; }
  .link-hint { display: none; }
  .portal-link { justify-content: center; }
  .admin-main { margin-left: 74px; }
  .hide-sm { display: none; }
}

/* 手机端：左侧栏改为底部导航，释放横向空间 */
@media (max-width: 700px) {
  .sidebar {
    top: auto;
    bottom: 0;
    left: 0;
    right: 0;
    width: 100%;
    height: calc(56px + env(safe-area-inset-bottom, 0px));
    padding: 0 4px env(safe-area-inset-bottom, 0px);
    flex-direction: row;
    align-items: stretch;
    z-index: 190;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    background: linear-gradient(180deg, #0e244c 0%, #0b1b38 100%);
  }
  .side-brand,
  .side-role,
  .side-footer { display: none; }

  .side-nav {
    flex: 1;
    flex-direction: row;
    gap: 0;
    margin: 0;
  }
  .side-link {
    flex: 1;
    height: auto;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    padding: 5px 2px;
    border-radius: 0;
    font-size: 10px;
  }
  .side-link span { display: block; font-size: 10px; line-height: 1; }
  .side-icon { font-size: 19px; }
  .side-link:hover { background: rgba(255, 255, 255, 0.06); }
  .side-link.active {
    background: rgba(37, 99, 235, 0.22);
    box-shadow: none;
    color: #fff;
  }

  .admin-main { margin-left: 0; }
  .admin-content { padding: 14px 12px calc(76px + env(safe-area-inset-bottom, 0px)); }
  .topbar { height: 56px; padding: 0 14px; }
  .topbar-left .crumb,
  .topbar-left .crumb-sep { display: none; }
  .topbar-left strong { font-size: 14px; }
}
</style>
