import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '@hamdam/core';
import type { AppRequest } from './http.types';

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(e: DomainError, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<AppRequest>();
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(e.httpStatus)
      .json({
        error: { code: e.code, message: e.message, requestId: req.requestId, details: e.details },
      });
  }
}
