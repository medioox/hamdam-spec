import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Inject,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppConfig } from '@hamdam/config';
import { validatePackage } from '@hamdam/contracts';
import { PackagesService } from '@hamdam/core';
import { AdminKeyGuard, HmacGuard } from '../common/guards';
import { ApiError } from '../common/errors';
import { CONFIG } from '../infra.module';
import { PackagePipeline } from './pipeline';

@Controller('packages')
export class PackagesController {
  constructor(
    private readonly packages: PackagesService,
    private readonly pipeline: PackagePipeline,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Receive an approved package from the newsroom.
   * 201 new version · 200 identical replay (no new version) · 401 bad signature · 422 validation errors.
   * Only records and enqueues; heavy work happens in workers.
   */
  @Post()
  @UseGuards(HmacGuard)
  async ingest(@Body() body: unknown, @Res() res: Response) {
    const v = validatePackage(body, { captionMaxChars: this.config.CAPTION_MAX_CHARS });
    if (!v.ok) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDATION_FAILED',
        'package failed validation',
        v.issues,
      );
    }
    const r = await this.packages.ingest(v.payload);
    if (!r.duplicate) await this.pipeline.onVersionStored(r.versionId);
    res.status(r.duplicate ? HttpStatus.OK : HttpStatus.CREATED).json({
      package_id: r.packageId,
      version_id: r.versionId,
      version: r.version,
      status: r.status,
      content_hash: r.contentHash,
      duplicate: r.duplicate,
    });
  }

  @Get(':id')
  @UseGuards(AdminKeyGuard)
  get(@Param('id') id: string) {
    return this.packages.getPackage(id);
  }
}
