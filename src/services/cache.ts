import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'MemorySphereCache';
const STORE_NAME = 'photos';
const DB_VERSION = 1;
const MAX_CACHED_IMAGES = 150;

let dbPromise: Promise<IDBPDatabase> | null = null;

interface ObjectUrlEntry {
  objectUrl: string;
  refCount: number;
}

const activeUrls = new Map<string, ObjectUrlEntry>();

function isInlineOrBlobUrl(url: string): boolean {
  return url.startsWith('blob:') || url.startsWith('data:');
}

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

async function trimCacheIfNeeded(db: IDBPDatabase): Promise<void> {
  const count = await db.count(STORE_NAME);
  if (count <= MAX_CACHED_IMAGES) return;

  const toDelete = count - MAX_CACHED_IMAGES;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  let cursor = await tx.store.openCursor();
  let deleted = 0;

  while (cursor && deleted < toDelete) {
    if (!activeUrls.has(String(cursor.key))) {
      await cursor.delete();
      deleted++;
    }
    cursor = await cursor.continue();
  }
  await tx.done;
}

function acquireObjectUrl(key: string, blob: Blob): string {
  const existing = activeUrls.get(key);
  if (existing) {
    existing.refCount += 1;
    return existing.objectUrl;
  }
  const objectUrl = URL.createObjectURL(blob);
  activeUrls.set(key, { objectUrl, refCount: 1 });
  return objectUrl;
}

export const cacheService = {
  async getOrLoadBlob(key: string, loader: () => Promise<Blob>): Promise<Blob> {
    const db = await getDB();
    const cached = await db.get(STORE_NAME, key);
    if (cached instanceof Blob) {
      return cached;
    }

    const blob = await loader();
    await db.put(STORE_NAME, blob, key);
    void trimCacheIfNeeded(db).catch(() => {});
    return blob;
  },

  async removeEntry(key: string): Promise<void> {
    const entry = activeUrls.get(key);
    if (entry) {
      URL.revokeObjectURL(entry.objectUrl);
      activeUrls.delete(key);
    }
    const db = await getDB();
    await db.delete(STORE_NAME, key);
  },

  async cacheImage(url: string): Promise<string> {
    if (isInlineOrBlobUrl(url)) {
      return url;
    }

    const existing = activeUrls.get(url);
    if (existing) {
      existing.refCount += 1;
      return existing.objectUrl;
    }

    try {
      const db = await getDB();
      const cached = await db.get(STORE_NAME, url);

      if (cached instanceof Blob) {
        return acquireObjectUrl(url, cached);
      }

      const response = await fetch(url);
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || (contentType && !contentType.startsWith('image/'))) {
        throw new Error(`Invalid image response (${response.status}, ${contentType || 'unknown'})`);
      }

      const blob = await response.blob();
      if (blob.type && !blob.type.startsWith('image/')) {
        throw new Error(`Unexpected blob type: ${blob.type}`);
      }

      await db.put(STORE_NAME, blob, url);
      void trimCacheIfNeeded(db).catch(() => {});
      return acquireObjectUrl(url, blob);
    } catch (err) {
      console.warn('Failed to cache image:', url, err);
      return url;
    }
  },

  releaseImage(url: string): void {
    const entry = activeUrls.get(url);
    if (!entry) return;

    entry.refCount -= 1;
    if (entry.refCount <= 0) {
      URL.revokeObjectURL(entry.objectUrl);
      activeUrls.delete(url);
    }
  },

  async clearCache(): Promise<void> {
    for (const entry of activeUrls.values()) {
      URL.revokeObjectURL(entry.objectUrl);
    }
    activeUrls.clear();

    const db = await getDB();
    await db.clear(STORE_NAME);
  },
};
