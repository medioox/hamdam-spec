import { jobKey, Queues, RETRY, Step, STEP_QUEUE } from '@hamdam/queue';
import type { JobRunner } from './job-runner';

/**
 * Enqueue a step with its idempotency key as BullMQ jobId. Adding the same key twice is a no-op,
 * and a key already `succeeded` in the jobs table is not even queued.
 */
export async function enqueueStep(
  queues: Queues,
  runner: JobRunner,
  versionId: string,
  step: Step,
  format = 'default',
): Promise<string> {
  const key = jobKey(versionId, step, format);
  await runner.markQueued({ key, versionId, step, format });
  await queues[STEP_QUEUE[step]].add(
    step,
    { key, versionId, step, format },
    { jobId: key, ...RETRY[step] },
  );
  return key;
}
