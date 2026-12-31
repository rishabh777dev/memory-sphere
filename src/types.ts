export type StorageType = 'local' | 'gdrive';

export interface Album {
  id: string;
  name: string;
  created_at: string;
  storage_type: StorageType;
  drive_folder_id?: string;
  drive_manifest_id?: string;
  is_public?: boolean;
}

export interface Photo {
  id: string;
  album_id: string;
  image_url: string;
  title?: string;
  description?: string;
  created_at?: string;
  storage_type: StorageType;
  drive_file_id?: string;
}

export interface Memory {
  id: string;
  url: string;
  title?: string;
}
