import { DynamicModule, Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '@hamdam/config';
import { createPrismaClient, PrismaClient } from '@hamdam/db';
import IORedis, { Redis } from 'ioredis';
import { JobRunner } from '@hamdam/core';
import { createStorage, ObjectStorage } from '@hamdam/integrations';
import { closeQueues, createQueues, Queues } from '@hamdam/queue';
import { AppLogger } from './common/logger.service';

export const CONFIG = Symbol('CONFIG');
export const PRISMA = Symbol('PRISMA');
export const REDIS = Symbol('REDIS');
export const QUEUES = Symbol('QUEUES');
export const STORAGE = Symbol('STORAGE');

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
      ],
      exports: [AppLogger, CONFIG, PRISMA, REDIS, QUEUES, STORAGE, JobRunner],
    };
  }

  async onApplicationShutdown() {
    await closeQueues(this.queues);
    await this.prisma.$disconnect();
    this.redis.disconnect();
  }
}
