// Round 7 forest-vista proof: default (forest) course mid-race captures at two
// spots, screenshot-only teleport in throwaway profile; save/play untouched.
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
for (const [s, file] of [[420, 'prod-forest-r7-a'], [900, 'prod-forest-r7-b']]) {
  await page.evaluate((ss) => { const r = window.__mrRace; const sim = r.locals[0].r.sim; sim.place(ss, 0, r.track); sim.v = 27; sim.state = 'racing'; }, s);
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => { const r = window.__mrRace; const sim = r.locals[0].r.sim; return { s: Math.round(sim.s), v: Math.round(sim.v * 3.6), state: sim.state, calls: r.renderer.info.render.calls, tris: r.renderer.info.render.triangles }; });
  console.log(file, JSON.stringify(st));
  await page.screenshot({ timeout: 90000, path: `screenshots/${file}.png` });
}
console.log('pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
