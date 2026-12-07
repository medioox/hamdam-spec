import { createHash } from 'node:crypto';
import type { PackagePayload } from './package.schema';

/** Deterministic JSON: object keys sorted recursively, `undefined` dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export const sha256 = (data: string | Buffer): string =>
  createHash('sha256').update(data).digest('hex');

/** Every piece of editor-approved text, keyed by a stable dotted field name. */
export type ApprovedText = Record<string, string>;

/** Flatten all approved text of a package. Strings are taken verbatim. */
export function approvedTextOf(p: PackagePayload): ApprovedText {
  const out: ApprovedText = {
    'content.fa.title': p.content.fa.title,
    'content.fr.title': p.content.fr.title,
    'content.fa.caption': p.content.fa.caption,
    'content.fr.caption': p.content.fr.caption,
  };
  if (p.content.fa.subtitle !== undefined) out['content.fa.subtitle'] = p.content.fa.subtitle;
  if (p.content.fr.subtitle !== undefined) out['content.fr.subtitle'] = p.content.fr.subtitle;
  p.cards.forEach((c, i) => {
    out[`cards.${i}.fa`] = c.fa;
    out[`cards.${i}.fr`] = c.fr;
  });
  if (p.facebook_text !== undefined) out['facebook_text'] = p.facebook_text;
  p.comments?.fa.forEach((c, i) => (out[`comments.fa.${i}`] = c));
  p.comments?.fr.forEach((c, i) => (out[`comments.fr.${i}`] = c));
  return out;
}

/** Hash of approved text + identity fields that change what gets published. */
export function contentHashOf(p: PackagePayload): string {
  return sha256(
    canonicalJson({
      type: p.type,
      slug: p.slug,
      published_at: p.published_at,
      images: p.images.map((i) => i.url),
      text: approvedTextOf(p),
    }),
  );
}

/** Hash of a subset of text fields (used to compare approved vs produced text). */
export const textHash = (t: ApprovedText): string => sha256(canonicalJson(t));
