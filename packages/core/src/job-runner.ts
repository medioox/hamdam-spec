import type { Prisma, PrismaClient } from '@hamdam/db';
import { sanitize } from '@hamdam/logger';

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'dead';

/** Errors that must not be retried (bad content, revoked token...). */
export class PermanentError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'PermanentError';
  }
}

export const isPermanent = (e: unknown): boolean =>
  e instanceof PermanentError || (e as { code?: string })?.code === 'CONTENT_MISMATCH';

export interface JobMeta {
  key: string;
  versionId?: string;
  step: string;
  format: string;
}

export type RunOutcome<T> = { skipped: true; result: T } | { skipped: false; result: T };

/**
 * Part 2.1: execute a unit of work at most once successfully.
 * - succeeded before → return stored result, do nothing (re-running a successful job is a no-op)
 * - running elsewhere (fresh lock) → throw retryable error
 * - otherwise run; record succeeded / failed / dead with a sanitized error
 */
export class JobRunner {
  constructor(
    private readonly db: PrismaClient,
    private readonly lockTtlMs = 10 * 60_000,
  ) {}

  async markQueued(meta: JobMeta): Promise<void> {
    await this.db.job.upsert({
      where: { idempotencyKey: meta.key },
      create: {
        idempotencyKey: meta.key,
        versionId: meta.versionId,
        step: meta.step,
        format: meta.format,
        status: 'queued',
      },
      update: {},
    });
  }

  async run<T>(
    meta: JobMeta,
    fn: () => Promise<T>,
    opts: { finalAttempt?: boolean } = {},
  ): Promise<RunOutcome<T>> {
    await this.markQueued(meta);
    const row = await this.db.job.findUniqueOrThrow({ where: { idempotencyKey: meta.key } });
    if (row.status === 'succeeded') return { skipped: true, result: row.result as T };

    const staleBefore = new Date(Date.now() - this.lockTtlMs);
    const acquired = await this.db.job.updateMany({
      where: {
        idempotencyKey: meta.key,
        OR: [
          { status: { in: ['queued', 'failed', 'dead'] } },
          { status: 'running', startedAt: { lt: staleBefore } },
        ],
      },
      data: { status: 'running', startedAt: new Date(), attempts: { increment: 1 } },
    });
    if (acquired.count === 0) {
      const now = await this.db.job.findUniqueOrThrow({ where: { idempotencyKey: meta.key } });
      if (now.status === 'succeeded') return { skipped: true, result: now.result as T };
      throw new Error(`job ${meta.key} is already running`);
    }

    try {
      const result = await fn();
      await this.db.job.update({
        where: { idempotencyKey: meta.key },
        data: {
          status: 'succeeded',
          result: (result ?? null) as Prisma.InputJsonValue,
          lastError: undefined,
          finishedAt: new Date(),
        },
      });
      return { skipped: false, result };
    } catch (e) {
      const err = e as Error & { code?: string; details?: unknown };
      const status: JobStatus = isPermanent(e) || opts.finalAttempt ? 'dead' : 'failed';
      await this.db.job.update({
        where: { idempotencyKey: meta.key },
        data: {
          status,
          finishedAt: new Date(),
          lastError: sanitize({
            code: err.code ?? err.name,
            message: err.message,
            details: err.details ?? null,
          }) as Prisma.InputJsonValue,
        },
      });
      throw e;
    }
  }
}
