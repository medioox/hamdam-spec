import { JobsOptions, Queue, QueueOptions } from 'bullmq';
import IORedis, { Redis } from 'ioredis';

/** One queue per worker type (see spec §2). */
export const QUEUES = {
  content: 'content',
  render: 'render',
  notify: 'notify',
  publish: 'publish',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export type Step = 'content' | 'render' | 'notify' | 'publish';

/**
 * Idempotency key for a unit of work: (package_version, step, format).
 * Used as BullMQ jobId (dedupe in queue) and as the unique key of the `jobs` table.
 * BullMQ forbids ':' in custom ids, so '.' is the separator.
 */
export function jobKey(versionId: string, step: Step, format = 'default'): string {
  for (const part of [versionId, step, format]) {
    if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error(`invalid job key part: ${part}`);
  }
  return `${versionId}.${step}.${format}`;
}

export interface StepJobData {
  key: string;
  versionId: string;
  step: Step;
  format: string;
}

/** Retry policy per step. Permanent errors bypass retries (UnrecoverableError). */
export const RETRY: Record<Step, Pick<JobsOptions, 'attempts' | 'backoff'>> = {
  content: { attempts: 3, backoff: { type: 'exponential', delay: 2_000 } },
  render: { attempts: 3, backoff: { type: 'exponential', delay: 5_000 } },
  notify: { attempts: 5, backoff: { type: 'exponential', delay: 5_000 } },
  publish: { attempts: 6, backoff: { type: 'exponential', delay: 30_000 } },
};

export const STEP_QUEUE: Record<Step, QueueName> = {
  content: 'content',
  render: 'render',
  notify: 'notify',
  publish: 'publish',
};

export function createRedis(url: string): Redis {
  return new IORedis(url, { maxRetriesPerRequest: null });
}

export type Queues = Record<QueueName, Queue<StepJobData>>;

export function createQueues(connection: Redis, prefix = 'hamdam'): Queues {
  const opts: QueueOptions = {
    connection,
    prefix,
    defaultJobOptions: {
      // keep finished jobs for a week so a re-add with the same jobId is a no-op
      removeOnComplete: { age: 7 * 86_400 },
      removeOnFail: { age: 30 * 86_400 },
    },
  };
  return {
    content: new Queue<StepJobData>(QUEUES.content, opts),
    render: new Queue<StepJobData>(QUEUES.render, opts),
    notify: new Queue<StepJobData>(QUEUES.notify, opts),
    publish: new Queue<StepJobData>(QUEUES.publish, opts),
  };
}

export async function closeQueues(q: Queues): Promise<void> {
  await Promise.all(Object.values(q).map((x) => x.close()));
}
