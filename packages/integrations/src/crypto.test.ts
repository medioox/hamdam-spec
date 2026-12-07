import { describe, expect, it } from 'vitest';
import { TokenCipher } from './crypto';
import { classifyMetaError, MetaApiError, missingScopes } from './meta';

describe('TokenCipher', () => {
  const c = new TokenCipher(Buffer.alloc(32, 3).toString('base64'));
  it('round-trips and never stores plaintext', () => {
    const blob = c.encrypt('EAAB-secret-token');
    expect(blob).not.toContain('EAAB');
    expect(c.decrypt(blob)).toBe('EAAB-secret-token');
    expect(c.encrypt('x')).not.toBe(c.encrypt('x')); // random IV
  });
  it('detects tampering', () => {
    const blob = c.encrypt('abc');
    const parts = blob.split('.');
    parts[3] = Buffer.from('zzz').toString('base64url');
    expect(() => c.decrypt(parts.join('.'))).toThrow();
  });
});

describe('classifyMetaError (Part 3.5)', () => {
  it.each([
    [new MetaApiError(400, 190, 463, 'expired'), 'permanent'],
    [new MetaApiError(403, 10, undefined, 'permission'), 'permanent'],
    [new MetaApiError(400, 200, undefined, 'permission'), 'permanent'],
    [new MetaApiError(500, 2, undefined, 'temporary'), 'transient'],
    [new MetaApiError(503, undefined, undefined, 'unavailable'), 'transient'],
    [new MetaApiError(400, 4, undefined, 'rate limit'), 'transient'],
    [new MetaApiError(0, undefined, undefined, 'network'), 'transient'],
    [new Error('socket'), 'transient'],
  ] as const)('%s → %s', (e, expected) => expect(classifyMetaError(e)).toBe(expected));

  it('checks scopes for both login flows', () => {
    expect(missingScopes(['instagram_basic', 'instagram_content_publish'])).toEqual([]);
    expect(missingScopes(['instagram_business_basic'])).toEqual([
      'instagram_business_content_publish',
    ]);
  });
});
