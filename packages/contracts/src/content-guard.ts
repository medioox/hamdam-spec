import { ApprovedText, textHash } from './hash';

export type OutputStage = 'render' | 'caption' | 'publish' | 'tts';

/** Thrown when produced text differs from approved text. Jobs must stop (not retry) on this error. */
export class ContentMismatchError extends Error {
  readonly code = 'CONTENT_MISMATCH' as const;
  constructor(
    readonly stage: OutputStage,
    readonly field: string,
    readonly expectedHash: string,
    readonly actualHash: string,
  ) {
    super(`CONTENT_MISMATCH at ${stage}: field "${field}" differs from approved text`);
    this.name = 'ContentMismatchError';
  }
}

/**
 * Part 1.5: before any output stage, verify the produced text equals the approved text
 * character by character. `produced` must contain exactly the fields in `expected`.
 */
export function assertTextIntegrity(
  stage: OutputStage,
  expected: ApprovedText,
  produced: ApprovedText,
): void {
  const keys = new Set([...Object.keys(expected), ...Object.keys(produced)]);
  for (const k of [...keys].sort()) {
    if (expected[k] !== produced[k]) {
      throw new ContentMismatchError(
        stage,
        k,
        textHash({ [k]: expected[k] ?? '' }),
        textHash({ [k]: produced[k] ?? '' }),
      );
    }
  }
}

/** Pick a subset of approved text by field names. Throws if a field is unknown. */
export function pickText(all: ApprovedText, fields: string[]): ApprovedText {
  const out: ApprovedText = {};
  for (const f of fields) {
    const v = all[f];
    if (v === undefined) throw new Error(`unknown approved text field: ${f}`);
    out[f] = v;
  }
  return out;
}
