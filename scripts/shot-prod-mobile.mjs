// Production mobile QA (resume-check round 5): portrait lobby/garage/race HUD
// at 390x844 — spec QA list includes mobile, no prod proof existed before.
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
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-mobile-lobby.png' });
await page.getByText('Store', { exact: false }).first().click({ force: true });
await page.waitForTimeout(3500);
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-mobile-garage.png' });
await page.getByText('Back', { exact: false }).first().click({ force: true });
await page.waitForTimeout(1500);
await page.getByText('Play', { exact: false }).first().click({ force: true });
await page.waitForTimeout(1500);
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-mobile-course.png' });
await page.getByText(/Race!/).first().click({ force: true });
await page.waitForTimeout(9000);
const st = await page.evaluate(() => { const r = window.__mrRace; if (!r) return null; const s = r.locals[0].r.sim; return { s: Math.round(s.s), v: Math.round(s.v * 3.6), state: s.state }; });
console.log('race state', JSON.stringify(st));
await page.screenshot({ timeout: 90000, path: 'screenshots/prod-mobile-hud.png' });
console.log('pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
