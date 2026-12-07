import type { AppConfig } from '@hamdam/config';
import { ContentIntegrity, JobRunner, ReviewService, SocialAccountsService } from '@hamdam/core';
import type { PrismaClient } from '@hamdam/db';
import type { MetaClient, ObjectStorage, TelegramClient } from '@hamdam/integrations';
import type { Logger } from '@hamdam/logger';
import type { Queues, StepJobData } from '@hamdam/queue';
import type { Renderer } from '@hamdam/render';

export interface WorkerContext {
  config: AppConfig;
  db: PrismaClient;
  queues: Queues;
  runner: JobRunner;
  integrity: ContentIntegrity;
  storage: ObjectStorage;
  renderer: Pick<Renderer, 'render'>;
  loadImage: (url: string) => Promise<string>;
  log: Logger;
  telegram: TelegramClient;
  meta: MetaClient;
  accounts: SocialAccountsService;
  review: ReviewService;
}

export interface Attempt {
  /** true when BullMQ will not retry after this attempt. */
  final: boolean;
}

export type Processor = (ctx: WorkerContext, data: StepJobData, attempt: Attempt) => Promise<void>;
