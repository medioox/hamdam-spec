import { DynamicModule, Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '@hamdam/config';
import { createPrismaClient, PrismaClient } from '@hamdam/db';
import IORedis, { Redis } from 'ioredis';
import { JobRunner, ReviewService, SocialAccountsService } from '@hamdam/core';
import {
  createMeta,
  createStorage,
  createTelegram,
  MetaClient,
  ObjectStorage,
  TelegramClient,
  TokenCipher,
} from '@hamdam/integrations';
import { closeQueues, createQueues, Queues } from '@hamdam/queue';
import { AppLogger } from './common/logger.service';

export const CONFIG = Symbol('CONFIG');
export const PRISMA = Symbol('PRISMA');
export const REDIS = Symbol('REDIS');
export const QUEUES = Symbol('QUEUES');
export const STORAGE = Symbol('STORAGE');
export const TELEGRAM = Symbol('TELEGRAM');
export const META = Symbol('META');

@Global()
@Module({})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(QUEUES) private readonly queues: Queues,
  ) {}

  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: InfraModule,
      providers: [
        AppLogger,
        { provide: CONFIG, useValue: config },
        { provide: PRISMA, useFactory: () => createPrismaClient(config.DATABASE_URL) },
        {
          provide: REDIS,
          useFactory: () =>
            new IORedis(config.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false }),
        },
        { provide: QUEUES, inject: [REDIS], useFactory: (r: Redis) => createQueues(r) },
        { provide: STORAGE, useFactory: (): ObjectStorage => createStorage(config) },
        {
          provide: JobRunner,
          inject: [PRISMA],
          useFactory: (db: PrismaClient) => new JobRunner(db),
        },
        {
          provide: TELEGRAM,
          inject: [REDIS],
          useFactory: (r: Redis): TelegramClient => createTelegram(config, r),
        },
        {
          provide: META,
          inject: [REDIS],
          useFactory: (r: Redis): MetaClient => createMeta(config, r),
        },
        {
          provide: SocialAccountsService,
          inject: [PRISMA, META],
          useFactory: (db: PrismaClient, meta: MetaClient) =>
            new SocialAccountsService(db, meta, new TokenCipher(config.TOKEN_ENCRYPTION_KEY)),
        },
        {
          provide: ReviewService,
          inject: [PRISMA, TELEGRAM, REDIS, QUEUES, JobRunner, AppLogger],
          useFactory: (
            db: PrismaClient,
            tg: TelegramClient,
            r: Redis,
            q: Queues,
            runner: JobRunner,
            log: AppLogger,
          ) =>
            new ReviewService(
              db,
              tg,
              r,
              q,
              runner,
              {
                reviewChatId: config.TELEGRAM_REVIEW_CHAT_ID,
                editorUserIds: config.TELEGRAM_EDITOR_USER_IDS,
              },
              log.logger,
            ),
        },
      ],
      exports: [
        AppLogger,
        CONFIG,
        PRISMA,
        REDIS,
        QUEUES,
        STORAGE,
        JobRunner,
        TELEGRAM,
        META,
        SocialAccountsService,
        ReviewService,
      ],
    };
  }

  async onApplicationShutdown() {
    await closeQueues(this.queues);
    await this.prisma.$disconnect();
    this.redis.disconnect();
  }
}
