import { describe, expect, it } from 'vitest';
import single from '../../../assets/samples/package-single.json';
import short from '../../../assets/samples/package-short.json';
import { validatePackage, charCount } from './validation';
import { LIMITS } from './limits';

const clone = <T>(v: T): T => structuredClone(v);

describe('validatePackage (Part 1.3)', () => {
  it('accepts the sample single and short packages', () => {
    expect(validatePackage(single).issues).toEqual([]);
    expect(validatePackage(short).issues).toEqual([]);
  });

  it('rejects an empty French version', () => {
    const p = clone(single);
    p.content.fr.title = '   ';
    p.content.fr.caption = '';
    const r = validatePackage(p);
    expect(r.ok).toBe(false);
    expect(r.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'content.fr.title', code: 'REQUIRED' }),
        expect.objectContaining({ field: 'content.fr.caption', code: 'REQUIRED' }),
      ]),
    );
  });

  it('rejects a missing French block structurally', () => {
    const p = clone(single) as Record<string, unknown>;
    p.content = { fa: single.content.fa };
    const r = validatePackage(p);
    expect(r.issues[0]).toMatchObject({ field: 'content.fr', code: 'SCHEMA' });
  });

  it('reports the exact field and value when a card exceeds its limit', () => {
    const p = clone(short);
    p.cards[1]!.fa = 'ب'.repeat(LIMITS.cardFa + 5);
    const r = validatePackage(p);
    expect(r.issues).toEqual([
      {
        field: 'cards.1.fa',
        code: 'MAX_LENGTH',
        message: `cards.1.fa has ${LIMITS.cardFa + 5} characters; limit is ${LIMITS.cardFa}`,
        limit: LIMITS.cardFa,
        actual: LIMITS.cardFa + 5,
      },
    ]);
  });

  it('never modifies text (no trimming / normalization)', () => {
    const p = clone(single);
    p.content.fa.title = '  عنوان با فاصله‌ها  ';
    const r = validatePackage(p);
    expect(r.ok && r.payload.content.fa.title).toBe('  عنوان با فاصله‌ها  ');
  });

  it('enforces caption max per language (configurable)', () => {
    const r = validatePackage(single, { captionMaxChars: 50 });
    expect(r.issues.map((i) => i.field)).toEqual(['content.fa.caption', 'content.fr.caption']);
  });

  it('validates slug, required cards for short, and image for single', () => {
    const s = clone(short);
    s.cards = [];
    s.slug = 'Bad Slug';
    const r = validatePackage(s);
    expect(r.issues.map((i) => `${i.field}:${i.code}`)).toEqual([
      'slug:INVALID_SLUG',
      'cards:MIN_ITEMS',
    ]);
    const g = clone(single);
    g.images = [];
    expect(validatePackage(g).issues.map((i) => i.field)).toEqual(['images']);
  });

  it('rejects unknown fields and bad dates', () => {
    expect(validatePackage({ ...single, extra: 1 }).ok).toBe(false);
    expect(validatePackage({ ...single, published_at: 'tomorrow' }).issues[0]?.field).toBe(
      'published_at',
    );
  });

  it('counts code points, keeping ZWNJ as a character', () => {
    expect(charCount('می‌گوید')).toBe(7);
  });
});
