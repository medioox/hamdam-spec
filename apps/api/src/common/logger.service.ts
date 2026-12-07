import { Injectable, LoggerService } from '@nestjs/common';
import { createLogger, Logger } from '@hamdam/logger';

/** Nest LoggerService backed by the shared JSON logger. */
@Injectable()
export class AppLogger implements LoggerService {
  readonly logger: Logger = createLogger('api');

  log(message: unknown, context?: string) {
    this.logger.info({ context }, String(message));
  }
  error(message: unknown, trace?: string, context?: string) {
    this.logger.error({ context, trace }, String(message));
  }
  warn(message: unknown, context?: string) {
    this.logger.warn({ context }, String(message));
  }
  debug(message: unknown, context?: string) {
    this.logger.debug({ context }, String(message));
  }
}
