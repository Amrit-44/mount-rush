import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:4173/?shot', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.getByText('Play', { exact: false }).first().click({ force: true, timeout: 90000 });
await page.waitForTimeout(900);
await page.getByText(/Race!/).first().click({ force: true, timeout: 90000 });
let done = false;
for (let i = 0; i < 48 && !done; i++) {
  await page.waitForTimeout(5000);
  done = await page.evaluate(() => /VICTORY|PODIUM|FINISHED|DNF|RUN OVER/.test(document.body.innerText)).catch(() => false);
  if (i % 6 === 5) console.log('poll', i + 1, 'done', done);
}
await page.waitForTimeout(1200);
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-results.png' });
console.log('results reached:', done, 'pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
