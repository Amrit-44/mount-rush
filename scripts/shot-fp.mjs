// In-game first-person proof screenshots (1280x720) via ?shot&fp autopilot.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
await page.goto('http://127.0.0.1:4173/?shot=1&fp=1', { waitUntil: 'load' });
await page.waitForTimeout(4000);
await page.getByText('Play', { exact: false }).first().click({ force: true });
await page.waitForTimeout(1000);
await page.getByText(/Race!/).first().click({ force: true });
const state = () => page.evaluate(() => {
  const r = window.__mrRace; if (!r) return null;
  const s = r.locals[0].r.sim;
  return { s: Math.round(s.s), v: Math.round(s.v * 3.6), grounded: s.grounded, boosting: s.boosting, steer: +s.steerSm.toFixed(2), state: s.state };
});
const shot = async (name) => { console.log(name, JSON.stringify(await state())); await page.screenshot({ timeout: 90000, path: `screenshots/${name}.png` }); };
await page.waitForTimeout(2500); await shot('prod-fp2-start');
await page.waitForTimeout(9000); await shot('prod-fp2-carve');
// force a jump through the real sim input path (jump buffer), capture air
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(300, 0, r.track); s.v = 28; s.state = 'racing'; s.jumpBuf = 0.14; });
await page.waitForTimeout(900); await shot('prod-fp2-air');
await page.waitForTimeout(4000);
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(520, 0, r.track); s.v = 30; s.state = 'racing'; s.boost = 100; s.boosting = true; });
await page.waitForTimeout(900); await shot('prod-fp2-boost');
await page.waitForTimeout(12000); await shot('prod-fp2-midrace');
// near checkpoint arch in FP (teleport via sim place, screenshot-only)
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(392, 0, r.track); s.v = 26; s.state = 'racing'; });
await page.waitForTimeout(1800); await shot('prod-fp2-arch');
// third-person full-res composition shot for target comparison
await page.keyboard.press('KeyC');
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(352, 0, r.track); s.v = 26; s.state = 'racing'; });
await page.waitForTimeout(2500); await shot('prod-env-midrace-full');
console.log('pageerrors:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
