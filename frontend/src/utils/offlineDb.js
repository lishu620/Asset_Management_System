const DB_NAME = 'ams-offline';
const DB_VERSION = 1;
const DRAFT_STORE = 'drafts';
const PHOTO_STORE = 'photos';

let dbPromise = null;

export function isOfflineDbAvailable() {
  return typeof indexedDB !== 'undefined';
}

export function newLocalId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function openDb() {
  if (!isOfflineDbAvailable()) return Promise.reject(new Error('当前浏览器不支持离线存储'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        db.createObjectStore(DRAFT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PHOTO_STORE)) {
        const store = db.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
        store.createIndex('draftId', 'draftId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('离线存储打开失败'));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('离线存储被其他页面占用，请关闭其他页面后重试'));
    };
  });
  return dbPromise;
}

function requestAsPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('离线存储操作失败'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('离线存储操作失败'));
    tx.onabort = () => reject(tx.error || new Error('离线存储操作已取消'));
  });
}

export async function listDrafts() {
  const db = await openDb();
  const tx = db.transaction(DRAFT_STORE, 'readonly');
  const drafts = await requestAsPromise(tx.objectStore(DRAFT_STORE).getAll());
  return drafts.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function getDraft(id) {
  if (!id) return null;
  const db = await openDb();
  const tx = db.transaction(DRAFT_STORE, 'readonly');
  return (await requestAsPromise(tx.objectStore(DRAFT_STORE).get(id))) || null;
}

export async function getDraftPhotos(draftId) {
  if (!draftId) return [];
  const db = await openDb();
  const tx = db.transaction(PHOTO_STORE, 'readonly');
  const index = tx.objectStore(PHOTO_STORE).index('draftId');
  const photos = await requestAsPromise(index.getAll(IDBKeyRange.only(draftId)));
  return photos.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
}

export async function putDraft(draft) {
  const db = await openDb();
  const tx = db.transaction(DRAFT_STORE, 'readwrite');
  tx.objectStore(DRAFT_STORE).put({
    ...draft,
    updatedAt: draft.updatedAt || new Date().toISOString(),
  });
  await transactionDone(tx);
  return draft;
}

export async function saveDraftWithPhotos(draft, photos = []) {
  const db = await openDb();
  const existingTx = db.transaction(PHOTO_STORE, 'readonly');
  const existingKeys = await requestAsPromise(
    existingTx.objectStore(PHOTO_STORE).index('draftId').getAllKeys(IDBKeyRange.only(draft.id)),
  );

  const tx = db.transaction([DRAFT_STORE, PHOTO_STORE], 'readwrite');
  const draftStore = tx.objectStore(DRAFT_STORE);
  const photoStore = tx.objectStore(PHOTO_STORE);
  for (const key of existingKeys) photoStore.delete(key);
  const now = new Date().toISOString();
  const record = {
    ...draft,
    createdAt: draft.createdAt || now,
    updatedAt: now,
    photoCount: photos.length,
    photoMeta: photos.map((photo) => ({
      id: photo.id,
      fileName: photo.fileName || photo.file?.name || '照片',
      size: Number(photo.size || photo.file?.size || 0),
    })),
  };
  photos.forEach((photo, index) => {
    photoStore.put({
      id: photo.id,
      draftId: draft.id,
      order: index,
      fileName: photo.fileName || photo.file?.name || 'photo.jpg',
      size: Number(photo.size || photo.file?.size || 0),
      type: photo.type || photo.file?.type || 'image/jpeg',
      file: photo.file,
    });
  });
  draftStore.put(record);
  await transactionDone(tx);
  return record;
}

export async function deleteDraftRecord(id) {
  if (!id) return;
  const db = await openDb();
  const readTx = db.transaction(PHOTO_STORE, 'readonly');
  const keys = await requestAsPromise(
    readTx.objectStore(PHOTO_STORE).index('draftId').getAllKeys(IDBKeyRange.only(id)),
  );
  const tx = db.transaction([DRAFT_STORE, PHOTO_STORE], 'readwrite');
  const photoStore = tx.objectStore(PHOTO_STORE);
  for (const key of keys) photoStore.delete(key);
  tx.objectStore(DRAFT_STORE).delete(id);
  await transactionDone(tx);
}