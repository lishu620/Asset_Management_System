import axios from 'axios';
import { ElMessage } from 'element-plus';
import { getApiBaseUrl, getServerOrigin, isNativeApp } from '@/utils/runtime.js';

export const TOKEN_KEY = 'asset_token';

function normalizeResourceUrls(value) {
  if (!isNativeApp || !value) return value;
  if (Array.isArray(value)) {
    value.forEach((item, index) => { value[index] = normalizeResourceUrls(item); });
    return value;
  }
  if (typeof value !== 'object') return value;
  for (const key of Object.keys(value)) {
    const item = value[key];
    if (typeof item === 'string' && (key === 'url' || /Url$|URL$/.test(key)) && item.startsWith('/api/')) {
      value[key] = `${getServerOrigin()}${item}`;
    } else if (item && typeof item === 'object') {
      normalizeResourceUrls(item);
    }
  }
  return value;
}

const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 30000,
  paramsSerializer: { indexes: null },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

async function readErrorPayload(error) {
  let data = error.response?.data;
  if (data instanceof Blob) {
    try { data = JSON.parse(await data.text()); } catch { data = null; }
  }
  return data;
}

api.interceptors.response.use(
  (response) => {
    if (response.config.responseType === 'blob') return response;
    const body = response.data;
    if (body && body.ok === true) return normalizeResourceUrls(body.data);
    if (body && body.ok === false) {
      const err = new Error(body.error?.message || '请求失败');
      err.payload = body;
      err.status = response.status;
      throw err;
    }
    return body;
  },
  async (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const payload = await readErrorPayload(error);
    if (status === 401 && !url.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    const message = payload?.error?.message || error.message || '网络请求失败';
    if (!error.config?.silent) ElMessage.error(message);
    const err = new Error(message);
    err.status = status;
    err.payload = payload;
    return Promise.reject(err);
  },
);

export async function downloadFile(path, params, fallbackName = 'download.xlsx') {
  const response = await api.get(path, { params, responseType: 'blob', timeout: 120000 });
  const disposition = response.headers['content-disposition'] || '';
  let filename = fallbackName;
  const starMatch = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (starMatch) filename = decodeURIComponent(starMatch[1]);
  else if (plainMatch) filename = plainMatch[1];
  const blob = new Blob([response.data]);
  if (isNativeApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
      reader.readAsDataURL(blob);
    });
    const safeName = filename.replace(/[\\/:*?"<>|]/g, '_');
    const saved = await Filesystem.writeFile({
      path: safeName,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: safeName,
      text: '资产管理系统导出文件',
      url: saved.uri,
      dialogTitle: '保存或分享文件',
    });
    return { filename: safeName, count: response.headers['x-export-count'], shared: true };
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { filename, count: response.headers['x-export-count'] };
}

export function uploadFile(file, { kind = 'photo', assetId = null, clientRequestId = null, silent = false } = {}) {
  const form = new FormData();
  form.append('file', file);
  return api.post('/admin/attachments', form, {
    params: { kind, assetId: assetId ?? undefined, clientRequestId: clientRequestId || undefined },
    timeout: 180000,
    silent,
  });
}

export default api;
