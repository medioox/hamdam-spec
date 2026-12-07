import { describe, expect, it } from 'vitest';
import {
  packagePayloadSchema,
  composeCaption,
  decomposeCaption,
  assertTextIntegrity,
  approvedTextOf,
  pickText,
} from '@hamdam/contracts';
import single from '../../../assets/samples/package-single.json';
import { canTransition, parseCallbackData, callbackData, reviewKeyboard } from '../src';

describe('state machine (Part 3.2)', () => {
  it('allows the happy path and review branches only', () => {
    const path = [
      'validated',
      'rendering',
      'rendered',
      'pending_review',
      'approved',
      'publishing',
      'published',
    ] as const;
    for (let i = 0; i < path.length - 1; i++)
      expect(canTransition(path[i]!, path[i + 1]!)).toBe(true);
    expect(canTransition('pending_review', 'rejected')).toBe(true);
    expect(canTransition('pending_review', 'held')).toBe(true);
    expect(canTransition('held', 'approved')).toBe(true);
    expect(canTransition('rendered', 'approved')).toBe(false); // no approval without review
    expect(canTransition('approved', 'approved')).toBe(false);
    expect(canTransition('published', 'publishing')).toBe(false);
    expect(canTransition('rejected', 'approved')).toBe(false);
  });

  it('encodes callback data within Telegram’s 64-byte limit', () => {
    const d = callbackData('a', 'cmabcdefghijklmnopqrstuvwx');
    expect(Buffer.byteLength(d)).toBeLessThanOrEqual(64);
    expect(parseCallbackData(d)).toEqual({ code: 'a', versionId: 'cmabcdefghijklmnopqrstuvwx' });
    expect(parseCallbackData('rv:x:1')).toBeNull();
    expect(reviewKeyboard('v', 'approved')).toEqual([]);
  });
});

describe('caption (Part 3.1)', () => {
  const p = packagePayloadSchema.parse(single);
  const expected = pickText(approvedTextOf(p), ['content.fa.caption', 'content.fr.caption']);
  it('keeps both captions verbatim', () => {
    const c = composeCaption(p);
    expect(c).toBe(`${p.content.fa.caption}\n\n${p.content.fr.caption}`);
    expect(() => assertTextIntegrity('caption', expected, decomposeCaption(c, p))).not.toThrow();
  });
  it('detects truncation or a changed character', () => {
    const c = composeCaption(p);
    expect(() =>
      assertTextIntegrity('caption', expected, decomposeCaption(c.slice(0, -1), p)),
    ).toThrow(/CONTENT_MISMATCH/);
    expect(() =>
      assertTextIntegrity('caption', expected, decomposeCaption(c.replace('\n\n', '\n'), p)),
    ).toThrow(/CONTENT_MISMATCH/);
  });
});
