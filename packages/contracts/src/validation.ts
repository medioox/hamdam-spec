import { LIMITS, SLUG_PATTERN } from './limits';
import { PackagePayload, packagePayloadSchema } from './package.schema';

export interface ValidationIssue {
  /** Dotted path to the offending field, e.g. `cards.2.fa`. */
  field: string;
  code:
    | 'SCHEMA'
    | 'REQUIRED'
    | 'MAX_LENGTH'
    | 'MIN_ITEMS'
    | 'MAX_ITEMS'
    | 'INVALID_SLUG'
    | 'CONTROL_CHARACTERS'
    | 'NOT_ALLOWED';
  message: string;
  limit?: number;
  actual?: number;
}

export type ValidationResult =
  | { ok: true; payload: PackagePayload; issues: [] }
  | { ok: false; payload?: undefined; issues: ValidationIssue[] };

export interface ValidationOptions {
  captionMaxChars?: number;
}

/** Length in Unicode code points (what an editor perceives as characters, incl. ZWNJ). */
export const charCount = (s: string): number => [...s].length;

// C0/C1 control characters except \n and \t. ZWNJ/ZWJ are legitimate in Dari and allowed.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/;

/**
 * Validate structure (Zod) then completeness and limits.
 * Reports only — never modifies text (Part 1.3).
 */
export function validatePackage(input: unknown, opts: ValidationOptions = {}): ValidationResult {
  const parsed = packagePayloadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({
        field: i.path.join('.') || '(root)',
        code: 'SCHEMA' as const,
        message: i.message,
      })),
    };
  }
  const p = parsed.data;
  const issues: ValidationIssue[] = [];
  const captionMax = opts.captionMaxChars ?? LIMITS.captionPerLang;

  const required = (field: string, v: string | undefined) => {
    if (v === undefined || v.trim() === '') {
      issues.push({ field, code: 'REQUIRED', message: `${field} must not be empty` });
      return false;
    }
    return true;
  };
  const max = (field: string, v: string | undefined, limit: number) => {
    if (v === undefined) return;
    const actual = charCount(v);
    if (actual > limit) {
      issues.push({
        field,
        code: 'MAX_LENGTH',
        message: `${field} has ${actual} characters; limit is ${limit}`,
        limit,
        actual,
      });
    }
    if (CONTROL.test(v)) {
      issues.push({
        field,
        code: 'CONTROL_CHARACTERS',
        message: `${field} contains control characters`,
      });
    }
  };
  const textField = (field: string, v: string | undefined, limit: number, isRequired = true) => {
    if (isRequired && !required(field, v)) return;
    max(field, v, limit);
  };

  if (!SLUG_PATTERN.test(p.slug) || p.slug.length > LIMITS.slugMax) {
    issues.push({
      field: 'slug',
      code: 'INVALID_SLUG',
      message: `slug must match ${SLUG_PATTERN} and be at most ${LIMITS.slugMax} characters`,
    });
  }

  // Dari and French versions are both mandatory (French even if unchanged).
  textField('content.fa.title', p.content.fa.title, LIMITS.titleFa);
  textField('content.fr.title', p.content.fr.title, LIMITS.titleFr);
  textField('content.fa.subtitle', p.content.fa.subtitle, LIMITS.subtitleFa, false);
  textField('content.fr.subtitle', p.content.fr.subtitle, LIMITS.subtitleFr, false);
  textField('content.fa.caption', p.content.fa.caption, captionMax);
  textField('content.fr.caption', p.content.fr.caption, captionMax);

  if (p.type === 'short') {
    if (p.cards.length < LIMITS.cardsMinShort) {
      issues.push({
        field: 'cards',
        code: 'MIN_ITEMS',
        message: `short news needs at least ${LIMITS.cardsMinShort} card`,
        limit: LIMITS.cardsMinShort,
        actual: p.cards.length,
      });
    }
  } else if (p.cards.length > 0) {
    issues.push({
      field: 'cards',
      code: 'NOT_ALLOWED',
      message: 'single news must not contain cards',
    });
  }
  if (p.cards.length > LIMITS.cardsMax) {
    issues.push({
      field: 'cards',
      code: 'MAX_ITEMS',
      message: `at most ${LIMITS.cardsMax} cards`,
      limit: LIMITS.cardsMax,
      actual: p.cards.length,
    });
  }
  p.cards.forEach((c, i) => {
    textField(`cards.${i}.fa`, c.fa, LIMITS.cardFa);
    textField(`cards.${i}.fr`, c.fr, LIMITS.cardFr);
  });

  if (p.type === 'single' && p.images.length === 0) {
    issues.push({
      field: 'images',
      code: 'MIN_ITEMS',
      message: 'single news needs an editor-supplied image',
      limit: 1,
      actual: 0,
    });
  }
  if (p.images.length > LIMITS.imagesMax) {
    issues.push({
      field: 'images',
      code: 'MAX_ITEMS',
      message: `at most ${LIMITS.imagesMax} images`,
      limit: LIMITS.imagesMax,
      actual: p.images.length,
    });
  }
  p.images.forEach((img, i) => {
    if (!/^https?:\/\//.test(img.url)) {
      issues.push({
        field: `images.${i}.url`,
        code: 'SCHEMA',
        message: 'image url must be http(s)',
      });
    }
  });

  textField('facebook_text', p.facebook_text, LIMITS.facebookText, false);

  for (const lang of ['fa', 'fr'] as const) {
    const list = p.comments?.[lang] ?? [];
    if (list.length > LIMITS.commentsPerLang) {
      issues.push({
        field: `comments.${lang}`,
        code: 'MAX_ITEMS',
        message: `at most ${LIMITS.commentsPerLang} comments`,
        limit: LIMITS.commentsPerLang,
        actual: list.length,
      });
    }
    list.forEach((c, i) => textField(`comments.${lang}.${i}`, c, LIMITS.comment));
  }

  return issues.length ? { ok: false, issues } : { ok: true, payload: p, issues: [] };
}
