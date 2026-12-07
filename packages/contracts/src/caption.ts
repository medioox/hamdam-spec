import type { ApprovedText } from './hash';
import type { PackagePayload } from './package.schema';

/** Dari caption, blank line, French caption. Neither part is shortened or edited (Part 3.1). */
export const CAPTION_SEPARATOR = '\n\n';

export function composeCaption(p: PackagePayload): string {
  return `${p.content.fa.caption}${CAPTION_SEPARATOR}${p.content.fr.caption}`;
}

/**
 * Read the approved parts back out of a caption by their known positions, for the integrity check.
 * Any added, removed or changed character makes a part (or the separator) differ.
 */
export function decomposeCaption(caption: string, p: PackagePayload): ApprovedText {
  const faLen = p.content.fa.caption.length;
  const sepEnd = faLen + CAPTION_SEPARATOR.length;
  const out: ApprovedText = {
    'content.fa.caption': caption.slice(0, faLen),
    'content.fr.caption': caption.slice(sepEnd),
  };
  if (caption.slice(faLen, sepEnd) !== CAPTION_SEPARATOR)
    out['content.fa.caption'] += '\u0000separator';
  return out;
}
