import { loadFonts } from './fonts';
import {
  COVER_SIDE_MARGIN,
  DIMENSIONS,
  FormatName,
  RenderError,
  RenderRequest,
  TemplateName,
} from './types';

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const faDigits = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);

/** A text node bound to an approved field. Its textContent is read back after render. */
const field = (name: string, value: string | undefined, cls: string, lang: 'fa' | 'fr') =>
  value === undefined
    ? ''
    : `<div class="${cls}" data-field="${esc(name)}" data-scale lang="${lang === 'fa' ? 'fa-AF' : 'fr'}" dir="${
        lang === 'fa' ? 'rtl' : 'ltr'
      }">${esc(value)}</div>`;

const logo = `<div class="logo" aria-label="Hamdam"><span class="logo-fa">همدم</span><span class="logo-lat">HAMDAM</span></div>`;

const BASE_CSS = (family: string) => `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%}
body{font-family:'${family}',sans-serif;color:#fff;background:#0f1115;overflow:hidden;
  -webkit-font-smoothing:antialiased;text-rendering:geometricPrecision;font-kerning:normal}
*{animation:none!important;transition:none!important;caret-color:transparent}
[dir=rtl]{text-align:right;unicode-bidi:plaintext}
[dir=ltr]{text-align:left;unicode-bidi:plaintext}
[data-field]{white-space:pre-wrap;overflow-wrap:break-word}
.canvas{position:relative;width:100%;height:100%;overflow:hidden}
.photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.logo{display:inline-flex;flex-direction:column;align-items:center;background:#d7192a;border-radius:14px;padding:10px 22px 8px;line-height:1}
.logo-fa{font-weight:800;font-size:40px;line-height:1.1}
.logo-lat{font-weight:700;font-size:13px;letter-spacing:4px;margin-top:2px}
.rule{width:120px;height:8px;background:#d7192a;border-radius:4px}
.credit{font-size:22px;color:rgba(255,255,255,.7)}
`;

function coverHtml(r: RenderRequest): string {
  const f = r.fields;
  // Fixed font sizes: never scaled (Part 2.5). Side padding 72px ≥ 48px rule.
  return `
<style>
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,9,12,0) 30%,rgba(8,9,12,.78) 55%,rgba(8,9,12,.96) 100%)}
.top{position:absolute;top:56px;right:${COVER_SIDE_MARGIN + 24}px}
.body{position:absolute;left:0;right:0;bottom:0;height:760px;padding:0 72px 64px;display:flex;flex-direction:column;justify-content:flex-end;gap:22px;overflow:hidden}
.t-fa{font-weight:800;font-size:66px;line-height:1.4}
.s-fa{font-weight:500;font-size:36px;line-height:1.55;color:#ececec}
.t-fr{font-weight:700;font-size:38px;line-height:1.35}
.s-fr{font-weight:400;font-size:28px;line-height:1.45;color:#d8d8d8}
.rule-wrap{display:flex;justify-content:flex-end}
</style>
<div class="canvas">
  ${r.image ? `<img class="photo" src="${r.image}" alt="">` : ''}
  <div class="shade"></div>
  <div class="top">${logo}</div>
  <div class="body" data-fit="fixed" data-name="cover-body">
    ${field('content.fa.title', f['content.fa.title'], 't-fa margin-guard', 'fa')}
    ${field('content.fa.subtitle', f['content.fa.subtitle'], 's-fa margin-guard', 'fa')}
    <div class="rule-wrap"><div class="rule"></div></div>
    ${field('content.fr.title', f['content.fr.title'], 't-fr margin-guard', 'fr')}
    ${field('content.fr.subtitle', f['content.fr.subtitle'], 's-fr margin-guard', 'fr')}
    ${r.meta?.credit ? `<div class="credit" dir="ltr">© ${esc(r.meta.credit)}</div>` : ''}
  </div>
</div>`;
}

function singleHtml(r: RenderRequest): string {
  const f = r.fields;
  return `
<style>
.photo-wrap{position:absolute;top:0;left:0;right:0;height:1040px;overflow:hidden}
.photo-wrap::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(15,17,21,0) 55%,#0f1115 100%)}
.top{position:absolute;top:120px;right:72px;z-index:2}
.tag{position:absolute;top:132px;left:72px;z-index:2;background:rgba(0,0,0,.55);padding:10px 22px;border-radius:10px;font-size:26px;font-weight:700;letter-spacing:2px}
.panel{position:absolute;top:960px;left:0;right:0;bottom:200px;padding:0 72px;display:flex;flex-direction:column;justify-content:flex-start;gap:24px;overflow:hidden}
.t-fa{font-weight:800;font-size:72px;line-height:1.4}
.s-fa{font-weight:500;font-size:40px;line-height:1.55;color:#e6e6e6}
.t-fr{font-weight:700;font-size:44px;line-height:1.35}
.s-fr{font-weight:400;font-size:32px;line-height:1.45;color:#cfcfcf}
.foot{position:absolute;left:72px;right:72px;bottom:110px;display:flex;justify-content:space-between;align-items:center;font-size:26px;color:rgba(255,255,255,.65)}
.rule-wrap{display:flex;justify-content:flex-end}
</style>
<div class="canvas">
  <div class="photo-wrap">${r.image ? `<img class="photo" src="${r.image}" alt="">` : ''}</div>
  <div class="top">${logo}</div>
  <div class="tag" dir="ltr">ACTUALITÉ</div>
  <div class="panel" data-fit="shrink" data-min="0.6" data-name="single-panel">
    ${field('content.fa.title', f['content.fa.title'], 't-fa', 'fa')}
    ${field('content.fa.subtitle', f['content.fa.subtitle'], 's-fa', 'fa')}
    <div class="rule-wrap"><div class="rule"></div></div>
    ${field('content.fr.title', f['content.fr.title'], 't-fr', 'fr')}
    ${field('content.fr.subtitle', f['content.fr.subtitle'], 's-fr', 'fr')}
  </div>
  <div class="foot"><span dir="ltr">${r.meta?.credit ? `© ${esc(r.meta.credit)}` : ''}</span><span dir="ltr">hamdam</span></div>
</div>`;
}

function shortHtml(r: RenderRequest): string {
  const f = r.fields;
  const idx = r.meta?.index ?? 0;
  const faKey = `cards.${idx}.fa`;
  const frKey = `cards.${idx}.fr`;
  const story = r.format === 'story';
  // Same structure for story and square (Part 2.3); only outer paddings differ.
  const pad = story ? { x: 80, top: 200, bottom: 220 } : { x: 72, top: 64, bottom: 64 };
  const total = r.meta?.total ?? 1;
  return `
<style>
body{background:#101218}
.bg{position:absolute;inset:0;background:radial-gradient(120% 70% at 100% 0%,rgba(215,25,42,.35) 0%,rgba(215,25,42,0) 55%),linear-gradient(180deg,#14161d,#0c0d11)}
.frame{position:absolute;left:${pad.x}px;right:${pad.x}px;top:${pad.top}px;bottom:${pad.bottom}px;display:flex;flex-direction:column;gap:${story ? 48 : 30}px}
.head{display:flex;justify-content:space-between;align-items:center;direction:ltr}
.count{font-size:30px;font-weight:700;color:rgba(255,255,255,.75);direction:rtl}
.headline{font-weight:700;font-size:34px;line-height:1.5;color:#ff6b77}
.card{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${story ? 40 : 26}px;overflow:hidden;
  background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:28px;padding:${story ? 56 : 40}px}
.c-fa{font-weight:700;font-size:58px;line-height:1.65}
.c-fr{font-weight:400;font-size:40px;line-height:1.45;color:#d6d6d6}
.divider{height:2px;background:linear-gradient(90deg,rgba(215,25,42,0),#d7192a)}
.foot{display:flex;justify-content:space-between;font-size:24px;color:rgba(255,255,255,.55)}
</style>
<div class="canvas">
  <div class="bg"></div>
  <div class="frame">
    <div class="head">${logo}<span class="count">${faDigits(idx + 1)} / ${faDigits(total)}</span></div>
    ${field('content.fa.title', f['content.fa.title'], 'headline', 'fa')}
    <div class="card" data-fit="shrink" data-min="0.55" data-name="short-card">
      ${field(faKey, f[faKey], 'c-fa', 'fa')}
      <div class="divider"></div>
      ${field(frKey, f[frKey], 'c-fr', 'fr')}
    </div>
    <div class="foot"><span dir="ltr">${r.meta?.source ? esc(r.meta.source) : ''}</span><span dir="ltr">hamdam</span></div>
  </div>
</div>`;
}

const ALLOWED: Record<TemplateName, FormatName[]> = {
  cover: ['portrait'],
  single: ['story'],
  short: ['story', 'square'],
};

export function buildHtml(r: RenderRequest): string {
  if (!ALLOWED[r.template].includes(r.format)) {
    throw new RenderError(
      'UNSUPPORTED',
      `template ${r.template} does not support format ${r.format}`,
    );
  }
  const fonts = loadFonts();
  const { width, height } = DIMENSIONS[r.format];
  const body =
    r.template === 'cover' ? coverHtml(r) : r.template === 'single' ? singleHtml(r) : shortHtml(r);
  return `<!doctype html><html lang="fa-AF"><head><meta charset="utf-8">
<style>${fonts.css}</style><style>${BASE_CSS(fonts.family)} html,body{width:${width}px;height:${height}px}</style>
</head><body>${body}</body></html>`;
}

export const SUPPORTED_FORMATS = ALLOWED;
