/**
 * Runs inside Chromium. Shipped as plain JavaScript source (not a TS function) so that
 * no transpiler helper (e.g. esbuild's __name) leaks into the page.
 */
export interface PageReport {
  fontsOk: boolean;
  boxes: Array<{ name: string; mode: 'fixed' | 'shrink'; scale: number; overflow: boolean }>;
  fields: Record<string, string>;
  geometry: Record<
    string,
    { left: number; right: number; top: number; bottom: number; fontSize: number }
  >;
  marginGuard: string[];
}

export const PAGE_SCRIPT = `(${`async function layoutAndMeasure(family) {
  await document.fonts.ready;
  await Promise.all(
    Array.from(document.images).map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))),
  );
  const fontsOk = document.fonts.check(\`700 40px '\${family}'\`, 'همدم');

  const boxes = [];
  for (const box of Array.from(document.querySelectorAll('[data-fit]'))) {
    const mode = box.dataset.fit === 'shrink' ? 'shrink' : 'fixed';
    const min = Number(box.dataset.min || '1');
    const targets = Array.from(box.querySelectorAll('[data-scale]'));
    const base = targets.map((t) => parseFloat(getComputedStyle(t).fontSize));
    const over = () => {
      if (box.scrollHeight > box.clientHeight + 0.5 || box.scrollWidth > box.clientWidth + 0.5) return true;
      // flex-end boxes overflow upwards, which scrollHeight does not report: compare rectangles too
      const b = box.getBoundingClientRect();
      return Array.from(box.querySelectorAll('[data-field]')).some((el) => {
        const r = el.getBoundingClientRect();
        return r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5 || r.left < b.left - 0.5 || r.right > b.right + 0.5;
      });
    };
    let scale = 1;
    if (mode === 'shrink') {
      while (over() && scale - 0.02 >= min - 1e-9) {
        scale = Math.round((scale - 0.02) * 100) / 100;
        targets.forEach((t, i) => (t.style.fontSize = \`\${(base[i] || 0) * scale}px\`));
      }
    }
    boxes.push({ name: box.dataset.name || '', mode, scale, overflow: over() });
  }

  const fields = {};
  const geometry = {};
  const marginGuard = [];
  for (const el of Array.from(document.querySelectorAll('[data-field]'))) {
    const name = el.dataset.field;
    fields[name] = el.textContent || '';
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    geometry[name] = {
      left: Math.min(...rects.map((r) => r.left)),
      right: Math.max(...rects.map((r) => r.right)),
      top: Math.min(...rects.map((r) => r.top)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
      fontSize: parseFloat(getComputedStyle(el).fontSize),
    };
    if (el.classList.contains('margin-guard')) marginGuard.push(name);
  }
  return { fontsOk, boxes, fields, geometry, marginGuard };
}
`})`;
