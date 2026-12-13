// Production env screenshots via ?shot autopilot (DOM-click, lobby UI proof).
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
const clickText = async (re) => page.evaluate((src) => {
  const rx = new RegExp(src, 'i');
  const els = [...document.querySelectorAll('button, [role=button], a, div, span')];
  const el = els.filter(e => rx.test(e.textContent || '') && (e.textContent || '').length < 80)
    .sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)[0];
  if (!el) return 'not-found';
  el.click(); return 'clicked:' + (el.textContent || '').slice(0, 60);
}, re.source);
await page.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
await page.waitForTimeout(5000);
console.log(await clickText(/PLAY/));
await page.waitForTimeout(1500);
console.log('screen2:', (await page.evaluate(() => document.body.innerText)).slice(0, 500).replace(/\n/g, ' | '));
console.log(await clickText(/RACE/));
await page.waitForTimeout(3500);
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-env-start.png' });
await page.waitForTimeout(20000);
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-env-midrace.png' });
console.log('pageerrors:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
