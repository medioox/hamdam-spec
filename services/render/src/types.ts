export type TemplateName = 'cover' | 'single' | 'short';
export type FormatName = 'portrait' | 'story' | 'square';

export const DIMENSIONS: Record<FormatName, { width: number; height: number }> = {
  portrait: { width: 1080, height: 1350 }, // feed 4:5 (main post cover)
  story: { width: 1080, height: 1920 }, // 9:16
  square: { width: 1080, height: 1080 }, // 1:1
};

/** Minimum distance (px) of cover title/subtitle from left/right edges (Part 2.5). */
export const COVER_SIDE_MARGIN = 48;

export interface RenderRequest {
  template: TemplateName;
  format: FormatName;
  /** Approved text keyed by field name (e.g. `content.fa.title`, `cards.0.fa`). Rendered verbatim. */
  fields: Record<string, string>;
  /** Decorative / non-editorial info. */
  meta?: { index?: number; total?: number; source?: string; credit?: string };
  /** Editor-supplied photo as data URL (fetched by the caller). */
  image?: string;
}

export interface FieldGeometry {
  left: number;
  right: number;
  top: number;
  bottom: number;
  fontSize: number;
}

export interface RenderResult {
  png: Buffer;
  width: number;
  height: number;
  sha256: string;
  /** Text read back from the rendered DOM, for the content-integrity check. */
  producedText: Record<string, string>;
  geometry: Record<string, FieldGeometry>;
  boxes: Array<{ name: string; mode: 'fixed' | 'shrink'; scale: number; overflow: boolean }>;
  fontFamilyIsIranSansX: boolean;
}

export class RenderError extends Error {
  constructor(
    readonly code:
      'TEXT_OVERFLOW' | 'MARGIN_VIOLATION' | 'OUT_OF_CANVAS' | 'FONT_NOT_LOADED' | 'UNSUPPORTED',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'RenderError';
  }
}
