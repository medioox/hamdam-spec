import type { PackagePayload, VersionStatus } from '@hamdam/contracts';
import type { InlineKeyboard } from '@hamdam/integrations';

const STATUS_FA: Partial<Record<VersionStatus, string>> = {
  pending_review: '⏳ در انتظار بررسی',
  approved: '✅ تأیید شد — در صف انتشار',
  publishing: '🚀 در حال انتشار',
  published: '📣 منتشر شد',
  rejected: '❌ رد شد',
  held: '⏸ نگه داشته شد',
  failed: '⛔ خطا',
  superseded: '🔁 نسخه جدیدتر جایگزین شد',
};

export const REVIEW_ACTIONS = { a: 'approve', r: 'reject', h: 'hold', c: 'comment' } as const;
export type ReviewActionCode = keyof typeof REVIEW_ACTIONS;

export const callbackData = (code: ReviewActionCode, versionId: string) =>
  `rv:${code}:${versionId}`;

export function parseCallbackData(
  data: string | undefined,
): { code: ReviewActionCode; versionId: string } | null {
  const m = /^rv:([arhc]):([A-Za-z0-9_-]{1,40})$/.exec(data ?? '');
  return m ? { code: m[1] as ReviewActionCode, versionId: m[2]! } : null;
}

export function reviewKeyboard(versionId: string, status: VersionStatus): InlineKeyboard {
  if (status === 'pending_review' || status === 'held') {
    return [
      [
        { text: '✅ تأیید انتشار', callback_data: callbackData('a', versionId) },
        { text: '❌ رد', callback_data: callbackData('r', versionId) },
      ],
      [
        ...(status === 'pending_review'
          ? [{ text: '⏸ نگه‌داشتن', callback_data: callbackData('h', versionId) }]
          : []),
        { text: '💬 ثبت نظر', callback_data: callbackData('c', versionId) },
      ],
    ];
  }
  return [];
}

export function reviewText(
  p: PackagePayload,
  v: { version: number; contentHash: string; status: VersionStatus },
  extra?: string,
): string {
  const kind = p.type === 'single' ? 'خبر تکی' : `خبر کوتاه · ${p.cards.length} کارت`;
  return [
    `📰 ${p.content.fa.title}`,
    `${p.content.fr.title}`,
    '',
    `نوع: ${kind} · نسخه ${v.version}`,
    `slug: ${p.slug}`,
    `hash: ${v.contentHash.slice(0, 12)}`,
    `وضعیت: ${STATUS_FA[v.status] ?? v.status}`,
    ...(extra ? ['', extra] : []),
  ].join('\n');
}
