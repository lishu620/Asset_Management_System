import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// 本地开发时用仓库根目录的 VERSION + git 提交数拼出版本号（与 CI 口径一致）；
// 构建镜像时由 Docker 构建参数 APP_VERSION 覆盖。
function resolveAppVersion() {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  try {
    const frontDir = fileURLToPath(new URL('.', import.meta.url));
    const root = path.resolve(frontDir, '..');
    const major = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
    const year = execFileSync('git', ['log', '-1', '--format=%cd', '--date=format:%Y'], { cwd: root, encoding: 'utf8' }).trim();
    const rev = execFileSync('git', ['rev-list', '--count', 'HEAD', '--since', `${year}-01-01T00:00:00Z`], { cwd: root, encoding: 'utf8' }).trim();
    return `${year}-v${major}.${Math.max(1, Number(rev) || 1)}`;
  } catch {
    return '';
  }
}

export default defineConfig({
  // 构建版本由 Docker 构建参数注入，用于在界面与 /api/health 中核对版本。
  define: {
    __APP_VERSION__: JSON.stringify(resolveAppVersion()),
  },
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icon.svg'],
      manifest: {
        name: '资产管理系统',
        short_name: '资产台账',
        description: '资产录入、台账查询与离线录入',
        lang: 'zh-CN',
        theme_color: '#1e3a8a',
        background_color: '#f5f7fb',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 1600,
  },
});
