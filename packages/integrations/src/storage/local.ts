import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { assertSafeKey, ObjectStorage, StoredObject } from './storage';

/**
 * Development/demo driver: files on local disk, served by the API at
 * `GET /files/<key>?exp=<unix>&sig=<hmac>` (see apps/api FilesController).
 */
export class LocalStorage implements ObjectStorage {
  constructor(
    private readonly dir: string,
    private readonly publicBaseUrl: string,
    private readonly secret: string,
    private readonly defaultTtl = 3600,
  ) {}

  private file(key: string) {
    assertSafeKey(key);
    return path.join(path.resolve(this.dir), key);
  }

  async put(key: string, body: Buffer, _contentType: string): Promise<StoredObject> {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`;
    await writeFile(tmp, body);
    await rename(tmp, f); // atomic: a re-run overwrites the same key, never duplicates
    return { key, bytes: body.length };
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.file(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.file(key));
      return true;
    } catch {
      return false;
    }
  }

  sign(key: string, exp: number): string {
    return createHmac('sha256', this.secret).update(`${key}\n${exp}`).digest('hex');
  }

  async signedUrl(key: string, ttlSeconds = this.defaultTtl): Promise<string> {
    assertSafeKey(key);
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    return `${this.publicBaseUrl.replace(/\/$/, '')}/files/${key}?exp=${exp}&sig=${this.sign(key, exp)}`;
  }

  verify(key: string, exp: string | undefined, sig: string | undefined): boolean {
    if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
    const a = Buffer.from(this.sign(key, Number(exp)));
    const b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
