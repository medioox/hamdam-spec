import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { AppConfig } from '@hamdam/config';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignedBody } from '@hamdam/contracts';
import { CONFIG } from '../infra.module';
import { ApiError } from './errors';
import type { AppRequest } from './http.types';
import { AppLogger } from './logger.service';

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Part 1.2: HMAC-SHA256 over `${timestamp}.${rawBody}`, with a timestamp window against replay. */
@Injectable()
export class HmacGuard implements CanActivate {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly log: AppLogger,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const result = verifySignedBody({
      secret: this.config.INGEST_HMAC_SECRET,
      rawBody: req.rawBody,
      timestampHeader: req.header(TIMESTAMP_HEADER),
      signatureHeader: req.header(SIGNATURE_HEADER),
      maxSkewSeconds: this.config.INGEST_MAX_SKEW_SECONDS,
    });
    if (!result.ok) {
      this.log.logger.warn(
        { requestId: req.requestId, reason: result.reason },
        'ingest signature rejected',
      );
      throw new ApiError(
        HttpStatus.UNAUTHORIZED,
        'INVALID_SIGNATURE',
        `signature rejected: ${result.reason}`,
      );
    }
    return true;
  }
}

/** Admin endpoints: `X-Admin-Key` header (replaced by RBAC in Phase 8). */
@Injectable()
export class AdminKeyGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const key = req.header('x-admin-key') ?? '';
    if (!safeEqual(key, this.config.ADMIN_API_KEY)) {
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'missing or invalid admin key');
    }
    return true;
  }
}
