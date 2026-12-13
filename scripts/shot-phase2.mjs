// Phase 2 screenshots: menu, race start, mid-race (via ?shot autopilot).
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
await page.waitForTimeout(4000);
await page.screenshot({ path: 'screenshots/phase2-menu.png' });
try {
  await page.getByText('Play', { exact: false }).first().click();
  await page.waitForTimeout(1200);
  await page.getByText(/Race!/).first().click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'screenshots/phase2-race-start.png' });
  await page.waitForTimeout(14000);
  await page.screenshot({ path: 'screenshots/phase2-midrace.png' });
  await page.waitForTimeout(12000);
  await page.screenshot({ path: 'screenshots/phase2-midrace2.png' });
} catch (e) { errors.push('flow: ' + e.message); }
console.log('pageerrors:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
