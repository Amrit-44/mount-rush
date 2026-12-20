// Round 9 spray-contrast proof: carve (offset start, autopilot steers back)
// + straight boost roost, screenshot-only teleport, throwaway profile.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
await page.waitForTimeout(4000);
await page.getByText('Play', { exact: false }).first().click({ force: true });
await page.waitForTimeout(1200);
await page.getByText(/Race!/).first().click({ force: true });
await page.waitForTimeout(6000);
for (const [label, s, d, wait] of [['prod-spray-r9-carve', 420, 5, 1600], ['prod-spray-r9-boost', 700, 0, 2200]]) {
  await page.evaluate(([ss, dd]) => { const r = window.__mrRace; const sim = r.locals[0].r.sim; sim.place(ss, dd, r.track); sim.v = 30; sim.state = 'racing'; }, [s, d]);
  await page.waitForTimeout(wait);
  const st = await page.evaluate(() => { const r = window.__mrRace; const sim = r.locals[0].r.sim; return { s: Math.round(sim.s), d: +sim.d.toFixed(1), v: Math.round(sim.v * 3.6), phi: +sim.phi.toFixed(2), steer: +sim.steerSm.toFixed(2), boosting: sim.boosting, state: sim.state }; });
  console.log(label, JSON.stringify(st));
  await page.screenshot({ timeout: 90000, path: `screenshots/${label}.png` });
}
console.log('pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
