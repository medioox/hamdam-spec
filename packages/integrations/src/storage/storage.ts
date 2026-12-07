export interface StoredObject {
  key: string;
  bytes: number;
}

/** Part 2.6: file bytes live here; the database stores only key/type/size/hash. */
export interface ObjectStorage {
  put(key: string, body: Buffer, contentType: string): Promise<StoredObject>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Time-limited URL usable by Telegram/Meta to download the file. */
  signedUrl(key: string, ttlSeconds?: number): Promise<string>;
}

export const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,255}$/;

export function assertSafeKey(key: string): void {
  if (!SAFE_KEY.test(key) || key.includes('..') || key.includes('//'))
    throw new Error(`unsafe storage key: ${key}`);
}
