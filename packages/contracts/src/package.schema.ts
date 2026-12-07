import { z } from 'zod';

/**
 * Wire format of a news package sent by the newsroom (POST /packages).
 * IMPORTANT: no transforms (trim, normalize, ...) on text — approved text is sacred.
 */
const text = z.string();
const isoDateTime = z.string().datetime({ offset: true });

const langBlock = z
  .object({
    title: text,
    subtitle: text.optional(),
    caption: text,
  })
  .strict();

export const packagePayloadSchema = z
  .object({
    external_id: z.string().min(1).max(128),
    page: z.string().min(1).max(64),
    type: z.enum(['single', 'short']),
    slug: z.string(),
    published_at: isoDateTime,
    editor: z.object({ id: z.string().min(1).max(128), approved_at: isoDateTime }).strict(),
    source: z
      .object({ name: z.string().min(1).max(200), url: z.string().url().optional() })
      .strict()
      .optional(),
    content: z.object({ fa: langBlock, fr: langBlock }).strict(),
    cards: z.array(z.object({ fa: text, fr: text }).strict()).default([]),
    images: z
      .array(z.object({ url: z.string().url(), credit: z.string().max(200).optional() }).strict())
      .default([]),
    facebook_text: text.optional(),
    comments: z
      .object({ fa: z.array(text).default([]), fr: z.array(text).default([]) })
      .strict()
      .optional(),
  })
  .strict();

export type PackagePayload = z.infer<typeof packagePayloadSchema>;
export type PackageType = PackagePayload['type'];
