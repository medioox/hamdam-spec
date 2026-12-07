import { Inject, Injectable } from '@nestjs/common';
import { enqueueStep, JobRunner } from '@hamdam/core';
import type { Queues } from '@hamdam/queue';
import { QUEUES } from '../infra.module';

/** After a new version is stored, hand it to the Content Worker. The HTTP request does no heavy work. */
@Injectable()
export class PackagePipeline {
  constructor(
    @Inject(QUEUES) private readonly queues: Queues,
    private readonly runner: JobRunner,
  ) {}

  async onVersionStored(versionId: string): Promise<void> {
    await enqueueStep(this.queues, this.runner, versionId, 'content');
  }
}
