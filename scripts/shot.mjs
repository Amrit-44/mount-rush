// Headless screenshots using existing Playwright Chromium (no downloads).
// Usage: node scripts/shot.mjs <prefix>   e.g. baseline / after
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const prefix = process.argv[2] || 'shot';
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
await page.waitForTimeout(3500);
await page.screenshot({ path: `screenshots/${prefix}-menu.png` });
try {
  await page.getByText('Play', { exact: false }).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `screenshots/${prefix}-quickmenu.png` });
  await page.getByText(/Race!/).first().click();
  await page.waitForTimeout(9000); // countdown
  await page.screenshot({ path: `screenshots/${prefix}-race-start.png` });
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(10000);
  await page.screenshot({ path: `screenshots/${prefix}-race-6s.png` });
  await page.keyboard.down('Shift');
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `screenshots/${prefix}-race-12s.png` });
  await page.keyboard.up('ArrowUp');
} catch (e) { errors.push('flow: ' + e.message); }
console.log('console/page errors:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
