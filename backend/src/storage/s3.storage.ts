import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { FileStorage, StorageEntry } from './storage.types';
import { publicUploadsBase } from './storage.config';

export interface S3StorageConfig {
  bucket: string;
  region?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  publicUrl?: string;
  driver?: 's3' | 'supabase';
}

/**
 * Driver cloud (S3 / S3-compatible: AWS, MinIO, R2, Wasabi, Supabase).
 * Key = the current storageKey (drive/{userDir}/{folderId}/file) — the logic is
 * unchanged, only the storage location differs.
 */
export class S3Storage implements FileStorage {
  readonly driver: 's3' | 'supabase';

  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly region: string;

  constructor(config: S3StorageConfig) {
    this.driver = config.driver ?? 's3';
    this.bucket = config.bucket;
    this.region = config.region || 'us-east-1';
    this.client = new S3Client({
      region: this.region,
      endpoint: config.endpoint || undefined,
      forcePathStyle: config.forcePathStyle,
      credentials:
        config.accessKeyId && config.secretAccessKey
          ? {
              accessKeyId: config.accessKeyId,
              secretAccessKey: config.secretAccessKey,
            }
          : undefined,
    });
  }

  async save(key: string, buffer: Buffer, opts?: { contentType?: string }) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: opts?.contentType,
      }),
    );
    return { key, url: this.url(key) };
  }

  async remove(key: string) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  async read(key: string) {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const body = res.Body as { transformToByteArray?: () => Promise<Uint8Array> } | undefined;
      const bytes = await body?.transformToByteArray?.();
      if (!bytes) return null;
      return {
        buffer: Buffer.from(bytes),
        contentType: res.ContentType,
      };
    } catch {
      return null;
    }
  }

  async list(prefix: string): Promise<StorageEntry[]> {
    const out: StorageEntry[] = [];
    let token: string | undefined;
    do {
      const res = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const obj of res.Contents ?? []) {
        if (!obj.Key || obj.Key.endsWith('/')) continue;
        out.push({ key: obj.Key, url: this.url(obj.Key) });
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return out;
  }

  async rename(fromKey: string, toKey: string) {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: toKey,
        CopySource: `/${this.bucket}/${fromKey}`,
      }),
    );
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: fromKey }),
    );
  }

  url(key: string) {
    // Always expose the application media proxy, never the bucket URL. This
    // keeps cloud storage private and lets hotlink/headers apply to every driver.
    return `${publicUploadsBase()}/${key}`;
  }
}
