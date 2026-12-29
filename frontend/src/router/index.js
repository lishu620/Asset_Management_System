import { createRouter, createWebHistory } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth.js';

const routes = [
  {
    path: '/',
    component: () => import('@/layouts/PublicLayout.vue'),
    children: [
      { path: '', name: 'portal', component: () => import('@/views/public/AssetPortalView.vue'), meta: { title: '资产台账' } },
      { path: 'stats', name: 'public-stats', component: () => import('@/views/public/PublicStatsView.vue'), meta: { title: '统计分析' } },
      { path: 'groups', name: 'public-groups', component: () => import('@/views/public/PublicGroupsView.vue'), meta: { title: '套视图' } },
      { path: 'floorplans/:id?', name: 'public-floorplans', component: () => import('@/views/public/PublicFloorPlanView.vue'), meta: { title: '平面图' } },
    ],
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', guestOnly: true },
  },
  {
    path: '/server-settings',
    name: 'server-settings',
    component: () => import('@/views/ServerSettingsView.vue'),
    meta: { title: '服务器设置' },
  },
  {
    path: '/admin',
    component: () => import('@/layouts/AdminLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/admin/assets' },
      { path: 'assets', name: 'admin-assets', component: () => import('@/views/admin/AdminAssetsView.vue'), meta: { title: '资产管理', requiresAuth: true } },
      { path: 'groups', name: 'admin-groups', component: () => import('@/views/admin/AdminGroupsView.vue'), meta: { title: '资产组', requiresAuth: true } },
      { path: 'stats', name: 'admin-stats', component: () => import('@/views/admin/AdminStatsView.vue'), meta: { title: '统计分析', requiresAuth: true } },
      { path: 'floorplans', name: 'admin-floorplans', component: () => import('@/views/admin/FloorPlansView.vue'), meta: { title: '平面图标注', requiresAuth: true, roles: ['OPERATOR'] } },
      { path: 'import', name: 'admin-import', component: () => import('@/views/admin/ImportView.vue'), meta: { title: '导入导出', requiresAuth: true, roles: ['OPERATOR'] } },
      { path: 'dictionaries', name: 'admin-dictionaries', component: () => import('@/views/admin/DictionariesView.vue'), meta: { title: '基础配置', requiresAuth: true, roles: ['OPERATOR'] } },
      { path: 'users', name: 'admin-users', component: () => import('@/views/admin/UsersView.vue'), meta: { title: '用户管理', requiresAuth: true, roles: ['ADMIN'] } },
      { path: 'profile', name: 'admin-profile', component: () => import('@/views/admin/ProfileView.vue'), meta: { title: '个人设置', requiresAuth: true } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  await auth.init();
  if (to.meta.guestOnly && auth.isAuthenticated) return '/admin/assets';
  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
  if (to.meta.roles && auth.user && !to.meta.roles.includes(auth.user.role)) {
    ElMessage.warning('当前账号没有访问该页面的权限');
    return '/admin/assets';
  }
  return true;
});

router.afterEach((to) => {
  document.title = `${to.meta.title || '资产台账'} · 资产管理系统`;
});

export default router;
