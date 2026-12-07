/** Lifecycle of a package version. Transitions are enforced in @hamdam/core (state machine, Part 3.2). */
export const VERSION_STATUS = {
  validated: 'validated',
  rendering: 'rendering',
  rendered: 'rendered',
  pendingReview: 'pending_review',
  approved: 'approved',
  publishing: 'publishing',
  published: 'published',
  rejected: 'rejected',
  held: 'held',
  failed: 'failed',
  superseded: 'superseded',
} as const;

export type VersionStatus = (typeof VERSION_STATUS)[keyof typeof VERSION_STATUS];

/** Statuses from which a newer version supersedes the old one. */
export const SUPERSEDABLE: VersionStatus[] = [
  'validated',
  'rendering',
  'rendered',
  'pending_review',
  'held',
  'failed',
];
