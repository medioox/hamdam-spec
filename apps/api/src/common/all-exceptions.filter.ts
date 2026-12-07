import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { AppRequest as Request } from './http.types';
import { AppLogger } from './logger.service';

interface ErrorBody {
  error: { code: string; message: string; requestId?: string; details?: unknown };
}

/** Global filter: known HttpExceptions keep their status; anything else is logged with requestId and returns 500. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly log: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ErrorBody = {
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error', requestId },
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse();
      const obj = (typeof r === 'object' && r) as Record<string, unknown> | false;
      body = {
        error: {
          code: (obj && typeof obj.code === 'string' && obj.code) || HttpStatus[status] || 'ERROR',
          message: (obj && typeof obj.message === 'string' && obj.message) || exception.message,
          requestId,
          ...(obj && obj.details !== undefined ? { details: obj.details } : {}),
        },
      };
      if (status >= 500) this.log.logger.error({ requestId, err: exception }, 'http error');
    } else {
      this.log.logger.error(
        { requestId, method: req.method, path: req.path, err: exception },
        'unhandled exception',
      );
    }
    res.status(status).json(body);
  }
}
