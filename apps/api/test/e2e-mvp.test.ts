import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { loadConfig } from '@hamdam/config';
import { composeCaption, packagePayloadSchema } from '@hamdam/contracts';
import { callbackData, enqueueStep } from '@hamdam/core';
import { MockMetaClient } from '@hamdam/integrations';
import { Writable } from 'node:stream';
import single from '../../../assets/samples/package-single.json';
import short from '../../../assets/samples/package-short.json';
import { createApp } from '../src/bootstrap';
import { signed } from './helpers';
import { prisma, resetDb } from '../../../test/db';
import { createHarness } from '../../../test/harness';

/**
 * Part 3.6 — MVP scenario with Telegram and Meta mocked:
 * ingest → validate → render → Telegram preview → approve → publish.
 */
describe('MVP end-to-end (mocked Telegram + Meta)', () => {
  const cfg = loadConfig();
  const h = createHarness();
  let app: Awaited<ReturnType<typeof createApp>>;
  const api = () => request(app.getHttpServer());
  const admin = (r: request.Test) => r.set('x-admin-key', cfg.ADMIN_API_KEY);
  const chat = cfg.TELEGRAM_REVIEW_CHAT_ID;
  const EDITOR = Number(cfg.TELEGRAM_EDITOR_USER_IDS[0]);
  const IG = '17841400000000001';
  const TOKEN = 'mock-EAAB-super-secret-token';

  beforeAll(async () => {
    app = await createApp(cfg);
    await app.init();
  });
  beforeEach(async () => {
    await resetDb();
    await h.reset();
    await admin(api().post('/social-accounts'))
      .send({ page: 'hamdam-af', ig_user_id: IG, access_token: TOKEN })
      .expect(201);
  });
  afterAll(async () => {
    await app.close();
    await h.close();
  });

  const press = (code: 'a' | 'r' | 'h' | 'c', versionId: string, userId = EDITOR) =>
    api()
      .post('/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', cfg.TELEGRAM_WEBHOOK_SECRET)
      .send({
        update_id: 1,
        callback_query: {
          id: `cb${Math.random()}`,
          from: { id: userId, username: 'editor' },
          message: { message_id: 1, chat: { id: chat } },
          data: callbackData(code, versionId),
        },
      })
      .expect(200);

  async function ingestAndRender(pkg: unknown) {
    const res = await signed(api().post('/packages'), pkg).expect(201);
    expect(await h.drain()).toEqual({});
    return res.body.version_id as string;
  }

  it('runs the whole chain for a short news carousel', async () => {
    const versionId = await ingestAndRender(short);
    // 3.1 preview in Telegram: square album with caption, story album, review card with 4 buttons
    const msgs = await h.telegram.messages(chat);
    const photos = msgs.filter((m) => m.kind === 'photo');
    expect(photos).toHaveLength(short.cards.length * 2);
    const caption = composeCaption(packagePayloadSchema.parse(short));
    expect(photos[0]!.text).toBe(caption);
    const card = msgs.find((m) => m.keyboard?.length)!;
    expect(card.keyboard!.flat().map((b) => b.text)).toEqual([
      '✅ تأیید انتشار',
      '❌ رد',
      '⏸ نگه‌داشتن',
      '💬 ثبت نظر',
    ]);
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe('pending_review');

    // 3.2 approve → publish
    await press('a', versionId);
    expect(await h.drain()).toEqual({});
    const v = await prisma.packageVersion.findUniqueOrThrow({
      where: { id: versionId },
      include: { publications: true, approvals: true },
    });
    expect(v.status).toBe('published');
    const pub = v.publications[0]!;
    expect(pub.postId).toBeTruthy();
    expect(pub.permalink).toContain(`/demo/instagram/p/${pub.postId}`);
    expect(v.approvals.map((a) => a.kind).sort()).toEqual(['editorial', 'publish']);

    // §1.4: the published text equals the approved text character by character
    const feed = await h.meta.feed(IG);
    expect(feed).toHaveLength(1);
    expect(feed[0]!.caption).toBe(caption);
    expect(feed[0]!.media_type).toBe('CAROUSEL_ALBUM');
    expect(feed[0]!.images).toHaveLength(short.cards.length);

    // editor is told it is live
    expect((await h.telegram.messages(chat)).some((m) => m.text?.startsWith('📣 منتشر شد'))).toBe(
      true,
    );
  });

  it('publishes a single news cover as one image post', async () => {
    const versionId = await ingestAndRender(single);
    await press('a', versionId);
    await h.drain();
    const feed = await h.meta.feed(IG);
    expect(feed[0]).toMatchObject({
      media_type: 'IMAGE',
      caption: composeCaption(packagePayloadSchema.parse(single)),
    });
  });

  it('a second click on «تأیید» creates no new publish job; re-running the job creates no second post', async () => {
    const versionId = await ingestAndRender(short);
    await press('a', versionId);
    const second = await press('a', versionId);
    expect(second.body.accepted).toBe(false);
    expect(await h.ctx.queues.publish.count()).toBe(1);
    await h.drain();
    // re-run the same job explicitly
    await enqueueStep(h.ctx.queues, h.ctx.runner, versionId, 'publish', 'instagram');
    await h.drain();
    expect(await h.meta.feed(IG)).toHaveLength(1);
    expect(
      await prisma.reviewAction.count({ where: { versionId, action: 'approve', accepted: true } }),
    ).toBe(1);
  });

  it('reject and hold follow the state machine; unauthorized users are refused', async () => {
    const versionId = await ingestAndRender(single);
    const stranger = await press('a', versionId, 999);
    expect(stranger.body.accepted).toBe(false);
    await press('h', versionId);
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe('held');
    await press('r', versionId);
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe('rejected');
    const late = await press('a', versionId);
    expect(late.body.accepted).toBe(false);
    expect(await h.ctx.queues.publish.count()).toBe(0);
  });

  it('records editor comments via force-reply', async () => {
    const versionId = await ingestAndRender(single);
    await press('c', versionId);
    const prompt = (await h.telegram.messages(chat)).find((m) => m.force_reply)!;
    await api()
      .post('/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', cfg.TELEGRAM_WEBHOOK_SECRET)
      .send({
        message: {
          message_id: 999,
          from: { id: EDITOR },
          chat: { id: chat },
          text: 'عکس بهتری بگذارید',
          reply_to_message: { message_id: prompt.message_id },
        },
      })
      .expect(200);
    const c = await prisma.reviewAction.findFirstOrThrow({
      where: { versionId, action: 'comment' },
    });
    expect(c.note).toBe('عکس بهتری بگذارید');
  });

  it('rejects webhook calls without the secret', async () => {
    await api().post('/telegram/webhook').send({}).expect(401);
  });

  // ── Part 3.4: crash after Meta accepted publish but before post_id was saved ──
  it('reconciles with Meta instead of publishing again after a crash', async () => {
    const versionId = await ingestAndRender(short);
    await MockMetaClient.injectFault(h.redis, 'crash_after_publish');
    await press('a', versionId);
    const errors = await h.drain();
    expect(Object.keys(errors)).toHaveLength(1);
    const pub = await prisma.publication.findFirstOrThrow({ where: { versionId } });
    expect(pub).toMatchObject({ status: 'publish_requested', postId: null });
    expect(pub.creationId).toBeTruthy(); // saved before publish

    await enqueueStep(h.ctx.queues, h.ctx.runner, versionId, 'publish', 'instagram'); // BullMQ retry
    expect(await h.drain()).toEqual({});
    expect(await h.meta.feed(IG)).toHaveLength(1);
    expect(Number(await h.redis.get('mock:meta:calls:publish'))).toBe(1);
    const done = await prisma.publication.findFirstOrThrow({ where: { versionId } });
    expect(done.postId).toBe((await h.meta.feed(IG))[0]!.id);
    expect(
      await prisma.publishAttempt.count({ where: { publicationId: done.id, step: 'reconcile' } }),
    ).toBeGreaterThan(0);
  });

  // ── Part 3.5: transient vs permanent errors ──
  it('retries a Meta 500 and then publishes', async () => {
    const versionId = await ingestAndRender(single);
    await MockMetaClient.injectFault(h.redis, 'http500');
    await press('a', versionId);
    const errors = await h.drain();
    expect(Object.values(errors)[0]!.name).not.toBe('PermanentError');
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe('publishing');
    await enqueueStep(h.ctx.queues, h.ctx.runner, versionId, 'publish', 'instagram');
    expect(await h.drain()).toEqual({});
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe('published');
    const attempts = await prisma.publishAttempt.findMany({
      where: { outcome: 'transient_error' },
    });
    expect(attempts[0]).toMatchObject({ step: 'publish', httpStatus: 500, errorCode: 2 });
  });

  it('stops on an expired token, marks the account and alerts the editor', async () => {
    const versionId = await ingestAndRender(single);
    await MockMetaClient.injectFault(h.redis, 'token_expired');
    await press('a', versionId);
    const errors = await h.drain();
    expect((Object.values(errors)[0] as { code?: string }).code).toBe('TOKEN_INVALID');
    expect(
      (await prisma.packageVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe('failed');
    expect((await prisma.socialAccount.findFirstOrThrow()).status).toBe('token_invalid');
    expect(
      (await prisma.job.findFirstOrThrow({ where: { versionId, step: 'publish' } })).status,
    ).toBe('dead');
    expect((await h.telegram.messages(chat)).some((m) => m.text?.includes('TOKEN_INVALID'))).toBe(
      true,
    );
    expect(await h.meta.feed(IG)).toHaveLength(0);
    const attempt = await prisma.publishAttempt.findFirstOrThrow({
      where: { outcome: 'permanent_error' },
    });
    expect(attempt).toMatchObject({ errorCode: 190 });
  });

  // ── Part 3.3: the token is never visible ──
  it('never exposes the token in API responses, DB plaintext or logs', async () => {
    const list = await admin(api().get('/social-accounts')).expect(200);
    expect(JSON.stringify(list.body)).not.toContain('EAAB');
    expect(list.body[0]).toMatchObject({ igUserId: IG, username: 'hamdam.demo', status: 'active' });
    const row = await prisma.socialAccount.findFirstOrThrow();
    expect(row.accessTokenEnc).not.toContain('EAAB');

    const lines: string[] = [];
    const { createLogger } = await import('@hamdam/logger');
    h.ctx.log = createLogger('t', {
      level: 'debug',
      destination: new Writable({ write: (c, _e, cb) => (lines.push(String(c)), cb()) }),
    });
    const versionId = await ingestAndRender(single);
    await MockMetaClient.injectFault(h.redis, 'http500');
    await press('a', versionId);
    await h.drain();
    const attempts = await prisma.publishAttempt.findMany();
    expect(JSON.stringify(attempts) + lines.join('')).not.toContain('EAAB');
  });

  it('refuses a bad token when connecting the account', async () => {
    const res = await admin(api().post('/social-accounts'))
      .send({ page: 'hamdam-af', ig_user_id: IG, access_token: 'EAAB-wrong-token' })
      .expect(422);
    expect(res.body.error.code).toBe('META_VERIFY_FAILED');
    expect(JSON.stringify(res.body)).not.toContain('EAAB-wrong');
  });

  it('alerts the editor when the cover text does not fit (render failure)', async () => {
    const p = structuredClone(single);
    p.content.fa.title =
      'نمایشگاه کتاب کابل با حضور ۱۲۰ ناشر داخلی و خارجی امروز در شهر کابل گشایش یافت';
    p.content.fa.subtitle = 'این زیرعنوان بسیار طولانی است و در کاور جا نمی‌شود '.repeat(3);
    p.content.fr.subtitle =
      'Un sous-titre beaucoup trop long pour la couverture principale du post. '.repeat(2);
    await signed(api().post('/packages'), p).expect(201);
    await h.drain();
    expect((await h.telegram.messages(chat)).some((m) => m.text?.includes('TEXT_OVERFLOW'))).toBe(
      true,
    );
  });
});
