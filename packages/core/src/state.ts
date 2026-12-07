import { VERSION_STATUS as S, VersionStatus } from '@hamdam/contracts';
import type { Prisma, PrismaClient } from '@hamdam/db';
import { audit } from './audit';

/**
 * Version state machine (Part 3.2):
 * validated → rendering → rendered → pending_review → approved → publishing → published
 * plus rejected / held (from review), failed (render or publish), superseded (newer version).
 */
export const TRANSITIONS: Record<VersionStatus, VersionStatus[]> = {
  validated: [S.rendering, S.failed, S.superseded],
  rendering: [S.rendered, S.failed, S.superseded],
  rendered: [S.pendingReview, S.failed, S.superseded],
  pending_review: [S.approved, S.rejected, S.held, S.superseded],
  held: [S.pendingReview, S.approved, S.rejected, S.superseded],
  approved: [S.publishing],
  publishing: [S.published, S.failed],
  published: [],
  rejected: [],
  failed: [S.rendering, S.publishing, S.superseded],
  superseded: [],
};

export const canTransition = (from: VersionStatus, to: VersionStatus) =>
  TRANSITIONS[from].includes(to);

/**
 * Atomic compare-and-set. Returns true only for the caller that performed the change,
 * so double clicks / concurrent workers cannot both proceed.
 */
export async function transition(
  db: PrismaClient | Prisma.TransactionClient,
  versionId: string,
  to: VersionStatus,
  opts: { from?: VersionStatus[]; actor?: string; data?: Prisma.InputJsonValue } = {},
): Promise<boolean> {
  const allowedFrom = (Object.keys(TRANSITIONS) as VersionStatus[]).filter(
    (f) => canTransition(f, to) && (!opts.from || opts.from.includes(f)),
  );
  const r = await db.packageVersion.updateMany({
    where: { id: versionId, status: { in: allowedFrom } },
    data: { status: to },
  });
  if (r.count === 1) {
    await audit(
      db,
      opts.actor ?? 'system',
      `version.${to}`,
      'package_version',
      versionId,
      opts.data,
    );
    return true;
  }
  return false;
}
