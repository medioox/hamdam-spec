import { loadConfigOrExit } from '@hamdam/config';
import { createLogger } from '@hamdam/logger';

// Part 0.2 stub: worker processors are registered from Phase 1 onward.
async function main() {
  const config = loadConfigOrExit();
  const log = createLogger('workers', { level: config.LOG_LEVEL });
  log.info({ queues: config.WORKER_QUEUES }, 'workers process started');
}

void main();
