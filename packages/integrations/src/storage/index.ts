import type { AppConfig } from '@hamdam/config';
import { LocalStorage } from './local';
import { S3Storage } from './s3';
import type { ObjectStorage } from './storage';

export * from './storage';
export { LocalStorage } from './local';
export { S3Storage } from './s3';

export function createStorage(c: AppConfig): ObjectStorage {
  if (c.STORAGE_DRIVER === 's3') {
    return new S3Storage({
      endpoint: c.S3_ENDPOINT!,
      region: c.S3_REGION,
      bucket: c.S3_BUCKET!,
      accessKeyId: c.S3_ACCESS_KEY_ID!,
      secretAccessKey: c.S3_SECRET_ACCESS_KEY!,
      defaultTtl: c.SIGNED_URL_TTL_SECONDS,
    });
  }
  return new LocalStorage(
    c.STORAGE_LOCAL_DIR,
    c.PUBLIC_BASE_URL,
    c.STORAGE_SIGNING_SECRET,
    c.SIGNED_URL_TTL_SECONDS,
  );
}
