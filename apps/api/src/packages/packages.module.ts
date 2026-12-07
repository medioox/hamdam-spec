import { Module } from '@nestjs/common';
import type { PrismaClient } from '@hamdam/db';
import { PackagesService } from '@hamdam/core';
import { PRISMA } from '../infra.module';
import { PackagesController } from './packages.controller';
import { PackagePipeline } from './pipeline';

@Module({
  controllers: [PackagesController],
  providers: [
    {
      provide: PackagesService,
      inject: [PRISMA],
      useFactory: (db: PrismaClient) => new PackagesService(db),
    },
    PackagePipeline,
  ],
  exports: [PackagesService],
})
export class PackagesModule {}
