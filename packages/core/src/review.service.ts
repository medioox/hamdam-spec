import { packagePayloadSchema, VERSION_STATUS, VersionStatus } from '@hamdam/contracts';
import type { PrismaClient } from '@hamdam/db';
import type { TelegramClient, TelegramUpdate } from '@hamdam/integrations';
import type { Logger } from '@hamdam/logger';
import type { Queues } from '@hamdam/queue';
import type { Redis } from 'ioredis';
import { enqueueStep } from './enqueue';
import type { JobRunner } from './job-runner';
import { parseCallbackData, REVIEW_ACTIONS, reviewKeyboard, reviewText } from './review-text';
import { transition } from './state';

export interface ReviewConfig {
  reviewChatId: string;
  editorUserIds: string[];
}

export interface ReviewResult {
  action?: string;
  accepted: boolean;
  message: string;
}

/**
 * Part 3.2: inline buttons in the review chat.
 * Approve/reject/hold are compare-and-set transitions, so a second click on «تأیید» changes nothing
 * and creates no new publish job.
 */
export class ReviewService {
  constructor(
    private readonly db: PrismaClient,
    private readonly telegram: TelegramClient,
    private readonly redis: Redis,
    private readonly queues: Queues,
    private readonly runner: JobRunner,
    private readonly cfg: ReviewConfig,
    private readonly log: Logger,
  ) {}

  async handleUpdate(u: TelegramUpdate): Promise<ReviewResult> {
    if (u.callback_query) return this.handleCallback(u.callback_query);
    if (u.message?.reply_to_message) return this.handleReply(u.message);
    return { accepted: false, message: 'ignored' };
  }

  private isEditor(userId: number | undefined) {
    return userId !== undefined && this.cfg.editorUserIds.includes(String(userId));
  }

  private async handleCallback(
    q: NonNullable<TelegramUpdate['callback_query']>,
  ): Promise<ReviewResult> {
    const answer = async (r: ReviewResult) => {
      await this.telegram
        .answerCallback(q.id, r.message)
        .catch((e) => this.log.warn({ err: e }, 'answerCallback failed'));
      return r;
    };
    const parsed = parseCallbackData(q.data);
    if (!parsed) return answer({ accepted: false, message: 'دکمه نامعتبر است' });
    if (String(q.message?.chat.id) !== this.cfg.reviewChatId || !this.isEditor(q.from.id)) {
      this.log.warn({ userId: q.from.id }, 'review click from unauthorized user');
      return answer({ accepted: false, message: 'شما مجاز به تأیید نیستید' });
    }
    const action = REVIEW_ACTIONS[parsed.code];
    const { versionId } = parsed;
    const actor = `editor:tg:${q.from.id}`;
    const user = {
      telegramUserId: String(q.from.id),
      username: q.from.username ?? q.from.first_name ?? null,
    };

    if (action === 'comment') {
      const promptId = await this.telegram.sendMessage(
        this.cfg.reviewChatId,
        '💬 نظر خود را در پاسخ به همین پیام بنویسید.',
        {
          forceReply: true,
          replyToMessageId: q.message?.message_id,
        },
      );
      await this.redis.set(
        `review:comment:${this.cfg.reviewChatId}:${promptId}`,
        versionId,
        'EX',
        86_400,
      );
      return answer({ action, accepted: true, message: 'منتظر نظر شما هستیم' });
    }

    const target: Record<'approve' | 'reject' | 'hold', VersionStatus> = {
      approve: VERSION_STATUS.approved,
      reject: VERSION_STATUS.rejected,
      hold: VERSION_STATUS.held,
    };
    const to = target[action];
    const changed = await this.db.$transaction(async (tx) => {
      const ok = await transition(tx, versionId, to, { from: ['pending_review', 'held'], actor });
      await tx.reviewAction.create({ data: { versionId, action, accepted: ok, ...user } });
      if (ok && action === 'approve') {
        const v = await tx.packageVersion.findUniqueOrThrow({ where: { id: versionId } });
        await tx.approval.create({
          data: {
            versionId,
            kind: 'publish',
            editorId: actor,
            contentHash: v.contentHash,
            approvedAt: new Date(),
          },
        });
      }
      return ok;
    });

    const v = await this.db.packageVersion.findUnique({ where: { id: versionId } });
    if (!v) return answer({ action, accepted: false, message: 'نسخه پیدا نشد' });
    if (!changed)
      return answer({ action, accepted: false, message: `قبلاً ثبت شده است (وضعیت: ${v.status})` });

    if (action === 'approve')
      await enqueueStep(this.queues, this.runner, versionId, 'publish', 'instagram');
    await this.refreshReviewMessage(versionId).catch((e) =>
      this.log.warn({ err: e }, 'refresh review message failed'),
    );
    const msg = { approve: 'تأیید شد؛ انتشار در صف است', reject: 'رد شد', hold: 'نگه داشته شد' }[
      action
    ];
    return answer({ action, accepted: true, message: msg });
  }

  private async handleReply(m: NonNullable<TelegramUpdate['message']>): Promise<ReviewResult> {
    if (String(m.chat.id) !== this.cfg.reviewChatId || !this.isEditor(m.from?.id))
      return { accepted: false, message: 'ignored' };
    const key = `review:comment:${this.cfg.reviewChatId}:${m.reply_to_message!.message_id}`;
    const versionId = await this.redis.get(key);
    if (!versionId || !m.text) return { accepted: false, message: 'ignored' };
    await this.db.reviewAction.create({
      data: {
        versionId,
        action: 'comment',
        accepted: true,
        note: m.text,
        telegramUserId: String(m.from!.id),
        username: m.from!.username ?? null,
      },
    });
    await this.redis.del(key);
    await this.telegram.sendMessage(this.cfg.reviewChatId, '✅ نظر ثبت شد.', {
      replyToMessageId: m.message_id,
    });
    return { action: 'comment', accepted: true, message: 'comment saved' };
  }

  /** Re-draw the review card with the current status and the buttons valid for it. */
  async refreshReviewMessage(versionId: string, extra?: string): Promise<void> {
    const msg = await this.db.telegramMessage.findUnique({
      where: { versionId_kind: { versionId, kind: 'review' } },
    });
    const v = await this.db.packageVersion.findUnique({ where: { id: versionId } });
    if (!msg || !v || !msg.messageIds[0]) return;
    const p = packagePayloadSchema.parse(v.payload);
    const status = v.status as VersionStatus;
    await this.telegram.editMessage(
      msg.chatId,
      msg.messageIds[0],
      reviewText(p, { ...v, status }, extra),
      reviewKeyboard(versionId, status),
    );
  }
}
