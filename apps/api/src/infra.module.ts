import { DynamicModule, Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '@hamdam/config';
import { createPrismaClient, PrismaClient } from '@hamdam/db';
import IORedis, { Redis } from 'ioredis';
import { AppLogger } from './common/logger.service';

export const CONFIG = Symbol('CONFIG');
export const PRISMA = Symbol('PRISMA');
export const REDIS = Symbol('REDIS');

@Global()
@Module({})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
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
      ],
      exports: [AppLogger, CONFIG, PRISMA, REDIS],
    };
  }

  async onApplicationShutdown() {
    await this.prisma.$disconnect();
    this.redis.disconnect();
  }
}
