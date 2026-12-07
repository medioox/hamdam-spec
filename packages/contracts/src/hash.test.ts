import { describe, expect, it } from 'vitest';
import single from '../../../assets/samples/package-single.json';
import { packagePayloadSchema } from './package.schema';
import { approvedTextOf, canonicalJson, contentHashOf, textHash } from './hash';
import { assertTextIntegrity, ContentMismatchError, pickText } from './content-guard';
import { signBody, verifySignedBody } from './signature';

const payload = packagePayloadSchema.parse(single);

describe('hashing (Part 1.4)', () => {
  it('canonical JSON is key-order independent', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe(
      canonicalJson({ a: [{ c: 3, d: 2 }], b: 1 }),
    );
  });

  it('content hash is stable and sensitive to a single character', () => {
    const h1 = contentHashOf(payload);
    expect(contentHashOf(packagePayloadSchema.parse(structuredClone(single)))).toBe(h1);
    const p2 = structuredClone(payload);
    p2.content.fa.title = p2.content.fa.title.replace('ی', 'ي'); // Persian ye → Arabic yeh
    expect(contentHashOf(p2)).not.toBe(h1);
  });
});

describe('content guard (Part 1.5)', () => {
  const approved = approvedTextOf(payload);

  it('passes when produced text is identical', () => {
    const fields = ['content.fa.title', 'content.fr.title'];
    expect(() =>
      assertTextIntegrity('render', pickText(approved, fields), pickText(approved, fields)),
    ).not.toThrow();
  });

  it('throws CONTENT_MISMATCH on a one-character change', () => {
    const expected = pickText(approved, ['content.fa.title']);
    const produced = { 'content.fa.title': expected['content.fa.title']!.slice(0, -1) + '!' };
    try {
      assertTextIntegrity('render', expected, produced);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ContentMismatchError);
      expect(e).toMatchObject({
        code: 'CONTENT_MISMATCH',
        stage: 'render',
        field: 'content.fa.title',
      });
    }
  });

  it('throws when a field is missing from the output', () => {
    expect(() =>
      assertTextIntegrity('caption', pickText(approved, ['content.fr.caption']), {}),
    ).toThrow(ContentMismatchError);
  });

  it('textHash differs for differing text', () => {
    expect(textHash({ a: 'x' })).not.toBe(textHash({ a: 'x ' }));
  });
});

describe('HMAC signature (Part 1.2)', () => {
  const secret = 's'.repeat(32);
  const body = Buffer.from('{"a":1}');
  const now = 1_800_000_000;

  it('accepts a valid signature', () => {
    const sig = signBody(secret, now, body);
    expect(
      verifySignedBody({
        secret,
        rawBody: body,
        timestampHeader: String(now),
        signatureHeader: sig,
        maxSkewSeconds: 300,
        nowSeconds: now + 10,
      }),
    ).toEqual({ ok: true });
  });

  it('rejects tampered body, wrong secret, stale timestamp and missing headers', () => {
    const sig = signBody(secret, now, body);
    const base = {
      secret,
      timestampHeader: String(now),
      signatureHeader: sig,
      maxSkewSeconds: 300,
      nowSeconds: now,
    };
    expect(verifySignedBody({ ...base, rawBody: Buffer.from('{"a":2}') })).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
    expect(verifySignedBody({ ...base, rawBody: body, secret: 'x'.repeat(32) })).toEqual({
      ok: false,
      reason: 'BAD_SIGNATURE',
    });
    expect(verifySignedBody({ ...base, rawBody: body, nowSeconds: now + 301 })).toEqual({
      ok: false,
      reason: 'STALE_TIMESTAMP',
    });
    expect(verifySignedBody({ ...base, rawBody: body, signatureHeader: undefined })).toEqual({
      ok: false,
      reason: 'MISSING',
    });
  });
});
