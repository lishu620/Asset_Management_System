import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import VXETable from 'vxe-table';
import { App as CapacitorApp } from '@capacitor/app';
import 'element-plus/dist/index.css';
import 'vxe-table/lib/style.css';
import '@/styles/base.css';
import App from './App.vue';
import router from './router/index.js';
import { isNativeApp } from '@/utils/runtime.js';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);
app.use(ElementPlus, { locale: zhCn });
for (const [name, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(name, component);
}
app.use(VXETable);

app.mount('#app');

if (isNativeApp) {
  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    const overlay = [...document.querySelectorAll('.el-overlay')]
      .find((element) => getComputedStyle(element).display !== 'none');
    if (overlay) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      return;
    }
    if (canGoBack) window.history.back();
    else CapacitorApp.exitApp();
  }).catch(() => {});
}

if (import.meta.env.PROD && !isNativeApp && window.isSecureContext && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // 离线缓存注册失败不影响在线使用
    });
  });
}
