import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function assetsDir(): string {
  if (process.env.HAMDAM_ASSETS_DIR) return process.env.HAMDAM_ASSETS_DIR;
  // services/render/{src|dist} → repo root /assets
  return path.resolve(__dirname, '../../../assets');
}

export interface FontSet {
  family: string;
  /** true when the licensed IRANSansX files are installed in assets/fonts. */
  isIranSansX: boolean;
  css: string;
}

const WEIGHTS: Array<[number, string]> = [
  [400, 'Regular'],
  [500, 'Medium'],
  [700, 'Bold'],
  [800, 'ExtraBold'],
];

let cached: FontSet | undefined;

/**
 * Fonts are embedded as data URLs so rendering never depends on system fonts or network
 * (deterministic output). IRANSansX is preferred (team rule for short news); until its
 * licensed files are placed in assets/fonts, Vazirmatn (OFL) is used — see ADR-005.
 */
export function loadFonts(): FontSet {
  if (cached) return cached;
  const dir = path.join(assetsDir(), 'fonts');
  const iran = WEIGHTS.every(([, n]) => existsSync(path.join(dir, `IRANSansX-${n}.woff2`)));
  const prefix = iran ? 'IRANSansX' : 'Vazirmatn';
  const family = 'HamdamSans';
  const faces = WEIGHTS.map(([w, n]) => {
    const file = path.join(dir, `${prefix}-${n}.woff2`);
    const b64 = readFileSync(file).toString('base64');
    return `@font-face{font-family:'${family}';font-weight:${w};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
  });
  cached = { family, isIranSansX: iran, css: faces.join('\n') };
  return cached;
}
