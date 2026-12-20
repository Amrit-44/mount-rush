// Responsive audit: lobby + race HUD at phone/tablet/desktop sizes.
// Usage: node scripts/shot-responsive.mjs <prefix>   (preview on :4173)
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const prefix = process.argv[2] || 'resp';
const sizes = [
  ['phone-land', 844, 390, true], ['phone-land2', 915, 412, true],
  ['phone-port', 390, 844, true], ['tablet', 1024, 768, true],
  ['tablet2', 1180, 820, false], ['desktop', 1280, 720, false],
];
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
for (const [name, w, h, touch] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
  await page.waitForTimeout(3500);
  await page.screenshot({ timeout: 90000, path: `screenshots/${prefix}-${name}-lobby.png` });
  // into race: Play -> Race!
  await page.getByText('Play', { exact: false }).first().click({ force: true }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.getByText(/Race!/).first().click({ force: true }).catch(() => {});
  await page.waitForTimeout(6000);
  const audit = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const els = [...document.querySelectorAll('.hud-panel,.hud-boost-wrap,.hud-speedo-wrap,.touch-btn,.hud-toasts,.minimap,.hud-minimap-wrap')];
    const boxes = els.map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className.toString().slice(0, 40), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })
      .filter((b) => b.w > 0 && b.h > 0);
    // centre occupancy: HUD area inside central 50%x50% box
    const cx0 = vw * .25, cx1 = vw * .75, cy0 = vh * .25, cy1 = vh * .75;
    let centre = 0;
    for (const b of boxes) {
      const ox = Math.max(0, Math.min(b.x + b.w, cx1) - Math.max(b.x, cx0));
      const oy = Math.max(0, Math.min(b.y + b.h, cy1) - Math.max(b.y, cy0));
      centre += ox * oy;
    }
    const overlaps = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 4 && oy > 4) overlaps.push(`${a.cls} <> ${b.cls} ${Math.round(ox)}x${Math.round(oy)}`);
    }
    const offscreen = boxes.filter((b) => b.x < -2 || b.y < -2 || b.x + b.w > vw + 2 || b.y + b.h > vh + 2);
    return { vw, vh, centrePct: +(100 * centre / ((cx1 - cx0) * (cy1 - cy0))).toFixed(1), overlaps: overlaps.slice(0, 6), offscreen, boxes };
  });
  console.log(name, JSON.stringify(audit));
  await page.screenshot({ timeout: 90000, path: `screenshots/${prefix}-${name}-race.png` });
  if (errors.length) console.log(name, 'pageerrors', errors.slice(0, 3));
  await ctx.close();
}
await browser.close();
