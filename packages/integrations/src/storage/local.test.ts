import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalStorage } from './local';

describe('LocalStorage', () => {
  const s = new LocalStorage(mkdtempSync(path.join(tmpdir(), 'hs-')), 'http://x', 's'.repeat(32));

  it('stores, reads and overwrites by key (no duplicates)', async () => {
    await s.put('a/b.png', Buffer.from('1'), 'image/png');
    await s.put('a/b.png', Buffer.from('22'), 'image/png');
    expect((await s.get('a/b.png')).toString()).toBe('22');
    expect(await s.exists('a/b.png')).toBe(true);
  });

  it('issues signed URLs that verify and expire', async () => {
    const u = new URL(await s.signedUrl('a/b.png', 60));
    expect(s.verify('a/b.png', u.searchParams.get('exp')!, u.searchParams.get('sig')!)).toBe(true);
    expect(s.verify('a/c.png', u.searchParams.get('exp')!, u.searchParams.get('sig')!)).toBe(false);
    const past = String(Math.floor(Date.now() / 1000) - 1);
    expect(s.verify('a/b.png', past, s.sign('a/b.png', Number(past)))).toBe(false);
  });

  it('rejects path traversal', async () => {
    await expect(s.put('../etc/x', Buffer.from(''), 'x')).rejects.toThrow(/unsafe/);
  });
});
