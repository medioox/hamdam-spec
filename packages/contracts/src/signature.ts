import { createHmac, timingSafeEqual } from 'node:crypto';

export const SIGNATURE_HEADER = 'x-hamdam-signature';
export const TIMESTAMP_HEADER = 'x-hamdam-timestamp';

/** HMAC-SHA256 over `${timestamp}.${rawBody}`; header value is `sha256=<hex>`. */
export function signBody(secret: string, timestamp: number, rawBody: string | Buffer): string {
  const mac = createHmac('sha256', secret);
  mac.update(`${timestamp}.`);
  mac.update(rawBody);
  return `sha256=${mac.digest('hex')}`;
}

export type SignatureCheck =
  { ok: true } | { ok: false; reason: 'MISSING' | 'STALE_TIMESTAMP' | 'BAD_SIGNATURE' };

export function verifySignedBody(args: {
  secret: string;
  rawBody: Buffer | undefined;
  timestampHeader: string | undefined;
  signatureHeader: string | undefined;
  maxSkewSeconds: number;
  nowSeconds?: number;
}): SignatureCheck {
  const { secret, rawBody, timestampHeader, signatureHeader, maxSkewSeconds } = args;
  if (!rawBody || !timestampHeader || !signatureHeader) return { ok: false, reason: 'MISSING' };
  if (!/^\d{1,12}$/.test(timestampHeader)) return { ok: false, reason: 'STALE_TIMESTAMP' };
  const ts = Number(timestampHeader);
  const now = args.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > maxSkewSeconds) return { ok: false, reason: 'STALE_TIMESTAMP' };
  const expected = Buffer.from(signBody(secret, ts, rawBody));
  const actual = Buffer.from(signatureHeader);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, reason: 'BAD_SIGNATURE' };
  }
  return { ok: true };
}
