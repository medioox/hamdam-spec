import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { loadConfig } from '@hamdam/config';
import single from '../../../assets/samples/package-single.json';
import short from '../../../assets/samples/package-short.json';
import { createApp } from '../src/bootstrap';
import { prisma, resetDb, signed } from './helpers';

describe('POST /packages (Parts 1.2–1.4, integration)', () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  const post = () => request(app.getHttpServer()).post('/packages');

  beforeAll(async () => {
    app = await createApp(loadConfig());
    await app.init();
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('rejects requests without a valid signature with 401', async () => {
    await post().send(single).expect(401);
    const res = await signed(post(), single, {
      secret: 'wrong-secret-wrong-secret-wrong-secret',
    }).expect(401);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    const stale = Math.floor(Date.now() / 1000) - 3600;
    await signed(post(), single, { ts: stale }).expect(401);
    expect(await prisma.contentPackage.count()).toBe(0);
  });

  it('creates a package with version 1 and editorial approval', async () => {
    const res = await signed(post(), single).expect(201);
    expect(res.body).toMatchObject({ version: 1, status: 'validated', duplicate: false });
    const approval = await prisma.approval.findFirstOrThrow({
      where: { versionId: res.body.version_id },
    });
    expect(approval).toMatchObject({
      kind: 'editorial',
      editorId: 'editor-zahra',
      contentHash: res.body.content_hash,
    });
    expect(await prisma.auditLog.count({ where: { entityId: res.body.version_id } })).toBe(1);
  });

  it('returns the same package for a repeated external_id and does not create a second one', async () => {
    const a = await signed(post(), single).expect(201);
    const b = await signed(post(), single).expect(200);
    expect(b.body).toMatchObject({
      package_id: a.body.package_id,
      version_id: a.body.version_id,
      duplicate: true,
    });
    expect(await prisma.contentPackage.count()).toBe(1);
    expect(await prisma.packageVersion.count()).toBe(1);
  });

  it('handles concurrent identical requests idempotently', async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => signed(post(), short)));
    expect(new Set(results.map((r) => r.body.version_id)).size).toBe(1);
    expect(await prisma.packageVersion.count()).toBe(1);
  });

  it('creates a new version on change and keeps the old one intact', async () => {
    const v1 = await signed(post(), single).expect(201);
    const changed = structuredClone(single);
    changed.content.fa.title = 'نمایشگاه کتاب کابل با حضور ۱۲۵ ناشر گشایش یافت';
    const v2 = await signed(post(), changed).expect(201);
    expect(v2.body.version).toBe(2);
    const old = await prisma.packageVersion.findUniqueOrThrow({
      where: { id: v1.body.version_id },
    });
    expect(old.status).toBe('superseded');
    expect((old.payload as typeof single).content.fa.title).toBe(single.content.fa.title);
    expect(old.contentHash).toBe(v1.body.content_hash);
    const pkg = await prisma.contentPackage.findUniqueOrThrow({
      where: { id: v1.body.package_id },
    });
    expect(pkg.currentVersionId).toBe(v2.body.version_id);
  });

  it('returns 422 with precise errors and stores nothing', async () => {
    const bad = structuredClone(short);
    bad.content.fr.title = '';
    bad.cards[0]!.fr = 'x'.repeat(400);
    const res = await signed(post(), bad).expect(422);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'content.fr.title', code: 'REQUIRED' }),
        expect.objectContaining({
          field: 'cards.0.fr',
          code: 'MAX_LENGTH',
          limit: 320,
          actual: 400,
        }),
      ]),
    );
    expect(await prisma.contentPackage.count()).toBe(0);
  });

  it('enforces unique (page, slug) across packages', async () => {
    await signed(post(), single).expect(201);
    const other = { ...structuredClone(single), external_id: 'another-id' };
    const res = await signed(post(), other).expect(409);
    expect(res.body.error.code).toBe('SLUG_CONFLICT');
  });

  it('rejects unknown pages', async () => {
    const res = await signed(post(), { ...single, page: 'nope' }).expect(422);
    expect(res.body.error.code).toBe('UNKNOWN_PAGE');
  });

  it('exposes package state to admins only', async () => {
    const a = await signed(post(), single).expect(201);
    await request(app.getHttpServer()).get(`/packages/${a.body.package_id}`).expect(401);
    const res = await request(app.getHttpServer())
      .get(`/packages/${a.body.package_id}`)
      .set('x-admin-key', process.env.ADMIN_API_KEY!)
      .expect(200);
    expect(res.body.versions).toHaveLength(1);
  });
});
