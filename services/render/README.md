# @hamdam/render

قالب‌های HTML/CSS و رندر PNG با Playwright (Chromium). جزئیات: [ADR-005](../../docs/adr/005-render-html-playwright.md).

```ts
const r = new Renderer();
const out = await r.render({
  template: 'short',
  format: 'square',
  fields: { 'content.fa.title': '…', 'cards.0.fa': '…', 'cards.0.fr': '…' },
  meta: { index: 0, total: 3 },
});
out.png;
out.sha256;
out.producedText;
out.geometry;
out.boxes;
```

- `planOutputs(payload, format)` / `formatsFor(type)` — چه فایل‌هایی برای هر نوع خبر ساخته می‌شود.
- خطاها (`RenderError.code`): `TEXT_OVERFLOW`، `MARGIN_VIOLATION`، `OUT_OF_CANVAS`، `FONT_NOT_LOADED`، `UNSUPPORTED`.
- تست‌ها: ابعاد، ثبات hash، RTL و اتصال حروف، اندازه ثابت کاور، حاشیه ۴۸px، کوچک‌سازی خبر کوتاه، مقایسه پیکسلی با تصاویر مرجع (`UPDATE_REFS=1 pnpm test` برای به‌روزرسانی).
- IRANSansX: فایل‌های woff2 را در `assets/fonts` بگذارید؛ در غیر این صورت Vazirmatn.
