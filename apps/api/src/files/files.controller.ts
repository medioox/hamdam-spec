import { Controller, Get, HttpStatus, Inject, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LocalStorage, ObjectStorage } from '@hamdam/integrations';
import { ApiError } from '../common/errors';
import type { AppRequest } from '../common/http.types';
import { STORAGE } from '../infra.module';

/** Serves files of the local storage driver via signed, expiring URLs (Part 2.6). */
@Controller('files')
export class FilesController {
  constructor(@Inject(STORAGE) private readonly storage: ObjectStorage) {}

  @Get('*path')
  async get(
    @Req() req: AppRequest,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    if (!(this.storage instanceof LocalStorage))
      throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'not found');
    const key = decodeURIComponent(req.path.replace(/^\/files\//, ''));
    if (!this.storage.verify(key, exp, sig)) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'INVALID_SIGNED_URL', 'invalid or expired link');
    }
    try {
      const body = await this.storage.get(key);
      res.setHeader(
        'content-type',
        key.endsWith('.png') ? 'image/png' : 'application/octet-stream',
      );
      res.setHeader('cache-control', 'private, max-age=300');
      res.send(body);
    } catch {
      throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'file not found');
    }
  }
}
