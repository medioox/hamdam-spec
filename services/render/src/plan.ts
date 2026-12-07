import type { PackagePayload } from '@hamdam/contracts';
import { FormatName, RenderRequest, TemplateName } from './types';

export interface PlannedOutput {
  kind: TemplateName;
  format: FormatName;
  index: number;
  request: Omit<RenderRequest, 'image'> & { imageUrl?: string };
}

/**
 * Which files a package produces (ADR-005):
 * - single: cover 1080×1350 (feed post) + single story 1080×1920 — PNG only, never video
 * - short:  every card as story 1080×1920 and square 1080×1080 with the same layout
 */
export function formatsFor(type: PackagePayload['type']): FormatName[] {
  return type === 'single' ? ['portrait', 'story'] : ['story', 'square'];
}

export function planOutputs(p: PackagePayload, format: FormatName): PlannedOutput[] {
  const t = (k: string, v: string | undefined) => (v === undefined ? {} : { [k]: v });
  const headline = {
    ...t('content.fa.title', p.content.fa.title),
    ...t('content.fa.subtitle', p.content.fa.subtitle),
    ...t('content.fr.title', p.content.fr.title),
    ...t('content.fr.subtitle', p.content.fr.subtitle),
  };
  const credit = p.images[0]?.credit;
  const imageUrl = p.images[0]?.url;

  if (p.type === 'single') {
    if (format === 'portrait') {
      return [
        {
          kind: 'cover',
          format,
          index: 0,
          request: { template: 'cover', format, fields: headline, meta: { credit }, imageUrl },
        },
      ];
    }
    if (format === 'story') {
      return [
        {
          kind: 'single',
          format,
          index: 0,
          request: { template: 'single', format, fields: headline, meta: { credit }, imageUrl },
        },
      ];
    }
    return [];
  }
  if (format !== 'story' && format !== 'square') return [];
  return p.cards.map((c, i) => ({
    kind: 'short' as const,
    format,
    index: i,
    request: {
      template: 'short' as const,
      format,
      fields: {
        'content.fa.title': p.content.fa.title,
        [`cards.${i}.fa`]: c.fa,
        [`cards.${i}.fr`]: c.fr,
      },
      meta: { index: i, total: p.cards.length, source: p.source?.name },
    },
  }));
}
