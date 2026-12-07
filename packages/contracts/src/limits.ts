/** Content limits enforced by validation (Part 1.3). Lengths are counted in Unicode code points. */
export const LIMITS = {
  slugMax: 120,
  titleFa: 90,
  titleFr: 110,
  subtitleFa: 160,
  subtitleFr: 190,
  cardFa: 280,
  cardFr: 320,
  cardsMinShort: 1,
  cardsMax: 10, // Instagram carousel max
  imagesMax: 10,
  facebookText: 1500,
  comment: 300,
  commentsPerLang: 5,
  /** Default; overridable via CAPTION_MAX_CHARS. Applied per language. */
  captionPerLang: 500,
} as const;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
