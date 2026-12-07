import { signBody } from '@hamdam/contracts';
import type { Test } from 'supertest';

export { prisma, resetDb } from '../../../test/db';

export function signed(
  req: Test,
  body: unknown,
  opts: { secret?: string; ts?: number } = {},
): Test {
  const raw = JSON.stringify(body);
  const ts = opts.ts ?? Math.floor(Date.now() / 1000);
  const sig = signBody(opts.secret ?? process.env.INGEST_HMAC_SECRET!, ts, raw);
  return req
    .set('content-type', 'application/json')
    .set('x-hamdam-timestamp', String(ts))
    .set('x-hamdam-signature', sig)
    .send(raw);
}
