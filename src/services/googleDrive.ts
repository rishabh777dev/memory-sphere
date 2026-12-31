import type { Album } from '../types';

export const DRIVE_MANIFEST_NAME = 'sphere.json';
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
const SPHERE_APP_PROPERTY = 'memorySphere';

export interface DriveManifestPhoto {
  id: string;
  drive_file_id: string;
  title: string;
  description?: string;
  created_at: string;
}

export interface DriveManifest {
  version: 1;
  name: string;
  created_at: string;
  photos: DriveManifestPhoto[];
}

export interface DriveFileSummary {
  id: string;
  name: string;
  createdTime?: string;
  mimeType?: string;
  webViewLink?: string;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function authHeaders(accessToken: string, extra?: Record<string, string>): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
    ...extra,
  };
}

export const googleDriveService = {
  getFolderWebUrl(folderId: string): string {
    return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
  },

  async createSphereFolder(accessToken: string, sphereName: string): Promise<{ folderId: string; manifestId: string; manifest: DriveManifest }> {
    const folderRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,createdTime', {
      method: 'POST',
      headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        name: `MemorySphere - ${sphereName}`,
        mimeType: DRIVE_FOLDER_MIME,
        appProperties: { [SPHERE_APP_PROPERTY]: 'true' },
      }),
    });

    if (!folderRes.ok) {
      throw new Error('Failed to create Google Drive folder');
    }

    const folderData = (await folderRes.json()) as { id: string; createdTime?: string };
    const manifest: DriveManifest = {
      version: 1,
      name: sphereName,
      created_at: folderData.createdTime || new Date().toISOString(),
      photos: [],
    };

    const manifestId = await this.createManifest(accessToken, folderData.id, manifest);
    return { folderId: folderData.id, manifestId, manifest };
  },

  async createManifest(accessToken: string, folderId: string, manifest: DriveManifest): Promise<string> {
    const metadata = {
      name: DRIVE_MANIFEST_NAME,
      parents: [folderId],
      mimeType: 'application/json',
    };

    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }));

    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: form,
    });

    if (!res.ok) {
      throw new Error('Failed to initialize sphere.json manifest in Google Drive');
    }

    const data = (await res.json()) as { id: string };
    return data.id;
  },

  async updateManifest(accessToken: string, manifestId: string, manifest: DriveManifest): Promise<void> {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(manifestId)}?uploadType=media`,
      {
        method: 'PATCH',
        headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(manifest, null, 2),
      }
    );

    if (!res.ok) {
      throw new Error('Failed to update sphere.json manifest in Google Drive');
    }
  },

  async readManifest(accessToken: string, manifestId: string): Promise<DriveManifest> {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(manifestId)}?alt=media`,
      { headers: authHeaders(accessToken) }
    );

    if (!res.ok) {
      throw new Error('Failed to read sphere.json manifest from Google Drive');
    }

    const data = (await res.json()) as Partial<DriveManifest>;
    return {
      version: 1,
      name: typeof data.name === 'string' ? data.name : 'Untitled Sphere',
      created_at: typeof data.created_at === 'string' ? data.created_at : new Date().toISOString(),
      photos: Array.isArray(data.photos) ? data.photos : [],
    };
  },

  async findManifestInFolder(accessToken: string, folderId: string): Promise<string | null> {
    const query = encodeURIComponent(
      `'${escapeDriveQueryValue(folderId)}' in parents and name = '${DRIVE_MANIFEST_NAME}' and trashed = false`
    );
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id)&pageSize=1`, {
      headers: authHeaders(accessToken),
    });

    if (!res.ok) {
      throw new Error('Failed to locate sphere.json in Google Drive folder');
    }

    const data = (await res.json()) as { files?: { id: string }[] };
    return data.files?.[0]?.id ?? null;
  },

  async listSphereFolders(accessToken: string): Promise<Album[]> {
    const query = encodeURIComponent(
      `mimeType = '${DRIVE_FOLDER_MIME}' and appProperties has { key='${SPHERE_APP_PROPERTY}' and value='true' } and trashed = false`
    );
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,createdTime)&orderBy=createdTime desc`,
      { headers: authHeaders(accessToken) }
    );

    if (!res.ok) {
      throw new Error('Failed to list Google Drive spheres');
    }

    const data = (await res.json()) as { files?: DriveFileSummary[] };
    const folders = data.files ?? [];

    const albums = await Promise.all(
      folders.map(async (folder): Promise<Album> => {
        const fallbackName = folder.name.replace(/^MemorySphere\s*-\s*/i, '') || folder.name;
        try {
          const manifestId = await this.findManifestInFolder(accessToken, folder.id);
          if (manifestId) {
            const manifest = await this.readManifest(accessToken, manifestId);
            return {
              id: `gdrive-${folder.id}`,
              name: manifest.name || fallbackName,
              created_at: manifest.created_at || folder.createdTime || new Date().toISOString(),
              storage_type: 'gdrive',
              drive_folder_id: folder.id,
              drive_manifest_id: manifestId,
            };
          }
        } catch (err) {
          console.warn('Could not read manifest for Drive folder:', folder.id, err);
        }

        return {
          id: `gdrive-${folder.id}`,
          name: fallbackName,
          created_at: folder.createdTime || new Date().toISOString(),
          storage_type: 'gdrive',
          drive_folder_id: folder.id,
        };
      })
    );

    return albums;
  },

  async renameFolder(accessToken: string, folderId: string, sphereName: string): Promise<void> {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}`, {
      method: 'PATCH',
      headers: authHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name: `MemorySphere - ${sphereName}` }),
    });

    if (!res.ok) {
      throw new Error('Failed to rename Google Drive folder');
    }
  },

  async uploadImageFile(accessToken: string, folderId: string, file: File): Promise<{ id: string; name: string }> {
    const metadata = {
      name: file.name,
      parents: [folderId],
    };

    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', file);

    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: form,
    });

    if (!res.ok) {
      throw new Error('Failed to upload image to Google Drive');
    }

    return (await res.json()) as { id: string; name: string };
  },

  async listImageFilesInFolder(accessToken: string, folderId: string): Promise<DriveFileSummary[]> {
    const query = encodeURIComponent(
      `'${escapeDriveQueryValue(folderId)}' in parents and mimeType contains 'image/' and trashed = false`
    );
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,createdTime,mimeType)&orderBy=createdTime desc`,
      { headers: authHeaders(accessToken) }
    );

    if (!res.ok) {
      throw new Error('Failed to list images in Google Drive folder');
    }

    const data = (await res.json()) as { files?: DriveFileSummary[] };
    return data.files ?? [];
  },

  async downloadFileBlob(accessToken: string, fileId: string): Promise<Blob> {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: authHeaders(accessToken) }
    );

    if (!res.ok) {
      throw new Error(`Failed to fetch Drive image (${res.status})`);
    }

    return res.blob();
  },

  async deleteFile(accessToken: string, fileId: string): Promise<void> {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    });

    if (!res.ok && res.status !== 404) {
      throw new Error('Failed to delete file from Google Drive');
    }
  },
};
