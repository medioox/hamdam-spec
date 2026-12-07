import {
  ApprovedText,
  approvedTextOf,
  assertTextIntegrity,
  ContentMismatchError,
  contentHashOf,
  OutputStage,
  PackagePayload,
  packagePayloadSchema,
} from '@hamdam/contracts';
import type { PrismaClient } from '@hamdam/db';
import { DomainError } from './errors';

export interface ApprovedVersion {
  versionId: string;
  payload: PackagePayload;
  contentHash: string;
  text: ApprovedText;
}

/**
 * Part 1.5: the single gate every output stage passes through.
 * 1. `load` re-parses the stored payload and verifies its hash against the editorial approval.
 * 2. `assert` compares text produced by a stage (render DOM, caption, TTS input…) with approved text.
 */
export class ContentIntegrity {
  constructor(private readonly db: PrismaClient) {}

  async load(versionId: string): Promise<ApprovedVersion> {
    const v = await this.db.packageVersion.findUnique({
      where: { id: versionId },
      include: { approvals: { where: { kind: 'editorial' } } },
    });
    if (!v) throw new DomainError('NOT_FOUND', `version ${versionId} not found`, 404);
    const approval = v.approvals[0];
    if (!approval)
      throw new DomainError('NOT_APPROVED', `version ${versionId} has no editorial approval`, 409);

    const payload = packagePayloadSchema.parse(v.payload);
    const actualHash = contentHashOf(payload);
    if (actualHash !== approval.contentHash || actualHash !== v.contentHash) {
      throw new ContentMismatchError(
        'render',
        '(stored payload)',
        approval.contentHash,
        actualHash,
      );
    }
    return { versionId, payload, contentHash: approval.contentHash, text: approvedTextOf(payload) };
  }

  assert(stage: OutputStage, approved: ApprovedVersion, produced: ApprovedText): void {
    const expected: ApprovedText = {};
    for (const k of Object.keys(produced)) expected[k] = approved.text[k] ?? '';
    // Every produced field must exist in approved text and match exactly.
    for (const k of Object.keys(produced)) {
      if (!(k in approved.text))
        throw new ContentMismatchError(stage, k, '(none)', '(unexpected field)');
    }
    assertTextIntegrity(stage, expected, produced);
  }
}
