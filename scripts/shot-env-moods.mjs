// Peak/valley environment-mood proof (resume-check QA): seeds career medals
// in this throwaway browser profile only, so quick-race peak/valley courses
// unlock; normal play/save untouched. Teleport is screenshot-only (?shot).
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  const medals = {}; for (let i = 0; i < 21; i++) medals['e' + i] = 3;
  localStorage.setItem('powder-rush-save-v1', JSON.stringify({ v: 1, coins: 100, xp: 0, medals }));
});
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
for (const [course, file] of [['Icicle Pass', 'prod-env-peak'], ['Powder Basin', 'prod-env-valley']]) {
  await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
  await page.waitForTimeout(4000);
  await page.getByText('Play', { exact: false }).first().click({ force: true });
  await page.waitForTimeout(1200);
  await page.getByText(course, { exact: true }).first().click({ force: true });
  await page.waitForTimeout(600);
  await page.getByText(/Race!/).first().click({ force: true });
  await page.waitForTimeout(6000);
  await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(650, 0, r.track); s.v = 27; s.state = 'racing'; });
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; return { s: Math.round(s.s), v: Math.round(s.v * 3.6), state: s.state }; });
  console.log(course, JSON.stringify(st));
  await page.screenshot({ timeout: 90000, path: `screenshots/${file}.png` });
}
console.log('pageerrors:', JSON.stringify(errors.slice(0, 6)));
await browser.close();
