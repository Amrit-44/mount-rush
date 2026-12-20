// Resume-check QA captures: FP framing (ski tips/poles clear of HUD) and a
// real results screen, reached by screenshot-only teleport near the finish
// (headless SwiftShader game time runs far slower than real time, so a full
// race never finishes in a capture session). Normal play/save unaffected:
// teleports only move the sim in this throwaway browser profile.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
await page.goto('http://127.0.0.1:4173/?shot=1&fp=1', { waitUntil: 'load' });
await page.waitForTimeout(4000);
await page.getByText('Play', { exact: false }).first().click({ force: true });
await page.waitForTimeout(1000);
await page.getByText(/Race!/).first().click({ force: true });
await page.waitForTimeout(6000);
const state = () => page.evaluate(() => {
  const r = window.__mrRace; if (!r) return null;
  const s = r.locals[0].r.sim;
  return { s: Math.round(s.s), len: r.track.length, v: Math.round(s.v * 3.6), grounded: s.grounded, boosting: s.boosting, state: s.state };
});
const shot = async (name) => { console.log(name, JSON.stringify(await state())); await page.screenshot({ timeout: 90000, path: `screenshots/${name}.png` }); };
// isolated FP carve/boost/air (teleport clear of the pack)
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(520, 0, r.track); s.v = 30; s.state = 'racing'; s.boost = 100; s.boosting = true; });
await page.waitForTimeout(1500); await shot('prod-fp3-boost');
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(300, 0, r.track); s.v = 28; s.state = 'racing'; s.jumpBuf = 0.14; });
await page.waitForTimeout(1200); await shot('prod-fp3-air');
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(700, 0, r.track); s.v = 26; s.state = 'racing'; });
await page.waitForTimeout(2500); await shot('prod-fp3-carve');
// results: teleport just before the finish line and cross it for real
await page.keyboard.press('KeyC'); // back to third person for the finish
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(r.track.finishS - 60, 0, r.track); s.v = 30; s.state = 'racing'; });
let done = false;
for (let i = 0; i < 36 && !done; i++) {
  await page.waitForTimeout(5000);
  done = await page.evaluate(() => /VICTORY|PODIUM|FINISHED|DNF|RUN OVER|RESULTS/.test(document.body.innerText)).catch(() => false);
  console.log('results poll', i + 1, 'done', done, JSON.stringify(await state().catch(() => null)));
}
await page.waitForTimeout(1500);
await page.screenshot({ timeout: 90000, animations: 'disabled', path: 'screenshots/prod-results2.png' });
console.log('results reached:', done, 'pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
