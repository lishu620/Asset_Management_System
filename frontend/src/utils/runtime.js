import { Capacitor } from '@capacitor/core';

export const SERVER_ORIGIN_KEY = 'asset_server_origin_v1';
export const DEFAULT_SERVER_ORIGIN = import.meta.env.VITE_AMS_SERVER_ORIGIN || 'https://192.168.31.148';
export const isNativeApp = Capacitor.isNativePlatform();

export function normalizeServerOrigin(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const url = new URL(candidate);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('服务器地址必须以 http:// 或 https:// 开头');
  }
  return url.origin;
}

export function getServerOrigin() {
  if (!isNativeApp) return '';
  try {
    const stored = localStorage.getItem(SERVER_ORIGIN_KEY);
    return normalizeServerOrigin(stored || DEFAULT_SERVER_ORIGIN);
  } catch {
    return normalizeServerOrigin(DEFAULT_SERVER_ORIGIN);
  }
}

export function setServerOrigin(value) {
  const origin = normalizeServerOrigin(value);
  if (!origin) throw new Error('请输入服务器地址');
  if (isNativeApp && !origin.startsWith('https://')) {
    throw new Error('Android App 只支持 HTTPS 服务器地址');
  }
  localStorage.setItem(SERVER_ORIGIN_KEY, origin);
  return origin;
}

export function resetServerOrigin() {
  localStorage.removeItem(SERVER_ORIGIN_KEY);
  return normalizeServerOrigin(DEFAULT_SERVER_ORIGIN);
}

export function getApiBaseUrl() {
  return isNativeApp ? `${getServerOrigin()}/api` : '/api';
}

// 原生 App 切换服务器后，基础数据/列表/前缀缓存也需要按服务器隔离。
export function scopedStorageKey(base) {
  if (!isNativeApp) return base;
  try {
    return `${base}@${getServerOrigin()}`;
  } catch {
    return base;
  }
}

// API 返回的附件地址、打印页图片地址等以 /api/ 开头，原生 App 需要补上服务器源。
export function resolveApiUrl(path) {
  const value = String(path || '');
  if (!value || !isNativeApp) return value;
  if (/^https?:\/\//i.test(value)) return value;
  return value.startsWith('/api/') ? `${getServerOrigin()}${value}` : value;
}