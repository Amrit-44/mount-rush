import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
await page.waitForTimeout(6000);
const m = await page.evaluate(() => {
  const o = document.querySelector('.menu-outfit')?.getBoundingClientRect();
  const root = document.querySelector('.menu-root');
  const btns = [...document.querySelectorAll('.menu-col .menu-btn')].map(b => Math.round(b.getBoundingClientRect().height));
  return { outfitBottom: o && Math.round(o.bottom), outfitTop: o && Math.round(o.top), innerH: window.innerHeight,
    scrollH: root?.scrollHeight, clientH: root?.clientHeight, btnHeights: btns };
});
console.log('measure', JSON.stringify(m));
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-mobile-lobby-r8.png' });
console.log('pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
