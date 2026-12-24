import { defineStore } from 'pinia';
import { authApi } from '@/api/index.js';
import { TOKEN_KEY } from '@/api/client.js';
import { readStorage, writeStorage } from '@/utils/index.js';

const USER_CACHE_KEY = 'asset_user_cache_v1';

function cachedUser(token) {
  if (!token) return null;
  return readStorage(USER_CACHE_KEY, null);
}

export const useAuthStore = defineStore('auth', {
  state: () => {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    return {
      token,
      user: cachedUser(token),
      initialized: false,
      loading: false,
    };
  },
  getters: {
    isAuthenticated: (state) => Boolean(state.token && state.user),
    isAdmin: (state) => state.user?.role === 'ADMIN',
    isOperator: (state) => state.user?.role === 'OPERATOR',
    canWriteAssets: (state) => state.user?.role === 'OPERATOR',
    canManageUsers: (state) => state.user?.role === 'ADMIN',
    roleLabel: (state) => (state.user?.role === 'ADMIN' ? '管理员' : state.user?.role === 'OPERATOR' ? '操作员' : '访客'),
  },
  actions: {
    async init() {
      if (this.initialized) return;
      this.initialized = true;
      if (!this.token) return;
      if (!this.user) this.user = cachedUser(this.token);
      if (this.user) {
        // 先用本地缓存放行，弱网时后台校验，避免路由等待超时
        if (!navigator.onLine) return;
        this.loading = true;
        authApi.me({ timeout: 5000 })
          .then((user) => {
            this.user = user;
            writeStorage(USER_CACHE_KEY, user);
          })
          .catch((err) => {
            if (err?.status === 401) this.clear();
          })
          .finally(() => { this.loading = false; });
        return;
      }
      if (!navigator.onLine) return;
      this.loading = true;
      try {
        this.user = await authApi.me();
        writeStorage(USER_CACHE_KEY, this.user);
      } catch (err) {
        if (err?.status === 401) this.clear();
      } finally {
        this.loading = false;
      }
    },
    async login(username, password) {
      const data = await authApi.login({ username, password });
      this.token = data.token;
      this.user = data.user;
      this.initialized = true;
      localStorage.setItem(TOKEN_KEY, data.token);
      writeStorage(USER_CACHE_KEY, data.user);
      return data.user;
    },
    clear() {
      this.token = '';
      this.user = null;
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_CACHE_KEY);
    },
    logout() {
      this.clear();
    },
  },
});
