import { HttpException, HttpStatus } from '@nestjs/common';

/** Domain error with a stable machine-readable code, mapped to an HTTP status by the global filter. */
export class ApiError extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}
