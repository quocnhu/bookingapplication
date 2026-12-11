export const STORAGE = 'FILE_STORAGE';

export interface StorageEntry {
  key: string;
  url: string;
}

export interface StorageFile {
  buffer: Buffer;
  contentType?: string;
}

export interface FileStorage {
  readonly driver: 'local' | 's3' | 'supabase';

  save(
    key: string,
    buffer: Buffer,
    opts?: { contentType?: string },
  ): Promise<{ key: string; url: string }>;

  remove(key: string): Promise<void>;

  read(key: string): Promise<StorageFile | null>;

  url(key: string): string;

  /** List every file under a prefix (folder). */
  list(prefix: string): Promise<StorageEntry[]>;

  /** Rename / move a file. */
  rename(fromKey: string, toKey: string): Promise<void>;
}
