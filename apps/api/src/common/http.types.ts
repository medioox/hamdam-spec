import type { Request } from 'express';

export type AppRequest = Request & { requestId?: string; rawBody?: Buffer };
