import { createHash } from 'node:crypto';
import { Browser, chromium } from 'playwright-core';
import { loadFonts } from './fonts';
import { PAGE_SCRIPT, PageReport } from './page-script';
import { buildHtml } from './templates';
import { COVER_SIDE_MARGIN, DIMENSIONS, RenderError, RenderRequest, RenderResult } from './types';

/**
 * Part 2.2–2.5: render a template to PNG with Chromium and verify layout rules:
 * - text never overflows its box (fixed boxes fail, shrink boxes scale down to their minimum)
 * - all text stays inside the canvas (no cropping)
 * - cover title/subtitle keep ≥48px from left/right edges
 * Returns the text read back from the DOM so callers can run the content-integrity check.
 */
export class Renderer {
  private browser?: Browser;

  async start(): Promise<void> {
    if (this.browser) return;
    this.browser = await chromium.launch({
      args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'],
    });
  }

  async stop(): Promise<void> {
    await this.browser?.close();
    this.browser = undefined;
  }

  async render(req: RenderRequest): Promise<RenderResult> {
    await this.start();
    const { width, height } = DIMENSIONS[req.format];
    const fonts = loadFonts();
    const html = buildHtml(req);
    const context = await this.browser!.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      javaScriptEnabled: true,
      offline: true, // templates are self-contained; images arrive as data URLs
    });
    try {
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      const report = (await page.evaluate(
        `${PAGE_SCRIPT}(${JSON.stringify(fonts.family)})`,
      )) as PageReport;
      if (!report.fontsOk)
        throw new RenderError('FONT_NOT_LOADED', `font ${fonts.family} failed to load`);

      for (const b of report.boxes) {
        if (b.overflow) {
          throw new RenderError(
            'TEXT_OVERFLOW',
            b.mode === 'fixed'
              ? `text does not fit in "${b.name}" at the fixed font size; return to editor`
              : `text does not fit in "${b.name}" even at minimum scale ${b.scale}; return to editor`,
            b,
          );
        }
      }
      for (const [name, g] of Object.entries(report.geometry)) {
        if (g.left < 0 || g.top < 0 || g.right > width || g.bottom > height) {
          throw new RenderError('OUT_OF_CANVAS', `field ${name} is cropped by the canvas`, g);
        }
      }
      if (req.template === 'cover') {
        for (const name of report.marginGuard) {
          const g = report.geometry[name]!;
          if (g.left < COVER_SIDE_MARGIN || g.right > width - COVER_SIDE_MARGIN) {
            throw new RenderError(
              'MARGIN_VIOLATION',
              `${name} is closer than ${COVER_SIDE_MARGIN}px to an edge`,
              g,
            );
          }
        }
      }

      const png = await page.screenshot({
        type: 'png',
        fullPage: false,
        animations: 'disabled',
        caret: 'hide',
      });
      return {
        png,
        width,
        height,
        sha256: createHash('sha256').update(png).digest('hex'),
        producedText: report.fields,
        geometry: report.geometry,
        boxes: report.boxes,
        fontFamilyIsIranSansX: fonts.isIranSansX,
      };
    } finally {
      await context.close();
    }
  }
}
