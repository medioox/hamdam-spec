import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AppConfig } from '@hamdam/config';
import { signBody } from '@hamdam/contracts';
import { ReviewService, SocialAccountsService } from '@hamdam/core';
import type { PrismaClient } from '@hamdam/db';
import { seedPilot } from '@hamdam/db';
import {
  MetaClient,
  MetaFault,
  MockMetaClient,
  MockTelegramClient,
  ObjectStorage,
  TelegramClient,
} from '@hamdam/integrations';
import type { Queues } from '@hamdam/queue';
import type { Redis } from 'ioredis';
import { ApiError } from '../common/errors';
import { CONFIG, META, PRISMA, QUEUES, REDIS, STORAGE, TELEGRAM } from '../infra.module';

export const DEMO_IG_USER = '17841400000000001';
const DEMO_TOKEN = 'mock-demo-access-token';
const ROOT = path.resolve(__dirname, '../../../..'); // repo root from apps/api/{src,dist}/demo
const PUBLIC = path.resolve(__dirname, '../../public');

type Sample = 'single' | 'short';

/**
 * Presentation demo (DEMO_MODE only — refused in production by config validation).
 * The page drives the REAL pipeline: packages go through the signed POST /packages,
 * workers render and publish, and the mock Telegram/Instagram show what editors would see.
 */
@Controller('demo')
export class DemoController {
  private last?: { sample: Sample; body: Record<string, unknown> };

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(PRISMA) private readonly db: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
    @Inject(TELEGRAM) private readonly telegram: TelegramClient,
    @Inject(META) private readonly meta: MetaClient,
    @Inject(QUEUES) private readonly queues: Queues,
    private readonly accounts: SocialAccountsService,
    private readonly review: ReviewService,
  ) {}

  @Get()
  page(@Res() res: Response) {
    res.type('html').send(readFileSync(path.join(PUBLIC, 'demo.html'), 'utf8'));
  }

  @Get('samples/:file')
  sample(@Param('file') file: string, @Res() res: Response) {
    if (!/^[a-z0-9-]+\.(jpg|json)$/.test(file)) throw new NotFoundException();
    const f = path.join(ROOT, 'assets/samples', file);
    if (!existsSync(f)) throw new NotFoundException();
    res.sendFile(f);
  }

  @Get('fonts/:file')
  font(@Param('file') file: string, @Res() res: Response) {
    if (!/^Vazirmatn-[A-Za-z]+\.woff2$/.test(file)) throw new NotFoundException();
    res.setHeader('cache-control', 'public, max-age=86400');
    res.sendFile(path.join(ROOT, 'assets/fonts', file));
  }

  @Get('instagram/p/:id')
  permalink(@Param('id') id: string, @Res() res: Response) {
    res.redirect(`/demo#post=${encodeURIComponent(id)}`);
  }

  /** Seed pilot page and connect the mock Instagram account through the real service. */
  @Post('setup')
  async setup() {
    await seedPilot(this.db);
    await this.redis.set(`mock:meta:username:${DEMO_IG_USER}`, 'hamdam.af');
    return this.accounts.connect({
      page: 'hamdam-af',
      igUserId: DEMO_IG_USER,
      accessToken: DEMO_TOKEN,
    });
  }

  @Post('reset')
  async reset() {
    for (const q of Object.values(this.queues)) await q.obliterate({ force: true });
    const keys = [...(await this.redis.keys('mock:*')), ...(await this.redis.keys('review:*'))];
    if (keys.length) await this.redis.del(...keys);
    await this.db.$executeRawUnsafe(
      `TRUNCATE publish_attempts, publications, review_actions, telegram_messages, assets, jobs, approvals,
       content_cards, audit_logs, news_sources, social_accounts CASCADE`,
    );
    await this.db.$executeRawUnsafe(`UPDATE content_packages SET current_version_id = NULL`);
    await this.db.$executeRawUnsafe(`TRUNCATE package_versions, content_packages CASCADE`);
    this.last = undefined;
    return this.setup();
  }

  /**
   * Send a sample package to POST /packages exactly like the newsroom would (HMAC-signed HTTP).
   * mode: fresh = new package · same = resend the last body (idempotency) · edit = change the title (new version)
   *       · invalid = French version empty (validation)
   */
  @Post('send')
  async send(@Body() body: { sample?: Sample; mode?: 'fresh' | 'same' | 'edit' | 'invalid' }) {
    const sample: Sample = body.sample === 'single' ? 'single' : 'short';
    const mode = body.mode ?? 'fresh';
    let pkg: Record<string, unknown>;
    if ((mode === 'same' || mode === 'edit') && this.last) {
      pkg = structuredClone(this.last.body);
      if (mode === 'edit') {
        const c = pkg.content as { fa: { title: string }; fr: { title: string } };
        c.fa.title = c.fa.title.endsWith('(به‌روزرسانی)')
          ? c.fa.title
          : `${c.fa.title} (به‌روزرسانی)`;
        c.fr.title = c.fr.title.endsWith('(mise à jour)')
          ? c.fr.title
          : `${c.fr.title} (mise à jour)`;
      }
    } else {
      pkg = JSON.parse(
        readFileSync(path.join(ROOT, `assets/samples/package-${sample}.json`), 'utf8'),
      );
      const n = Date.now().toString(36);
      pkg.external_id = `${pkg.external_id as string}-${n}`;
      pkg.slug = `${pkg.slug as string}-${n}`;
      pkg.images = ((pkg.images ?? []) as Array<{ url: string; credit?: string }>).map((i) => ({
        ...i,
        url: i.url.replace('http://localhost:3000', `http://127.0.0.1:${this.config.PORT}`),
      }));
      if (mode === 'invalid') {
        (pkg.content as { fr: { title: string; caption: string } }).fr = {
          title: '',
          caption: '',
        } as never;
        const cards = pkg.cards as Array<{ fa: string; fr: string }> | undefined;
        if (cards?.[0]) cards[0].fa = 'ب'.repeat(300);
      }
    }
    if (mode !== 'invalid') this.last = { sample, body: pkg };

    const raw = JSON.stringify(pkg);
    const ts = Math.floor(Date.now() / 1000);
    const res = await fetch(`http://127.0.0.1:${this.config.PORT}/packages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hamdam-timestamp': String(ts),
        'x-hamdam-signature': signBody(this.config.INGEST_HMAC_SECRET, ts, raw),
      },
      body: raw,
    });
    return {
      request: { mode, sample, external_id: pkg.external_id },
      status: res.status,
      body: await res.json(),
    };
  }

  /** Inline-button press from the mock chat → the same handler as the real webhook. */
  @Post('telegram/press')
  async press(@Body() b: { message_id: number; data: string }) {
    const editor = Number(this.config.TELEGRAM_EDITOR_USER_IDS[0] ?? 0);
    const r = await this.review.handleUpdate({
      callback_query: {
        id: `demo-${Date.now()}`,
        from: { id: editor, username: 'demo_editor', first_name: 'سردبیر' },
        message: { message_id: b.message_id, chat: { id: this.config.TELEGRAM_REVIEW_CHAT_ID } },
        data: b.data,
      },
    });
    return r;
  }

  @Post('telegram/reply')
  async reply(@Body() b: { reply_to: number; text: string }) {
    const tg = this.mockTelegram();
    if (!tg)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'NOT_MOCK',
        'demo chat needs TELEGRAM_DRIVER=mock',
      );
    const editor = Number(this.config.TELEGRAM_EDITOR_USER_IDS[0] ?? 0);
    const id = await tg.recordUserMessage(
      this.config.TELEGRAM_REVIEW_CHAT_ID,
      b.text,
      'سردبیر',
      b.reply_to,
    );
    return this.review.handleUpdate({
      message: {
        message_id: id,
        from: { id: editor, username: 'demo_editor' },
        chat: { id: this.config.TELEGRAM_REVIEW_CHAT_ID },
        text: b.text,
        reply_to_message: { message_id: b.reply_to },
      },
    });
  }

  @Post('fault')
  async fault(@Body() b: { kind: MetaFault }) {
    if (!['http500', 'token_expired', 'crash_after_publish', 'rate_limit'].includes(b.kind)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'BAD_FAULT', 'unknown fault');
    }
    await MockMetaClient.injectFault(this.redis, b.kind);
    return { queued: b.kind };
  }

  /** Reconnect the demo account after a simulated token expiry. */
  @Post('reconnect')
  reconnect() {
    return this.setup();
  }

  @Get('state')
  async state() {
    const tg = this.mockTelegram();
    const meta = this.meta instanceof MockMetaClient ? this.meta : undefined;
    const sign = (k: string) => this.storage.signedUrl(k, 3600);

    const versions = await this.db.packageVersion.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: {
        package: true,
        assets: { orderBy: [{ format: 'asc' }, { index: 'asc' }] },
        jobs: { orderBy: { queuedAt: 'asc' } },
        publications: { include: { attempts: { orderBy: { createdAt: 'asc' } } } },
        reviews: { orderBy: { createdAt: 'asc' } },
      },
    });
    const packages = await Promise.all(
      versions.map(async (v) => {
        const p = v.payload as {
          content: { fa: { title: string }; fr: { title: string } };
          type: string;
          external_id: string;
        };
        return {
          versionId: v.id,
          packageId: v.packageId,
          externalId: p.external_id,
          version: v.version,
          type: v.package.type,
          title: p.content.fa.title,
          titleFr: p.content.fr.title,
          status: v.status,
          contentHash: v.contentHash,
          createdAt: v.createdAt,
          jobs: v.jobs.map((j) => ({
            key: j.idempotencyKey,
            step: j.step,
            format: j.format,
            status: j.status,
            attempts: j.attempts,
            error: j.lastError,
          })),
          assets: await Promise.all(
            v.assets.map(async (a) => ({
              kind: a.kind,
              format: a.format,
              index: a.index,
              width: a.width,
              height: a.height,
              bytes: a.bytes,
              sha256: a.sha256,
              url: await sign(a.storageKey),
            })),
          ),
          publication: v.publications[0]
            ? {
                status: v.publications[0].status,
                creationId: v.publications[0].creationId,
                postId: v.publications[0].postId,
                permalink: v.publications[0].permalink,
                attempts: v.publications[0].attempts.map((a) => ({
                  step: a.step,
                  outcome: a.outcome,
                  httpStatus: a.httpStatus,
                  errorCode: a.errorCode,
                  message: a.message,
                })),
              }
            : null,
          reviews: v.reviews.map((r) => ({
            action: r.action,
            accepted: r.accepted,
            note: r.note,
            at: r.createdAt,
          })),
        };
      }),
    );

    const chat = tg
      ? await Promise.all(
          (await tg.messages(this.config.TELEGRAM_REVIEW_CHAT_ID)).map(async (m) => ({
            ...m,
            photoUrl: m.photo ? await sign(m.photo) : undefined,
          })),
        )
      : [];
    const account = await this.db.socialAccount.findFirst({ where: { igUserId: DEMO_IG_USER } });
    return {
      packages,
      telegram: { chat, lastAnswer: await this.redis.get('mock:telegram:last-answer') },
      instagram: {
        account: account ? { username: account.username, status: account.status } : null,
        feed: meta ? await meta.feed(DEMO_IG_USER) : [],
      },
      faults: (await this.redis.lrange('mock:meta:faults', 0, -1)).map(
        (f) => JSON.parse(f).fault as string,
      ),
      queues: Object.fromEntries(
        await Promise.all(
          Object.entries(this.queues).map(async ([n, q]) => [
            n,
            await q.getJobCounts('waiting', 'active', 'delayed', 'failed'),
          ]),
        ),
      ),
    };
  }

  private mockTelegram(): MockTelegramClient | undefined {
    return this.telegram instanceof MockTelegramClient ? this.telegram : undefined;
  }
}
