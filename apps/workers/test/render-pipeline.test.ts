import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { packagePayloadSchema } from '@hamdam/contracts';
import { enqueueStep, PackagesService } from '@hamdam/core';
import { jobKey } from '@hamdam/queue';
import { PNG } from 'pngjs';
import single from '../../../assets/samples/package-single.json';
import short from '../../../assets/samples/package-short.json';
import { prisma, resetDb } from '../../../test/db';
import { createHarness } from '../../../test/harness';

describe('render pipeline (Phase 2, integration)', () => {
  const h = createHarness();
  beforeAll(() => h.reset());
  beforeEach(async () => {
    await resetDb();
    await h.reset();
  });
  afterAll(() => h.close());

  async function ingest(p: unknown) {
    const r = await new PackagesService(prisma).ingest(packagePayloadSchema.parse(p));
    await enqueueStep(h.ctx.queues, h.ctx.runner, r.versionId, 'content');
    return r;
  }

  it('single news → cover 1080×1350 + story 1080×1920 PNGs, stored and recorded', async () => {
    const r = await ingest(single);
    expect(await h.drain()).toEqual({});
    const v = await prisma.packageVersion.findUniqueOrThrow({
      where: { id: r.versionId },
      include: { assets: true },
    });
    expect(v.status).toBe('pending_review'); // rendered → preview sent (Phase 3)
    expect(v.assets.map((a) => `${a.kind}:${a.format}:${a.width}x${a.height}`).sort()).toEqual([
      'cover:portrait:1080x1350',
      'single:story:1080x1920',
    ]);
    for (const a of v.assets) {
      const png = PNG.sync.read(await h.ctx.storage.get(a.storageKey)); // bytes are in storage, not DB
      expect([png.width, png.height]).toEqual([a.width, a.height]);
    }
  });

  it('short news → each card as story and square', async () => {
    const r = await ingest(short);
    expect(await h.drain()).toEqual({});
    const assets = await prisma.asset.findMany({ where: { versionId: r.versionId } });
    expect(assets).toHaveLength(short.cards.length * 2);
    expect(new Set(assets.map((a) => a.format))).toEqual(new Set(['story', 'square']));
  });

  it('re-running successful jobs does no extra work (idempotent)', async () => {
    const r = await ingest(short);
    await h.drain();
    const before = await prisma.asset.findMany({
      where: { versionId: r.versionId },
      orderBy: { storageKey: 'asc' },
    });
    await enqueueStep(h.ctx.queues, h.ctx.runner, r.versionId, 'content');
    await enqueueStep(h.ctx.queues, h.ctx.runner, r.versionId, 'render', 'story');
    let renders = 0;
    const orig = h.ctx.renderer.render.bind(h.ctx.renderer);
    h.ctx.renderer = { render: (q) => (renders++, orig(q)) };
    await h.drain();
    h.ctx.renderer = { render: orig };
    expect(renders).toBe(0);
    const after = await prisma.asset.findMany({
      where: { versionId: r.versionId },
      orderBy: { storageKey: 'asc' },
    });
    expect(after).toEqual(before);
    const job = await prisma.job.findUniqueOrThrow({
      where: { idempotencyKey: jobKey(r.versionId, 'render', 'story') },
    });
    expect(job.attempts).toBe(1);
  });

  it('retries only the failed step and keeps earlier outputs', async () => {
    const r = await ingest(short);
    const orig = h.ctx.renderer.render.bind(h.ctx.renderer);
    let calls = 0;
    // square fails once after rendering its first card
    h.ctx.renderer = {
      render: async (q) => {
        if (q.format === 'square' && ++calls === 2) throw new Error('chromium crashed');
        return orig(q);
      },
    };
    const errors = await h.drain();
    expect(Object.keys(errors)).toEqual([jobKey(r.versionId, 'render', 'square')]);
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: r.versionId } })).status,
    ).toBe('rendering');
    const squaresBefore = await prisma.asset.count({
      where: { versionId: r.versionId, format: 'square' },
    });
    expect(squaresBefore).toBe(1);

    let rerenders = 0;
    h.ctx.renderer = { render: (q) => (rerenders++, orig(q)) };
    await enqueueStep(h.ctx.queues, h.ctx.runner, r.versionId, 'render', 'square');
    expect(await h.drain()).toEqual({});
    h.ctx.renderer = { render: orig };
    expect(rerenders).toBe(short.cards.length - 1); // only missing cards, story untouched
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: r.versionId } })).status,
    ).toBe('pending_review');
  });

  it('stops with CONTENT_MISMATCH when a template alters one character (Part 1.5)', async () => {
    const r = await ingest(short);
    const orig = h.ctx.renderer.render.bind(h.ctx.renderer);
    h.ctx.renderer = {
      render: (q) => {
        const f = { ...q.fields };
        if (f['cards.0.fr']) f['cards.0.fr'] = f['cards.0.fr'].replace('Hérat', 'Herat'); // buggy template
        return orig({ ...q, fields: f });
      },
    };
    const errors = await h.drain();
    h.ctx.renderer = { render: orig };
    const err = Object.values(errors)[0] as Error & { code?: string };
    expect(err.code).toBe('CONTENT_MISMATCH');
    const v = await prisma.packageVersion.findUniqueOrThrow({ where: { id: r.versionId } });
    expect(v.status).toBe('failed');
    const dead = await prisma.job.findMany({ where: { versionId: r.versionId, status: 'dead' } });
    expect(dead.length).toBeGreaterThan(0);
  });

  it('marks text overflow on the cover as a permanent failure (back to editor)', async () => {
    const p = structuredClone(single);
    p.content.fa.subtitle = 'این زیرعنوان بسیار طولانی است و در کاور جا نمی‌شود '.repeat(3);
    p.content.fr.subtitle =
      'Un sous-titre beaucoup trop long pour la couverture principale du post. '.repeat(2);
    p.content.fa.title =
      'نمایشگاه کتاب کابل با حضور ۱۲۰ ناشر داخلی و خارجی امروز در شهر کابل گشایش یافت';
    const r = await ingest(p);
    const errors = await h.drain();
    expect(Object.values(errors).map((e) => (e as { code?: string }).code)).toContain(
      'TEXT_OVERFLOW',
    );
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: r.versionId } })).status,
    ).toBe('failed');
  });
});
