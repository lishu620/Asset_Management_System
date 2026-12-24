import { defineStore } from 'pinia';
import { ElMessage } from 'element-plus';
import { Network } from '@capacitor/network';
import { assetApi, attachmentApi } from '@/api/index.js';
import { TOKEN_KEY } from '@/api/client.js';
import { useAuthStore } from '@/stores/auth.js';
import { getServerOrigin, isNativeApp } from '@/utils/runtime.js';
import {
  deleteDraftRecord, getDraft, getDraftPhotos, listDrafts, newLocalId, putDraft, saveDraftWithPhotos,
} from '@/utils/offlineDb.js';

function isOnline() {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function currentOwnerId() {
  return useAuthStore().user?.id ?? null;
}

function currentServerScope() {
  if (isNativeApp) return getServerOrigin();
  return typeof window === 'undefined' ? '' : window.location.origin;
}

function ownsDraft(draft, ownerId) {
  return Boolean(ownerId) && Number(draft.ownerId) === Number(ownerId);
}

function belongsToServer(draft, serverScope) {
  // 兼容升级前创建的网页草稿：旧记录没有 serverOrigin。
  return !draft.serverOrigin || (Boolean(serverScope) && draft.serverOrigin === serverScope);
}

function normalizedStatus(draft) {
  if (draft.status !== 'syncing') return draft;
  return { ...draft, status: draft.remoteAssetId ? 'partial' : 'pending' };
}

function errorStatus(err) {
  return err?.status || 0;
}

export const useOfflineSyncStore = defineStore('offlineSync', {
  state: () => ({
    drafts: [],
    online: isOnline(),
    initialized: false,
    loading: false,
    syncing: false,
    syncPromise: null,
    editingDraftId: null,
    storageError: '',
    lastSyncedAt: null,
  }),
  getters: {
    pendingCount: (state) => state.drafts.length,
    failedCount: (state) => state.drafts.filter((draft) => draft.status === 'failed').length,
    partialCount: (state) => state.drafts.filter((draft) => draft.status === 'partial').length,
    hasDrafts: (state) => state.drafts.length > 0,
  },
  actions: {
    init() {
      if (!this.initialized) {
        this.initialized = true;
        window.addEventListener('online', () => {
          this.online = true;
          this.syncAll({ silent: true, auto: true });
        });
        window.addEventListener('offline', () => {
          this.online = false;
        });
        if (isNativeApp) {
          Network.getStatus()
            .then((status) => { this.online = status.connected; })
            .catch(() => {});
          Network.addListener('networkStatusChange', (status) => {
            this.online = status.connected;
            if (status.connected) this.syncAll({ silent: true, auto: true });
          }).catch(() => {});
        }
      }
      this.refresh().finally(() => {
        if (this.online) this.syncAll({ silent: true, auto: true });
      });
    },
    async refresh() {
      this.loading = true;
      try {
        const ownerId = currentOwnerId();
        const serverOrigin = currentServerScope();
        const drafts = await listDrafts();
        this.drafts = ownerId
          ? drafts
            .filter((draft) => ownsDraft(draft, ownerId) && belongsToServer(draft, serverOrigin))
            .map(normalizedStatus)
          : [];
        this.storageError = '';
      } catch (err) {
        this.storageError = err?.message || '无法读取手机离线存储';
        this.drafts = [];
      } finally {
        this.loading = false;
      }
      return this.drafts;
    },
    setEditingDraft(id) {
      this.editingDraftId = id || null;
    },
    clearEditingDraft(id) {
      if (!id || this.editingDraftId === id) this.editingDraftId = null;
    },
    async saveDraft({ draftId = null, payload, photos = [] }) {
      const ownerId = currentOwnerId();
      const serverOrigin = currentServerScope();
      if (!ownerId) throw new Error('登录状态已失效，请重新登录后再保存');
      const existing = draftId ? await getDraft(draftId) : null;
      if (existing && (!ownsDraft(existing, ownerId) || !belongsToServer(existing, serverOrigin))) {
        throw new Error('该草稿属于其他账号或服务器');
      }
      const id = existing?.id || draftId || newLocalId();
      const now = new Date().toISOString();
      const record = {
        ...(existing || {}),
        id,
        ownerId,
        serverOrigin,
        createdAt: existing?.createdAt || now,
        status: existing?.remoteAssetId ? 'partial' : 'pending',
        lastError: '',
        lastErrorCode: '',
        remoteAssetId: existing?.remoteAssetId || null,
        remoteInternalCode: existing?.remoteInternalCode || null,
        uploadedPhotoIds: existing?.uploadedPhotoIds || {},
        payload,
      };
      const saved = await saveDraftWithPhotos(record, photos.map((photo) => ({
        id: photo.photoId || newLocalId(),
        file: photo.file,
        fileName: photo.file?.name || photo.fileName || '照片',
        size: photo.file?.size || 0,
        type: photo.file?.type || 'image/jpeg',
      })));
      await this.refresh();
      return saved;
    },
    async removeDraft(id) {
      await deleteDraftRecord(id);
      this.clearEditingDraft(id);
      await this.refresh();
    },
    async syncAll({ silent = false, auto = false } = {}) {
      if (!this.online || !isOnline()) {
        if (!silent) ElMessage.warning('当前处于离线状态，联网后才能上传');
        return { ok: 0, fail: 0, skipped: 0, offline: true };
      }
      if (!localStorage.getItem(TOKEN_KEY)) {
        if (!silent) ElMessage.warning('登录状态已失效，请重新登录后再上传');
        return { ok: 0, fail: 0, skipped: 0, authRequired: true };
      }
      const ownerId = currentOwnerId();
      if (!ownerId) {
        if (!silent) ElMessage.warning('登录状态已失效，请重新登录后再上传');
        return { ok: 0, fail: 0, skipped: 0, authRequired: true };
      }
      if (this.syncPromise) return this.syncPromise;
      const run = (async () => {
        this.syncing = true;
        let ok = 0;
        let fail = 0;
        let skipped = 0;
        let authExpired = false;
        try {
          const serverOrigin = currentServerScope();
          const drafts = (await listDrafts()).filter(
            (draft) => ownsDraft(draft, ownerId) && belongsToServer(draft, serverOrigin),
          );
          for (const draft of drafts) {
            if (this.editingDraftId === draft.id) {
              skipped += 1;
              continue;
            }
            if (auto && draft.status === 'failed') {
              skipped += 1;
              continue;
            }
            try {
              await this.syncDraft(draft);
              ok += 1;
            } catch (err) {
              fail += 1;
              if (!isOnline() || !errorStatus(err)) break;
              if (errorStatus(err) === 401) {
                authExpired = true;
                break;
              }
            }
          }
          await this.refresh();
          this.lastSyncedAt = new Date().toISOString();
          if (ok > 0 || fail > 0) {
            if (fail > 0) {
              ElMessage.warning(
                `已上传 ${ok} 条离线资产，${fail} 条未完成${authExpired ? '（登录已过期，请重新登录）' : '，请在“离线上传”中处理'}`,
              );
            } else if (!silent || ok > 0) {
              ElMessage.success(`已上传 ${ok} 条离线资产`);
            }
          }
          window.dispatchEvent(new CustomEvent('offline-sync:completed', {
            detail: { ok, fail, skipped },
          }));
          return { ok, fail, skipped, offline: false, authExpired };
        } finally {
          this.syncing = false;
          this.syncPromise = null;
        }
      })();
      this.syncPromise = run;
      return run;
    },
    async retryDraft(id) {
      if (!this.online || !isOnline()) {
        ElMessage.warning('当前处于离线状态，联网后才能上传');
        return null;
      }
      if (this.syncing) {
        ElMessage.info('正在上传，请稍候');
        return null;
      }
      const draft = await getDraft(id);
      if (!draft) return null;
      if (!ownsDraft(draft, currentOwnerId()) || !belongsToServer(draft, currentServerScope())) {
        ElMessage.warning('该草稿属于其他账号或服务器，无法上传');
        return null;
      }
      this.syncing = true;
      try {
        const asset = await this.syncDraft(draft, { manual: true });
        window.dispatchEvent(new CustomEvent('offline-sync:completed', {
          detail: { ok: 1, fail: 0, skipped: 0 },
        }));
        return asset;
      } finally {
        this.syncing = false;
        await this.refresh();
      }
    },
    async syncDraft(draft, { manual = false } = {}) {
      const latest = (await getDraft(draft.id)) || draft;
      if (!ownsDraft(latest, currentOwnerId()) || !belongsToServer(latest, currentServerScope())) {
        throw new Error('该草稿属于其他账号或服务器，无法上传');
      }
      latest.status = 'syncing';
      latest.lastError = '';
      latest.lastErrorCode = '';
      await putDraft(latest);
      await this.refresh();
      try {
        let asset = null;
        if (!latest.remoteAssetId) {
          const payload = {
            ...latest.payload,
            clientRequestId: latest.id,
            photoAttachmentIds: undefined,
          };
          asset = await assetApi.create(payload, { silent: true, timeout: 120000 });
          latest.remoteAssetId = asset.id;
          latest.remoteInternalCode = asset.internalCode;
          latest.status = 'partial';
          await putDraft(latest);
          await this.refresh();
        } else {
          asset = {
            id: latest.remoteAssetId,
            internalCode: latest.remoteInternalCode,
          };
        }

        const photos = await getDraftPhotos(latest.id);
        const uploaded = { ...(latest.uploadedPhotoIds || {}) };
        for (const photo of photos) {
          if (uploaded[photo.id]) continue;
          if (!photo.file) throw new Error(`照片「${photo.fileName || photo.id}」本地数据已丢失`);
          const attachment = await attachmentApi.upload(photo.file, {
            kind: 'photo',
            assetId: latest.remoteAssetId,
            clientRequestId: `${latest.id}:${photo.id}`,
            silent: true,
          });
          uploaded[photo.id] = attachment.id;
          latest.uploadedPhotoIds = uploaded;
          latest.status = 'partial';
          await putDraft(latest);
          await this.refresh();
        }

        await deleteDraftRecord(latest.id);
        await this.refresh();
        if (manual) {
          ElMessage.success(`「${latest.payload?.name || '资产'}」已上传，编号 ${asset?.internalCode || latest.remoteInternalCode || '—'}`);
        }
        return asset;
      } catch (err) {
        const offlineNow = !isOnline() || !errorStatus(err);
        latest.status = offlineNow ? (latest.remoteAssetId ? 'partial' : 'pending') : 'failed';
        latest.lastError = err?.message || '上传失败';
        latest.lastErrorCode = err?.payload?.error?.code || '';
        await putDraft(latest);
        await this.refresh();
        if (manual) ElMessage.error(`上传失败：${latest.lastError}`);
        throw err;
      }
    },
  },
});