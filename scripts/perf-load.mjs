// Load / click-latency / frame-pacing profile (performance round).
// Serves playable/index.html locally, CPU-throttles 4x to approximate a
// modest device, headless SwiftShader (frame ms is a floor, not real GPU).
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const html = fs.readFileSync(new URL('../playable/index.html', import.meta.url));
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); });
await new Promise((r) => server.listen(4179, '127.0.0.1', r));
const throttle = Number(process.argv[2] ?? 4);
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
await page.addInitScript(() => {
  window.__lt = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch {}
});
const cdp = await ctx.newCDPSession(page);
if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
const t0 = Date.now();
await page.goto('http://127.0.0.1:4179/?shot=1', { waitUntil: 'commit' });
await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b=>/play/i.test(b.textContent)), null, {timeout:30000}); console.log('play visible');
const playVisibleMs = Date.now() - t0;
await page.waitForTimeout(4000);
const load = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const fcp = performance.getEntriesByName('first-contentful-paint')[0];
  return {
    responseEnd: Math.round(nav.responseEnd), domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
    loadEvent: Math.round(nav.loadEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null,
    longTasks: window.__lt, longTaskTotal: window.__lt.reduce((a, b) => a + b, 0),
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
  };
});
async function frameStats(label, ms = 2500) {
  return page.evaluate((dur) => new Promise((res) => {
    const deltas = []; let last = performance.now(); const start = last;
    const tick = (t) => { deltas.push(t - last); last = t; if (t - start < dur) requestAnimationFrame(tick); else {
      deltas.shift(); deltas.sort((a, b) => a - b);
      const q = (p) => Math.round(deltas[Math.min(deltas.length - 1, Math.floor(deltas.length * p))] * 10) / 10;
      res({ frames: deltas.length, medianMs: q(0.5), p95Ms: q(0.95), maxMs: q(1), over50: deltas.filter((d) => d > 50).length });
    } };
    requestAnimationFrame(tick);
  }), ms).then((s) => ({ label, ...s }));
}
async function clickText(label, text, nth = 0) {
  const start = Date.now();
  const ok = await page.evaluate(([t, n]) => {
    const els = [...document.querySelectorAll('button,[role=button]')].filter((b) => b.textContent.toLowerCase().includes(t.toLowerCase()));
    if (!els[n]) return false; const a = performance.now(); els[n].click(); return Math.round(performance.now() - a);
  }, [text, nth]);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  console.log(label, ok, Date.now() - start);
  return { label, ok, ms: Date.now() - start };
}
const clicks = [];
const lobbyFrames = await frameStats('lobby');
clicks.push(await clickText('main->quick', 'Quick race'));
clicks.push(await clickText('quick->main(back)', 'Back'));
clicks.push(await clickText('main->garage', 'Characters, outfits'));
await page.waitForTimeout(800);
clicks.push(await clickText('garage character preview', 'Preview', 1));
clicks.push(await clickText('garage outfits tab', 'Outfits'));
await page.waitForTimeout(500);
clicks.push(await clickText('garage->main(back)', 'Back'));
clicks.push(await clickText('main->settings', 'Settings'));
await page.waitForTimeout(400);
clicks.push(await clickText('settings->main(back)', 'Back'));
const raceStart = Date.now();
await clickText('race: main->quick', 'Quick race');
await page.waitForTimeout(300);
await clickText('race: Race!', 'Race!');
await page.waitForFunction(() => window.__mrRace, null, { timeout: 30000 });
const raceInitMs = Date.now() - raceStart;
await page.waitForTimeout(2500);
await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(650, 0, r.track); s.v = 27; s.state = 'racing'; });
await page.waitForTimeout(1500);
const raceFrames = await frameStats('race');
const raceInfo = await page.evaluate(() => {
  const r = window.__mrRace; const i = r.renderer.info;
  return { calls: i.render.calls, tris: i.render.triangles, programs: i.programs?.length, geometries: i.memory.geometries, textures: i.memory.textures, dynScale: r.dynScale, pixelRatio: r.renderer.getPixelRatio(), longTasks: window.__lt.slice(-10) };
});
console.log(JSON.stringify({ throttle, htmlKB: Math.round(html.length / 1024), playVisibleMs, load, lobbyFrames, clicks, raceInitMs, raceFrames, raceInfo, errors: errors.slice(0, 3) }, null, 1));
await browser.close(); server.close();
