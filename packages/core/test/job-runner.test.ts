import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobRunner, PermanentError } from '../src';
import { prisma, resetDb } from '../../../test/db';

describe('JobRunner (Part 2.1, integration)', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());
  const runner = new JobRunner(prisma);
  const meta = { key: 'v1.render.story', step: 'render', format: 'story' };

  it('runs once; re-running a successful job does no work', async () => {
    const fn = vi.fn(async () => ({ files: 3 }));
    expect(await runner.run(meta, fn)).toEqual({ skipped: false, result: { files: 3 } });
    expect(await runner.run(meta, fn)).toEqual({ skipped: true, result: { files: 3 } });
    expect(fn).toHaveBeenCalledTimes(1);
    const row = await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: meta.key } });
    expect(row).toMatchObject({ status: 'succeeded', attempts: 1 });
  });

  it('retries a failed job and then succeeds', async () => {
    await expect(runner.run(meta, async () => Promise.reject(new Error('flaky')))).rejects.toThrow(
      'flaky',
    );
    expect(
      (await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: meta.key } })).status,
    ).toBe('failed');
    await runner.run(meta, async () => 'ok');
    expect(
      await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: meta.key } }),
    ).toMatchObject({
      status: 'succeeded',
      attempts: 2,
    });
  });

  it('marks permanent errors dead with a sanitized error', async () => {
    await expect(
      runner.run(meta, async () => {
        throw new PermanentError('TEXT_OVERFLOW', 'title too long ?access_token=abc');
      }),
    ).rejects.toThrow();
    const row = await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: meta.key } });
    expect(row.status).toBe('dead');
    expect(JSON.stringify(row.lastError)).not.toContain('abc');
  });

  it('refuses to run a job that is currently running', async () => {
    let release!: () => void;
    const first = runner.run(meta, () => new Promise<void>((r) => (release = r)));
    await new Promise((r) => setTimeout(r, 50));
    await expect(runner.run(meta, async () => undefined)).rejects.toThrow(/already running/);
    release();
    await first;
  });
});
