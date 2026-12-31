import { openDB, IDBPDatabase } from 'idb';
import { v4 as uuidv4 } from 'uuid';
import type { Album, Photo } from '../types';

const DB_NAME = 'MemorySphereLocalDB';
const DB_VERSION = 1;

export interface LocalPhotoRecord {
  id: string;
  album_id: string;
  blob: Blob;
  title: string;
  description?: string;
  created_at: string;
}

export interface LocalAlbumRecord {
  id: string;
  name: string;
  created_at: string;
  storage_type: 'local';
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('albums')) {
          db.createObjectStore('albums', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('photos')) {
          const photoStore = db.createObjectStore('photos', { keyPath: 'id' });
          photoStore.createIndex('album_id', 'album_id', { unique: false });
        }
      },
    });
  }
  return dbPromise;
}

export const indexedDbService = {
  isLocalId(id?: string): boolean {
    return Boolean(id && id.startsWith('local-'));
  },

  async createAlbum(name: string): Promise<Album> {
    const id = `local-${uuidv4()}`;
    const album: Album = {
      id,
      name,
      created_at: new Date().toISOString(),
      storage_type: 'local',
      is_public: false,
    };

    const db = await getDB();
    await db.put('albums', album);
    return album;
  },

  async getAlbums(): Promise<Album[]> {
    const db = await getDB();
    const albums = (await db.getAll('albums')) as LocalAlbumRecord[];
    return albums
      .map((a) => ({
        id: a.id,
        name: a.name,
        created_at: a.created_at,
        storage_type: 'local' as const,
        is_public: false,
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async getAlbum(id: string): Promise<Album | null> {
    const db = await getDB();
    const album = (await db.get('albums', id)) as LocalAlbumRecord | undefined;
    if (!album) return null;
    return {
      id: album.id,
      name: album.name,
      created_at: album.created_at,
      storage_type: 'local',
      is_public: false,
    };
  },

  async updateAlbumName(id: string, name: string): Promise<void> {
    const db = await getDB();
    const album = (await db.get('albums', id)) as LocalAlbumRecord | undefined;
    if (album) {
      album.name = name;
      await db.put('albums', album);
    }
  },

  async deleteAlbum(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('albums', id);

    const tx = db.transaction('photos', 'readwrite');
    const index = tx.store.index('album_id');
    let cursor = await index.openCursor(id);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
    await tx.done;
  },

  async savePhoto(albumId: string, file: File | Blob, title?: string): Promise<Photo> {
    const id = `photo-local-${uuidv4()}`;
    const now = new Date().toISOString();
    const photoTitle = title || (file instanceof File ? file.name.replace(/\.[^.]+$/, '') : 'Memory Photo');

    const record: LocalPhotoRecord = {
      id,
      album_id: albumId,
      blob: file,
      title: photoTitle,
      created_at: now,
    };

    const db = await getDB();
    await db.put('photos', record);

    return {
      id,
      album_id: albumId,
      image_url: URL.createObjectURL(file),
      title: photoTitle,
      created_at: now,
      storage_type: 'local',
    };
  },

  async getPhotos(albumId: string): Promise<Photo[]> {
    const db = await getDB();
    const tx = db.transaction('photos', 'readonly');
    const index = tx.store.index('album_id');
    const records = (await index.getAll(albumId)) as LocalPhotoRecord[];
    await tx.done;

    return records
      .map((r) => ({
        id: r.id,
        album_id: r.album_id,
        image_url: URL.createObjectURL(r.blob),
        title: r.title,
        description: r.description,
        created_at: r.created_at,
        storage_type: 'local' as const,
      }))
      .sort((a, b) => new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime());
  },

  async deletePhoto(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('photos', id);
  },

  async updatePhotoMetadata(id: string, updates: { title?: string; description?: string }): Promise<void> {
    const db = await getDB();
    const record = (await db.get('photos', id)) as LocalPhotoRecord | undefined;
    if (record) {
      if (updates.title !== undefined) record.title = updates.title;
      if (updates.description !== undefined) record.description = updates.description;
      await db.put('photos', record);
    }
  },
};
