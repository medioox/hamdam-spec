import { composeCaption, decomposeCaption, VersionStatus } from '@hamdam/contracts';
import { reviewKeyboard, reviewText, transition } from '@hamdam/core';
import type { Processor, WorkerContext } from '../context';
import { feedAssets, storyAssets } from './assets';

/**
 * Notification Worker (Parts 3.1, 3.5).
 * - `preview`: rendered images + full caption to the review chat, then the review card with buttons
 * - `published` / `failed`: status messages to the editor
 * Each Telegram message is recorded per (version, kind) so retries do not resend what was delivered.
 */
export const notifyProcessor: Processor = async (ctx, data, attempt) => {
  await ctx.runner.run(
    data,
    async () => {
      if (data.format === 'preview') return sendPreview(ctx, data.versionId);
      if (data.format === 'published') return sendPublished(ctx, data.versionId);
      if (data.format === 'failed') return sendFailed(ctx, data.versionId);
      throw new Error(`unknown notification ${data.format}`);
    },
    { finalAttempt: attempt.final },
  );
};

async function recorded(ctx: WorkerContext, versionId: string, kind: string) {
  return ctx.db.telegramMessage.findUnique({ where: { versionId_kind: { versionId, kind } } });
}
async function record(ctx: WorkerContext, versionId: string, kind: string, messageIds: number[]) {
  await ctx.db.telegramMessage.create({
    data: { versionId, kind, chatId: ctx.config.TELEGRAM_REVIEW_CHAT_ID, messageIds },
  });
}

async function sendPreview(ctx: WorkerContext, versionId: string) {
  const approved = await ctx.integrity.load(versionId);
  const v = await ctx.db.packageVersion.findUniqueOrThrow({
    where: { id: versionId },
    include: { assets: true },
  });
  if (!['rendered', 'pending_review'].includes(v.status)) return { skipped: v.status };
  const p = approved.payload;

  const caption = composeCaption(p);
  ctx.integrity.assert('caption', approved, decomposeCaption(caption, p)); // CONTENT_MISMATCH stops here

  const chat = ctx.config.TELEGRAM_REVIEW_CHAT_ID;
  const groups: Array<[string, ReturnType<typeof feedAssets>, boolean]> = [
    ['preview_feed', feedAssets(p.type, v.assets), true],
    ['preview_story', storyAssets(p.type, v.assets), false],
  ];
  for (const [kind, list, withCaption] of groups) {
    if (!list.length || (await recorded(ctx, versionId, kind))) continue;
    const photos = await Promise.all(
      list.map(async (a, i) => ({
        key: a.storageKey,
        data: await ctx.storage.get(a.storageKey),
        caption: withCaption && i === 0 ? caption : undefined,
      })),
    );
    await record(ctx, versionId, kind, await ctx.telegram.sendMediaGroup(chat, photos));
  }

  if (!(await recorded(ctx, versionId, 'review'))) {
    await transition(ctx.db, versionId, 'pending_review', { from: ['rendered'] });
    const status = 'pending_review' as VersionStatus;
    const id = await ctx.telegram.sendMessage(chat, reviewText(p, { ...v, status }), {
      keyboard: reviewKeyboard(versionId, status),
    });
    await record(ctx, versionId, 'review', [id]);
  }
  return { sent: true };
}

async function replyTo(ctx: WorkerContext, versionId: string) {
  return (await recorded(ctx, versionId, 'review'))?.messageIds[0];
}

async function sendPublished(ctx: WorkerContext, versionId: string) {
  if (await recorded(ctx, versionId, 'alert_published')) return { skipped: true };
  const pub = await ctx.db.publication.findFirst({ where: { versionId, status: 'published' } });
  await ctx.review
    .refreshReviewMessage(versionId, pub?.permalink ? `🔗 ${pub.permalink}` : undefined)
    .catch(() => undefined);
  const id = await ctx.telegram.sendMessage(
    ctx.config.TELEGRAM_REVIEW_CHAT_ID,
    `📣 منتشر شد\n${pub?.permalink ?? ''}`.trim(),
    {
      replyToMessageId: await replyTo(ctx, versionId),
    },
  );
  await record(ctx, versionId, 'alert_published', [id]);
  return { sent: true };
}

async function sendFailed(ctx: WorkerContext, versionId: string) {
  if (await recorded(ctx, versionId, 'alert_failed')) return { skipped: true };
  const log = await ctx.db.auditLog.findFirst({
    where: { entityId: versionId, action: 'version.failed' },
    orderBy: { createdAt: 'desc' },
  });
  const d = (log?.data ?? {}) as { step?: string; code?: string; message?: string };
  const hint =
    d.code === 'TEXT_OVERFLOW' || d.code === 'MARGIN_VIOLATION'
      ? 'متن در قالب جا نمی‌شود؛ لطفاً بسته را برای بازنویسی برگردانید.'
      : d.code === 'TOKEN_INVALID'
        ? 'توکن Meta نامعتبر یا منقضی است؛ انتشار متوقف شد و حساب باید دوباره متصل شود.'
        : 'جزئیات در لاگ انتشار ثبت شده است.';
  const text = `⛔ توقف در مرحله ${d.step ?? '?'}\nکد: ${d.code ?? 'ERROR'}\n${d.message ?? ''}\n\n${hint}`;
  await ctx.review.refreshReviewMessage(versionId).catch(() => undefined);
  const id = await ctx.telegram.sendMessage(ctx.config.TELEGRAM_REVIEW_CHAT_ID, text, {
    replyToMessageId: await replyTo(ctx, versionId),
  });
  await record(ctx, versionId, 'alert_failed', [id]);
  return { sent: true };
}
