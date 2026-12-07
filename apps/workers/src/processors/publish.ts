import { composeCaption, decomposeCaption, sha256 } from '@hamdam/contracts';
import { enqueueStep, PermanentError, transition } from '@hamdam/core';
import type { Prisma, Publication } from '@hamdam/db';
import { classifyMetaError, isTokenError, MetaApiError } from '@hamdam/integrations';
import { sanitize } from '@hamdam/logger';
import type { Attempt, Processor, WorkerContext } from '../context';
import { feedAssets } from './assets';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Publishing Worker (Parts 3.4–3.5, ADR-003). Never publishes the same version twice:
 * 1. container ids are saved the moment Meta returns them;
 * 2. `publish_requested` is saved BEFORE media_publish is called;
 * 3. a retry that finds `publish_requested` without a post id asks Meta first (reconcile)
 *    and only calls publish again if the container is provably unpublished.
 */
export const publishProcessor: Processor = async (ctx, data, attempt) => {
  try {
    await ctx.runner.run(data, () => publishVersion(ctx, data.versionId, attempt), {
      finalAttempt: attempt.final,
    });
  } catch (e) {
    const permanent =
      e instanceof PermanentError || (e as { code?: string }).code === 'CONTENT_MISMATCH';
    if (permanent || attempt.final) {
      await ctx.db.publication.updateMany({
        where: { versionId: data.versionId, status: { not: 'published' } },
        data: { status: 'failed' },
      });
      const changed = await transition(ctx.db, data.versionId, 'failed', {
        from: ['publishing', 'approved'],
        data: {
          step: 'publish',
          code: (e as { code?: string }).code ?? 'ERROR',
          message: (e as Error).message,
        },
      });
      if (changed) await enqueueStep(ctx.queues, ctx.runner, data.versionId, 'notify', 'failed');
    }
    throw e;
  }
  if (await transition(ctx.db, data.versionId, 'published', { from: ['publishing'] })) {
    await enqueueStep(ctx.queues, ctx.runner, data.versionId, 'notify', 'published');
  }
};

async function publishVersion(ctx: WorkerContext, versionId: string, attempt: Attempt) {
  const approved = await ctx.integrity.load(versionId);
  const v = await ctx.db.packageVersion.findUniqueOrThrow({
    where: { id: versionId },
    include: { assets: true, package: true },
  });
  if (v.status === 'published') return { skipped: 'published' };
  if (!['approved', 'publishing'].includes(v.status))
    throw new PermanentError('NOT_APPROVED', `version is ${v.status}`);
  const publishApproval = await ctx.db.approval.findUnique({
    where: { versionId_kind: { versionId, kind: 'publish' } },
  });
  if (!publishApproval || publishApproval.contentHash !== approved.contentHash) {
    throw new PermanentError(
      'NOT_APPROVED',
      'no publish approval matching the current content hash',
    );
  }
  await transition(ctx.db, versionId, 'publishing', { from: ['approved'] });

  const acc = await ctx.accounts.activeAccountWithToken(v.package.pageId);
  if (!acc)
    throw new PermanentError('NO_ACCOUNT', 'no active Instagram account connected for this page');
  const { account, token } = acc;

  // The caption is exactly the approved text (Part 1.5 check at the publish stage).
  const caption = composeCaption(approved.payload);
  ctx.integrity.assert('publish', approved, decomposeCaption(caption, approved.payload));

  let pub = await ctx.db.publication.upsert({
    where: { versionId_socialAccountId: { versionId, socialAccountId: account.id } },
    create: {
      versionId,
      socialAccountId: account.id,
      status: 'pending',
      captionHash: sha256(caption),
    },
    update: {},
  });
  if (pub.postId) return finalize(ctx, pub, token);

  const jobAttempt =
    (await ctx.db.job.findUnique({ where: { idempotencyKey: `${versionId}.publish.instagram` } }))
      ?.attempts ?? 1;
  const call = async <T>(step: string, fn: () => Promise<T>): Promise<T> => {
    const t = Date.now();
    try {
      const r = await fn();
      await logAttempt(ctx, pub.id, jobAttempt, step, 'ok', Date.now() - t, {
        response: sanitize(r) as Prisma.InputJsonValue,
      });
      return r;
    } catch (e) {
      const kind = classifyMetaError(e);
      const me = e instanceof MetaApiError ? e : undefined;
      await logAttempt(
        ctx,
        pub.id,
        jobAttempt,
        step,
        kind === 'permanent' ? 'permanent_error' : 'transient_error',
        Date.now() - t,
        {
          httpStatus: me?.httpStatus,
          errorCode: me?.code,
          errorSubcode: me?.subcode,
          message: (e as Error).message,
        },
      );
      if (isTokenError(e)) {
        await ctx.accounts.markTokenInvalid(account.id);
        throw new PermanentError('TOKEN_INVALID', (e as Error).message);
      }
      if (kind === 'permanent')
        throw new PermanentError(`META_${me?.code ?? 'ERROR'}`, (e as Error).message, {
          subcode: me?.subcode,
        });
      throw e;
    }
  };
  const save = async (data: Prisma.PublicationUpdateInput) => {
    pub = await ctx.db.publication.update({ where: { id: pub.id }, data });
  };

  // ── Reconcile after a crash between publish and saving the post id ──
  if (pub.status === 'publish_requested' && pub.creationId) {
    const status = await call('reconcile', () =>
      ctx.meta.getContainerStatus(token, pub.creationId!),
    );
    if (status === 'PUBLISHED') {
      const since = (pub.publishRequestedAt?.getTime() ?? 0) - 5 * 60_000;
      const recent = await call('reconcile', () =>
        ctx.meta.listRecentMedia(token, account.igUserId, 25),
      );
      const match = recent.find(
        (m) => m.caption === caption && (!m.timestamp || Date.parse(m.timestamp) >= since),
      );
      if (!match)
        throw new Error(
          'container is PUBLISHED but the media is not listed yet; will retry (never re-publish)',
        );
      await save({ postId: match.id, permalink: match.permalink ?? null });
      return finalize(ctx, pub, token);
    }
    if (status === 'ERROR' || status === 'EXPIRED')
      await save({ creationId: null, childContainerIds: [], status: 'pending' });
    // FINISHED → publish was not applied; safe to call publish again below
  }

  // ── Containers (ids saved immediately) ──
  if (!pub.creationId) {
    const images = feedAssets(v.package.type, v.assets);
    if (!images.length) throw new PermanentError('NO_ASSETS', 'no rendered feed images');
    const ttl = ctx.config.SIGNED_URL_TTL_SECONDS;
    if (images.length === 1) {
      const url = await ctx.storage.signedUrl(images[0]!.storageKey, ttl);
      const id = await call('container', () =>
        ctx.meta.createImageContainer(token, account.igUserId, { imageUrl: url, caption }),
      );
      await save({ creationId: id, status: 'containers_created' });
    } else {
      const children = [...pub.childContainerIds];
      for (let i = children.length; i < images.length; i++) {
        const url = await ctx.storage.signedUrl(images[i]!.storageKey, ttl);
        children.push(
          await call('container', () =>
            ctx.meta.createImageContainer(token, account.igUserId, {
              imageUrl: url,
              isCarouselItem: true,
            }),
          ),
        );
        await save({ childContainerIds: children });
      }
      const id = await call('carousel', () =>
        ctx.meta.createCarouselContainer(token, account.igUserId, { children, caption }),
      );
      await save({ creationId: id, status: 'containers_created' });
    }
  }

  // ── Wait until Meta has processed the container ──
  for (let i = 0; ; i++) {
    const s = await call('status', () => ctx.meta.getContainerStatus(token, pub.creationId!));
    if (s === 'FINISHED') break;
    if (s === 'PUBLISHED') throw new Error('container already published; reconciling on retry');
    if (s === 'ERROR' || s === 'EXPIRED') {
      await save({ creationId: null, childContainerIds: [], status: 'pending' });
      throw new Error(`container ${s}; will be recreated`);
    }
    if (i + 1 >= ctx.config.META_CONTAINER_POLL_MAX) throw new Error('container still IN_PROGRESS');
    await sleep(ctx.config.META_CONTAINER_POLL_INTERVAL_MS);
  }

  // ── Publish: mark intent first, then call, then store the id immediately ──
  await save({ status: 'publish_requested', publishRequestedAt: new Date() });
  const postId = await call('publish', () =>
    ctx.meta.publish(token, account.igUserId, pub.creationId!),
  );
  await save({ postId });
  void attempt;
  return finalize(ctx, pub, token);
}

async function finalize(ctx: WorkerContext, pub: Publication, token: string) {
  let permalink = pub.permalink;
  if (!permalink && pub.postId) {
    permalink =
      (await ctx.meta.getMedia(token, pub.postId).catch(() => ({ permalink: undefined })))
        .permalink ?? null;
  }
  await ctx.db.publication.update({
    where: { id: pub.id },
    data: { status: 'published', permalink, publishedAt: pub.publishedAt ?? new Date() },
  });
  return { postId: pub.postId, permalink };
}

async function logAttempt(
  ctx: WorkerContext,
  publicationId: string,
  jobAttempt: number,
  step: string,
  outcome: string,
  durationMs: number,
  extra: {
    httpStatus?: number;
    errorCode?: number;
    errorSubcode?: number;
    message?: string;
    response?: Prisma.InputJsonValue;
  },
) {
  await ctx.db.publishAttempt.create({
    data: {
      publicationId,
      jobAttempt,
      step,
      outcome,
      durationMs,
      ...extra,
      message: extra.message ? String(sanitize(extra.message)) : undefined,
    },
  });
}
