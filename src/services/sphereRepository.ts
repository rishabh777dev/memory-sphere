import type { Album, Photo } from '../types';
import { cacheService } from './cache';
import { googleDriveService, type DriveManifest, type DriveManifestPhoto } from './googleDrive';
import { indexedDbService } from './indexedDb';

const DRIVE_PREFIX = 'gdrive-';
const DRIVE_CACHE_PREFIX = 'gdrive-file:';
const DRIVE_FETCH_CONCURRENCY = 4;

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await fn(items[idx]);
    }
  });

  await Promise.all(workers);
  return results;
}

function getFolderId(albumId: string): string {
  return albumId.startsWith(DRIVE_PREFIX) ? albumId.slice(DRIVE_PREFIX.length) : albumId;
}

async function ensureManifest(
  accessToken: string,
  folderId: string,
  knownManifestId?: string
): Promise<{ manifestId: string; manifest: DriveManifest }> {
  const existingId = knownManifestId || (await googleDriveService.findManifestInFolder(accessToken, folderId));
  if (existingId) {
    const manifest = await googleDriveService.readManifest(accessToken, existingId);
    return { manifestId: existingId, manifest };
  }

  // Bootstrap a manifest if a Drive folder was created without sphere.json
  const files = await googleDriveService.listImageFilesInFolder(accessToken, folderId);
  const manifest: DriveManifest = {
    version: 1,
    name: 'Drive Sphere',
    created_at: new Date().toISOString(),
    photos: files.map((f) => ({
      id: f.id,
      drive_file_id: f.id,
      title: f.name.replace(/\.[^.]+$/, ''),
      created_at: f.createdTime || new Date().toISOString(),
    })),
  };
  const manifestId = await googleDriveService.createManifest(accessToken, folderId, manifest);
  return { manifestId, manifest };
}

export interface ListAlbumsResult {
  albums: Album[];
  driveError: string | null;
}

export interface LoadedSphere {
  album: Album;
  photos: Photo[];
}

export const sphereRepository = {
  isLocalId(id?: string): boolean {
    return indexedDbService.isLocalId(id);
  },

  isDriveId(id?: string): boolean {
    return Boolean(id && id.startsWith(DRIVE_PREFIX));
  },

  getDriveFolderUrl(album: Album | null): string | null {
    if (!album || album.storage_type !== 'gdrive' || !album.drive_folder_id) return null;
    return googleDriveService.getFolderWebUrl(album.drive_folder_id);
  },

  async listAlbums(driveToken: string | null): Promise<ListAlbumsResult> {
    const localAlbums = await indexedDbService.getAlbums();
    if (!driveToken) {
      return { albums: localAlbums, driveError: null };
    }

    try {
      const driveAlbums = await googleDriveService.listSphereFolders(driveToken);
      const merged = [...localAlbums, ...driveAlbums].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      return { albums: merged, driveError: null };
    } catch (err) {
      console.warn('Could not load Google Drive spheres:', err);
      return {
        albums: localAlbums,
        driveError: 'Could not reach Google Drive. Your local spheres are still available.',
      };
    }
  },

  async loadSphere(albumId: string, driveToken: string | null): Promise<LoadedSphere | null> {
    if (this.isLocalId(albumId)) {
      const [album, photos] = await Promise.all([
        indexedDbService.getAlbum(albumId),
        indexedDbService.getPhotos(albumId),
      ]);
      if (!album) {
        this.revokePhotoUrls(photos);
        return null;
      }
      return { album, photos };
    }

    if (!this.isDriveId(albumId)) {
      return null;
    }

    if (!driveToken) {
      throw new Error('DRIVE_AUTH_REQUIRED');
    }

    const folderId = getFolderId(albumId);
    const { manifestId, manifest } = await ensureManifest(driveToken, folderId);

    const album: Album = {
      id: albumId,
      name: manifest.name,
      created_at: manifest.created_at,
      storage_type: 'gdrive',
      drive_folder_id: folderId,
      drive_manifest_id: manifestId,
    };

    const sortedEntries = [...manifest.photos].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const loaded = await mapWithConcurrency(sortedEntries, DRIVE_FETCH_CONCURRENCY, async (entry): Promise<Photo | null> => {
      try {
        const blob = await cacheService.getOrLoadBlob(
          `${DRIVE_CACHE_PREFIX}${entry.drive_file_id}`,
          () => googleDriveService.downloadFileBlob(driveToken, entry.drive_file_id)
        );
        return {
          id: entry.id,
          album_id: albumId,
          drive_file_id: entry.drive_file_id,
          image_url: URL.createObjectURL(blob),
          title: entry.title,
          description: entry.description,
          created_at: entry.created_at,
          storage_type: 'gdrive',
        };
      } catch (err) {
        console.warn('Skipping unreadable Drive photo:', entry.drive_file_id, err);
        return null;
      }
    });

    return {
      album,
      photos: loaded.filter((p): p is Photo => p !== null),
    };
  },

  async createLocalAlbum(name: string): Promise<Album> {
    return indexedDbService.createAlbum(name);
  },

  async createDriveAlbum(name: string, driveToken: string): Promise<Album> {
    const { folderId, manifestId, manifest } = await googleDriveService.createSphereFolder(driveToken, name);
    return {
      id: `${DRIVE_PREFIX}${folderId}`,
      name: manifest.name,
      created_at: manifest.created_at,
      storage_type: 'gdrive',
      drive_folder_id: folderId,
      drive_manifest_id: manifestId,
    };
  },

  async renameAlbum(album: Album, name: string, driveToken: string | null): Promise<Album> {
    if (album.storage_type === 'local') {
      await indexedDbService.updateAlbumName(album.id, name);
      return { ...album, name };
    }

    if (!driveToken || !album.drive_folder_id) {
      throw new Error('Connect Google Drive to rename this sphere.');
    }

    const { manifestId, manifest } = await ensureManifest(driveToken, album.drive_folder_id, album.drive_manifest_id);
    manifest.name = name;
    await Promise.all([
      googleDriveService.updateManifest(driveToken, manifestId, manifest),
      googleDriveService.renameFolder(driveToken, album.drive_folder_id, name),
    ]);
    return { ...album, name, drive_manifest_id: manifestId };
  },

  async deleteAlbum(album: Album, driveToken: string | null): Promise<void> {
    if (album.storage_type === 'local') {
      await indexedDbService.deleteAlbum(album.id);
      return;
    }

    if (!driveToken || !album.drive_folder_id) {
      throw new Error('Connect Google Drive to delete this sphere.');
    }

    // Evict any locally cached image blobs for this sphere before deleting the Drive folder
    try {
      const { manifest } = await ensureManifest(driveToken, album.drive_folder_id, album.drive_manifest_id);
      await Promise.all(
        manifest.photos.map((p) => cacheService.removeEntry(`${DRIVE_CACHE_PREFIX}${p.drive_file_id}`).catch(() => {}))
      );
    } catch {
      // Proceed with folder deletion even if manifest read failed
    }

    await googleDriveService.deleteFile(driveToken, album.drive_folder_id);
  },

  async addPhotos(album: Album, files: File[], driveToken: string | null): Promise<{ photos: Photo[]; album: Album }> {
    if (album.storage_type === 'local') {
      const photos = await Promise.all(files.map((file) => indexedDbService.savePhoto(album.id, file)));
      return { photos, album };
    }

    if (!driveToken || !album.drive_folder_id) {
      throw new Error('Connect Google Drive to upload photos to this sphere.');
    }

    const { manifestId, manifest } = await ensureManifest(driveToken, album.drive_folder_id, album.drive_manifest_id);
    const createdEntries: DriveManifestPhoto[] = [];
    const createdPhotos: Photo[] = [];

    for (const file of files) {
      const uploaded = await googleDriveService.uploadImageFile(driveToken, album.drive_folder_id, file);
      const createdAt = new Date().toISOString();
      const title = file.name.replace(/\.[^.]+$/, '');
      const entry: DriveManifestPhoto = {
        id: uploaded.id,
        drive_file_id: uploaded.id,
        title,
        created_at: createdAt,
      };
      createdEntries.push(entry);

      await cacheService.getOrLoadBlob(`${DRIVE_CACHE_PREFIX}${uploaded.id}`, async () => file);
      createdPhotos.push({
        id: entry.id,
        album_id: album.id,
        drive_file_id: uploaded.id,
        image_url: URL.createObjectURL(file),
        title,
        created_at: createdAt,
        storage_type: 'gdrive',
      });
    }

    manifest.photos = [...createdEntries, ...manifest.photos];
    await googleDriveService.updateManifest(driveToken, manifestId, manifest);

    return {
      photos: createdPhotos,
      album: { ...album, drive_manifest_id: manifestId },
    };
  },

  async updatePhotoMetadata(
    album: Album,
    photoId: string,
    updates: { title?: string; description?: string },
    driveToken: string | null
  ): Promise<Album> {
    if (album.storage_type === 'local') {
      await indexedDbService.updatePhotoMetadata(photoId, updates);
      return album;
    }

    if (!driveToken || !album.drive_folder_id) {
      throw new Error('Connect Google Drive to update photo details.');
    }

    const { manifestId, manifest } = await ensureManifest(driveToken, album.drive_folder_id, album.drive_manifest_id);
    manifest.photos = manifest.photos.map((p) => {
      if (p.id !== photoId) return p;
      return {
        ...p,
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.description !== undefined ? { description: updates.description } : {}),
      };
    });
    await googleDriveService.updateManifest(driveToken, manifestId, manifest);
    return { ...album, drive_manifest_id: manifestId };
  },

  async deletePhoto(album: Album, photo: Photo, driveToken: string | null): Promise<Album> {
    if (album.storage_type === 'local') {
      await indexedDbService.deletePhoto(photo.id);
      return album;
    }

    if (!driveToken || !album.drive_folder_id) {
      throw new Error('Connect Google Drive to delete photos from this sphere.');
    }

    const fileId = photo.drive_file_id || photo.id;
    const { manifestId, manifest } = await ensureManifest(driveToken, album.drive_folder_id, album.drive_manifest_id);

    await googleDriveService.deleteFile(driveToken, fileId);
    await cacheService.removeEntry(`${DRIVE_CACHE_PREFIX}${fileId}`).catch(() => {});

    manifest.photos = manifest.photos.filter((p) => p.id !== photo.id && p.drive_file_id !== fileId);
    await googleDriveService.updateManifest(driveToken, manifestId, manifest);
    return { ...album, drive_manifest_id: manifestId };
  },

  revokePhotoUrls(photos: Photo[]): void {
    for (const photo of photos) {
      if (photo.image_url.startsWith('blob:')) {
        URL.revokeObjectURL(photo.image_url);
      }
    }
  },
};
