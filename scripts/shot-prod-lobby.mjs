// Production lobby/garage/HUD/results screenshots (existing Playwright Chromium).
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1152, height: 648 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
await page.waitForTimeout(6000); // lobby orbit + Sculta GLB loads
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-lobby.png' });
await page.getByText('Store', { exact: false }).first().click({ force: true, timeout: 90000 });
await page.waitForTimeout(3500);
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-garage.png' });
// drag-rotate the showroom
await page.mouse.move(330, 380); await page.mouse.down();
await page.mouse.move(520, 380, { steps: 14 }); await page.mouse.up();
await page.waitForTimeout(900);
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-garage-rotated.png' });
// race HUD + results via ?shot autopilot
await page.goto('http://127.0.0.1:4173/?shot', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.getByText('Play', { exact: false }).first().click({ force: true, timeout: 90000 });
await page.waitForTimeout(900);
await page.getByText(/Race!/).first().click({ force: true, timeout: 90000 });
await page.waitForTimeout(14000);
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-hud.png' });
let done = false;
for (let i = 0; i < 30 && !done; i++) {
  await page.waitForTimeout(5000);
  done = await page.evaluate(() => /VICTORY|PODIUM|FINISHED|DNF|RUN OVER/.test(document.body.innerText));
}
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-results.png' });
console.log('results reached:', done, 'pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
