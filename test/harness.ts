import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadConfig } from '@hamdam/config';
import { ContentIntegrity, JobRunner } from '@hamdam/core';
import { LocalStorage } from '@hamdam/integrations';
import { createLogger } from '@hamdam/logger';
import { createQueues, createRedis, QueueName, Queues } from '@hamdam/queue';
import { Renderer } from '@hamdam/render';
import type { WorkerContext } from '../apps/workers/src/context';
import { PROCESSORS } from '../apps/workers/src/workers';
import { prisma } from './db';

export const samplePhoto = `data:image/jpeg;base64,${readFileSync(path.resolve(__dirname, '../assets/samples/photo-1.jpg')).toString('base64')}`;

/**
 * Runs worker processors in-process against real Postgres/Redis queues, so integration tests
 * exercise the same code as production workers, deterministically.
 */
export function createHarness(overrides: Partial<WorkerContext> = {}) {
  const config = loadConfig();
  const redis = createRedis(config.REDIS_URL);
  const queues: Queues = createQueues(redis);
  const renderer = new Renderer();
  const ctx: WorkerContext = {
    config,
    db: prisma,
    queues,
    runner: new JobRunner(prisma),
    integrity: new ContentIntegrity(prisma),
    storage: new LocalStorage(
      mkdtempSync(path.join(tmpdir(), 'hamdam-st-')),
      config.PUBLIC_BASE_URL,
      config.STORAGE_SIGNING_SECRET,
    ),
    renderer,
    loadImage: async () => samplePhoto,
    log: createLogger('test', { level: 'silent' }),
    ...overrides,
  };

  /** Process queued jobs until all queues are empty. Returns errors by job key. */
  async function drain(max = 100): Promise<Record<string, Error>> {
    const errors: Record<string, Error> = {};
    for (let i = 0; i < max; i++) {
      let progressed = false;
      for (const name of Object.keys(PROCESSORS) as QueueName[]) {
        const jobs = await queues[name].getJobs(['waiting', 'prioritized', 'delayed']);
        for (const job of jobs) {
          await job.remove();
          progressed = true;
          try {
            await PROCESSORS[name]!(ctx, job.data, { final: false });
            delete errors[job.data.key];
          } catch (e) {
            errors[job.data.key] = e as Error;
          }
        }
      }
      if (!progressed) return errors;
    }
    throw new Error('drain did not settle');
  }

  return {
    ctx,
    drain,
    async reset() {
      await redis.flushdb();
    },
    async close() {
      await renderer.stop();
      await Promise.all(Object.values(queues).map((q) => q.close()));
      redis.disconnect();
    },
  };
}
