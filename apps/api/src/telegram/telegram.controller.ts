import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { AppConfig } from '@hamdam/config';
import { ReviewService } from '@hamdam/core';
import type { TelegramUpdate } from '@hamdam/integrations';
import { ApiError } from '../common/errors';
import type { AppRequest } from '../common/http.types';
import { CONFIG } from '../infra.module';

/**
 * Telegram Bot webhook (Part 3.2). Register with
 * setWebhook(url=<PUBLIC_BASE_URL>/telegram/webhook, secret_token=TELEGRAM_WEBHOOK_SECRET).
 * Only state changes + enqueueing happen here; publishing runs in the worker.
 */
@Controller('telegram')
export class TelegramController {
  constructor(
    private readonly review: ReviewService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(@Req() req: AppRequest, @Body() update: TelegramUpdate) {
    const got = Buffer.from(req.header('x-telegram-bot-api-secret-token') ?? '');
    const want = Buffer.from(this.config.TELEGRAM_WEBHOOK_SECRET);
    if (got.length !== want.length || !timingSafeEqual(got, want)) {
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'invalid webhook secret');
    }
    const r = await this.review.handleUpdate(update);
    return { ok: true, accepted: r.accepted };
  }
}
