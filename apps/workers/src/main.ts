import { loadConfigOrExit } from '@hamdam/config';
import { ContentIntegrity, JobRunner } from '@hamdam/core';
import { createPrismaClient } from '@hamdam/db';
import { createStorage, fetchImageAsDataUrl } from '@hamdam/integrations';
import { createLogger } from '@hamdam/logger';
import { closeQueues, createQueues, createRedis } from '@hamdam/queue';
import { Renderer } from '@hamdam/render';
import type { WorkerContext } from './context';
import { startWorkers } from './workers';

async function main() {
  const config = loadConfigOrExit();
  const log = createLogger('workers', { level: config.LOG_LEVEL });
  const db = createPrismaClient(config.DATABASE_URL);
  const redis = createRedis(config.REDIS_URL);
  const queues = createQueues(redis);
  const renderer = new Renderer();
  const ctx: WorkerContext = {
    config,
    db,
    queues,
    runner: new JobRunner(db),
    integrity: new ContentIntegrity(db),
    storage: createStorage(config),
    renderer,
    loadImage: (url) => fetchImageAsDataUrl(url),
    log,
  };
  const workers = startWorkers(ctx, createRedis(config.REDIS_URL), config.WORKER_QUEUES);
  log.info({ queues: workers.map((w) => w.name) }, 'workers started');

  const shutdown = async () => {
    log.info('shutting down');
    await Promise.all(workers.map((w) => w.close()));
    await closeQueues(queues);
    await renderer.stop();
    await db.$disconnect();
    redis.disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void main();
