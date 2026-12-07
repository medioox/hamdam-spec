import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { loadConfig } from '@hamdam/config';
import type { ObjectStorage } from '@hamdam/integrations';
import { createApp } from '../src/bootstrap';
import { STORAGE } from '../src/infra.module';

describe('signed downloads (Part 2.6)', () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let storage: ObjectStorage;
  beforeAll(async () => {
    app = await createApp(loadConfig());
    await app.init();
    storage = app.get(STORAGE);
    await storage.put('packages/t/v1/x.png', Buffer.from('PNGDATA'), 'image/png');
  });
  afterAll(() => app.close());

  it('downloads with a valid signed URL', async () => {
    const u = new URL(await storage.signedUrl('packages/t/v1/x.png', 60));
    const res = await request(app.getHttpServer())
      .get(u.pathname + u.search)
      .expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.body.toString()).toBe('PNGDATA');
  });

  it('rejects tampered or unsigned URLs', async () => {
    const u = new URL(await storage.signedUrl('packages/t/v1/x.png', 60));
    await request(app.getHttpServer()).get(u.pathname).expect(403);
    await request(app.getHttpServer())
      .get(u.pathname + u.search.replace(/sig=[0-9a-f]+/, 'sig=' + 'ab'.repeat(32)))
      .expect(403);
  });
});
