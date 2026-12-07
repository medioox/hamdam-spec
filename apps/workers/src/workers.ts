import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { isPermanent } from '@hamdam/core';
import { QueueName, StepJobData } from '@hamdam/queue';
import type { Processor, WorkerContext } from './context';
import { contentProcessor } from './processors/content';
import { renderProcessor } from './processors/render';
import { notifyProcessor } from './processors/notify';
import { publishProcessor } from './processors/publish';

export const PROCESSORS: Partial<Record<QueueName, Processor>> = {
  content: contentProcessor,
  render: renderProcessor,
  notify: notifyProcessor,
  publish: publishProcessor,
};

/** One BullMQ Worker per queue. `only` restricts to a subset (WORKER_QUEUES) for scaling out. */
export function startWorkers(ctx: WorkerContext, connection: Redis, only: string[] = []): Worker[] {
  const names = (Object.keys(PROCESSORS) as QueueName[]).filter(
    (n) => !only.length || only.includes(n),
  );
  return names.map((name) => {
    const processor = PROCESSORS[name]!;
    const w = new Worker<StepJobData>(
      name,
      async (job) => {
        const final = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        try {
          await processor(ctx, job.data, { final });
        } catch (e) {
          ctx.log.warn(
            { queue: name, key: job.data.key, attempt: job.attemptsMade + 1, err: e },
            'job failed',
          );
          if (isPermanent(e)) throw new UnrecoverableError((e as Error).message);
          throw e;
        }
      },
      {
        connection,
        prefix: 'hamdam',
        concurrency: name === 'render' ? ctx.config.RENDER_CONCURRENCY : 4,
      },
    );
    w.on('error', (err) => ctx.log.error({ queue: name, err }, 'worker error'));
    return w;
  });
}
