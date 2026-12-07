import { Body, Controller, Get, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { SocialAccountsService } from '@hamdam/core';
import { ApiError } from '../common/errors';
import { AdminKeyGuard } from '../common/guards';

const connectSchema = z.object({
  page: z.string().min(1),
  ig_user_id: z.string().regex(/^\d{5,32}$/, 'numeric Instagram user id'),
  access_token: z.string().min(10),
});

/** Part 3.3: connect an Instagram business account. Responses never contain the token. */
@Controller('social-accounts')
@UseGuards(AdminKeyGuard)
export class SocialAccountsController {
  constructor(private readonly accounts: SocialAccountsService) {}

  @Post()
  connect(@Body() body: unknown) {
    const p = connectSchema.safeParse(body);
    if (!p.success) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDATION_FAILED',
        'invalid request',
        p.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      );
    }
    return this.accounts.connect({
      page: p.data.page,
      igUserId: p.data.ig_user_id,
      accessToken: p.data.access_token,
    });
  }

  @Get()
  list() {
    return this.accounts.list();
  }

  @Post(':id/check')
  check(@Param('id') id: string) {
    return this.accounts.check(id);
  }
}
