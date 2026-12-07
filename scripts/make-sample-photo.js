// Generates assets/samples/photo-1.jpg (abstract placeholder photo; no third-party imagery).
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1200 } });
  await p.setContent(`<body style="margin:0"><svg width="1600" height="1200" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6b36b"/><stop offset=".55" stop-color="#e2735a"/><stop offset="1" stop-color="#6b3b5e"/></linearGradient>
  <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3d63"/><stop offset="1" stop-color="#2a2238"/></linearGradient>
  <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2c4a"/><stop offset="1" stop-color="#17131f"/></linearGradient></defs>
  <rect width="1600" height="1200" fill="url(#sky)"/>
  <circle cx="1120" cy="430" r="120" fill="#ffe2a8" opacity=".9"/>
  <path d="M0 760 L220 520 L380 650 L600 400 L820 640 L1000 500 L1220 690 L1420 520 L1600 640 L1600 1200 L0 1200Z" fill="url(#m1)"/>
  <path d="M0 900 L260 720 L520 860 L760 700 L1040 880 L1300 760 L1600 900 L1600 1200 L0 1200Z" fill="url(#m2)"/>
  ${Array.from({ length: 14 }, (_, i) => `<rect x="${120 + i * 100}" y="${960 - ((i * 37) % 90)}" width="60" height="${240 + ((i * 37) % 90)}" fill="#120f18" opacity=".9"/><rect x="${135 + i * 100}" y="${990 - ((i * 37) % 90)}" width="12" height="16" fill="#ffd27a" opacity=".8"/>`).join('')}
  </svg></body>`);
  await p.screenshot({ path: process.argv[2], type: 'jpeg', quality: 86 });
  await b.close();
})();
