import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import {
  approvedTextOf,
  assertTextIntegrity,
  packagePayloadSchema,
  pickText,
} from '@hamdam/contracts';
import single from '../../../assets/samples/package-single.json';
import short from '../../../assets/samples/package-short.json';
import {
  COVER_SIDE_MARGIN,
  formatsFor,
  planOutputs,
  Renderer,
  RenderError,
  RenderRequest,
} from '../src';

const photo = `data:image/jpeg;base64,${readFileSync(path.resolve(__dirname, '../../../assets/samples/photo-1.jpg')).toString('base64')}`;
const sp = packagePayloadSchema.parse(single);
const sh = packagePayloadSchema.parse(short);
const req = (p: typeof sp, fmt: Parameters<typeof planOutputs>[1], i = 0): RenderRequest => {
  const o = planOutputs(p, fmt)[i]!;
  return { ...o.request, image: o.request.imageUrl ? photo : undefined };
};

const renderer = new Renderer();
beforeAll(() => renderer.start());
afterAll(() => renderer.stop());

describe('templates & Playwright render (Part 2.2)', () => {
  it('renders the three templates with correct dimensions', async () => {
    const cover = await renderer.render(req(sp, 'portrait'));
    const story = await renderer.render(req(sp, 'story'));
    const card = await renderer.render(req(sh, 'square'));
    for (const [r, w, h] of [
      [cover, 1080, 1350],
      [story, 1080, 1920],
      [card, 1080, 1080],
    ] as const) {
      const png = PNG.sync.read(r.png);
      expect([png.width, png.height]).toEqual([w, h]);
    }
  });

  it('produces a byte-identical PNG for the same input (stable hash)', async () => {
    const a = await renderer.render(req(sp, 'portrait'));
    const b = await renderer.render(req(sp, 'portrait'));
    expect(a.sha256).toBe(b.sha256);
  });

  it('reads back exactly the approved text from the DOM', async () => {
    const r = await renderer.render(req(sh, 'story', 1));
    const expected = pickText(approvedTextOf(sh), ['content.fa.title', 'cards.1.fa', 'cards.1.fr']);
    expect(() => assertTextIntegrity('render', expected, r.producedText)).not.toThrow();
  });

  it('single news plans only PNG outputs (no video)', () => {
    expect(formatsFor('single')).toEqual(['portrait', 'story']);
    expect(formatsFor('short')).toEqual(['story', 'square']);
  });
});

describe('story and square (Part 2.3)', () => {
  it('renders each short card in both formats with same text and no cropping', async () => {
    for (let i = 0; i < sh.cards.length; i++) {
      const s = await renderer.render(req(sh, 'story', i));
      const q = await renderer.render(req(sh, 'square', i));
      expect(s.producedText).toEqual(q.producedText);
      expect(Object.keys(s.geometry).sort()).toEqual(Object.keys(q.geometry).sort()); // same layout elements
      for (const r of [s, q]) expect(r.boxes.every((b) => !b.overflow)).toBe(true);
    }
  });
});

describe('fonts, RTL and bilingual text (Part 2.4)', () => {
  it('Dari text is right-to-left with joined letters; French is left-to-right', async () => {
    const r = await renderer.render(req(sh, 'square'));
    const fa = r.geometry['cards.0.fa']!;
    const fr = r.geometry['cards.0.fr']!;
    // RTL: Dari block hugs the right edge of the card; French hugs the left edge.
    expect(1080 - fa.right).toBeLessThan(fr.left + 40);
    expect(fr.left).toBeLessThan(fa.left);
  });

  it('joins Persian letters (shaped word is narrower than isolated letters)', async () => {
    const joined = await renderer.render({
      template: 'short',
      format: 'square',
      fields: { 'content.fa.title': 'ت', 'cards.0.fa': 'سلام بیستمین', 'cards.0.fr': 'x' },
      meta: { index: 0, total: 1 },
    });
    const isolated = await renderer.render({
      template: 'short',
      format: 'square',
      fields: { 'content.fa.title': 'ت', 'cards.0.fa': 'س‌ل‌ا‌م ب‌ی‌س‌ت‌م‌ی‌ن', 'cards.0.fr': 'x' },
      meta: { index: 0, total: 1 },
    });
    const w = (r: typeof joined) =>
      r.geometry['cards.0.fa']!.right - r.geometry['cards.0.fa']!.left;
    expect(w(joined)).toBeLessThan(w(isolated) * 0.9);
  });
});

describe('font size and spacing rules (Part 2.5)', () => {
  it('never changes the font size on the main cover', async () => {
    const shortTitle = await renderer.render(req(sp, 'portrait'));
    const p = structuredClone(sp);
    p.content.fa.title =
      'نمایشگاه کتاب کابل با حضور ۱۲۰ ناشر داخلی و خارجی امروز در شهر کابل گشایش یافت';
    const longTitle = await renderer.render(req(p, 'portrait'));
    expect(longTitle.geometry['content.fa.title']!.fontSize).toBe(
      shortTitle.geometry['content.fa.title']!.fontSize,
    );
    expect(longTitle.boxes[0]).toMatchObject({ mode: 'fixed', scale: 1 });
  });

  it('fails the cover with TEXT_OVERFLOW instead of shrinking', async () => {
    const p = structuredClone(sp);
    p.content.fa.subtitle = 'متن بسیار بلند '.repeat(40);
    await expect(renderer.render(req(p, 'portrait'))).rejects.toMatchObject({
      code: 'TEXT_OVERFLOW',
    });
  });

  it('keeps cover title and subtitle at least 48px from left and right edges', async () => {
    const r = await renderer.render(req(sp, 'portrait'));
    for (const f of [
      'content.fa.title',
      'content.fa.subtitle',
      'content.fr.title',
      'content.fr.subtitle',
    ]) {
      const g = r.geometry[f]!;
      expect(g.left).toBeGreaterThanOrEqual(COVER_SIDE_MARGIN);
      expect(g.right).toBeLessThanOrEqual(1080 - COVER_SIDE_MARGIN);
    }
  });

  it('shrinks long short-news cards to fit, down to a minimum', async () => {
    const p = structuredClone(sh);
    p.cards[0]!.fa = 'کشاورزان امیدوارند این بارش‌ها به بهبود کشت گندم زمستانی کمک کند و '.repeat(
      4,
    );
    const r = await renderer.render(req(p, 'square'));
    expect(r.boxes[0]!.scale).toBeLessThan(1);
    expect(r.boxes[0]!.overflow).toBe(false);
    p.cards[0]!.fa = 'متن خیلی طولانی '.repeat(120);
    await expect(renderer.render(req(p, 'square'))).rejects.toBeInstanceOf(RenderError);
  });
});

describe('visual regression against reference images (§7)', () => {
  const cases: Array<[string, () => RenderRequest]> = [
    ['cover-portrait', () => req(sp, 'portrait')],
    ['single-story', () => req(sp, 'story')],
    ['short-story-0', () => req(sh, 'story', 0)],
    ['short-square-0', () => req(sh, 'square', 0)],
  ];
  it.each(cases)('%s matches its reference (≤0.5%% pixels differ)', async (name, make) => {
    const r = await renderer.render(make());
    const refPath = path.join(__dirname, '__refs__', `${name}.png`);
    if (!existsSync(refPath) || process.env.UPDATE_REFS === '1') writeFileSync(refPath, r.png);
    const ref = PNG.sync.read(readFileSync(refPath));
    const out = PNG.sync.read(r.png);
    const diff = pixelmatch(ref.data, out.data, null, ref.width, ref.height, { threshold: 0.1 });
    expect(diff / (ref.width * ref.height)).toBeLessThanOrEqual(0.005);
  });
});
