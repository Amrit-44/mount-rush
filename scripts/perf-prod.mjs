// Production performance gate (resume-check round 6): draw calls / triangles /
// fps per quality tier, mid-course, headless SwiftShader (fps is a floor, not
// a real-GPU claim; calls/tris are GPU-independent). Throwaway profile only.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/tacoma-short-v2/project/package.json');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
for (const quality of ['low', 'medium', 'high']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((q) => {
    localStorage.setItem('powder-rush-save-v1', JSON.stringify({ v: 1, coins: 100, xp: 0, settings: { quality: q } }));
  }, quality);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/*', (r) => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await page.goto('http://127.0.0.1:4173/?shot=1', { waitUntil: 'load' });
  await page.waitForTimeout(4000);
  await page.getByText('Play', { exact: false }).first().click({ force: true });
  await page.waitForTimeout(1200);
  await page.getByText(/Race!/).first().click({ force: true });
  await page.waitForTimeout(6000);
  await page.evaluate(() => { const r = window.__mrRace; const s = r.locals[0].r.sim; s.place(650, 0, r.track); s.v = 27; s.state = 'racing'; });
  await page.waitForTimeout(4000);
  const m = await page.evaluate(() => new Promise((res) => {
    const r = window.__mrRace;
    const samples = [];
    let frames = 0; const t0 = performance.now();
    const tick = () => {
      frames++;
      const i = r.renderer.info;
      samples.push({ calls: i.render.calls, tris: i.render.triangles, lines: i.render.lines, points: i.render.points });
      if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
      else {
        let meshes = 0, instanced = 0, instances = 0;
        r.scene.traverse((o) => { if (o.isMesh) meshes++; if (o.isInstancedMesh) { instanced++; instances += o.count; } });
        const avg = (k) => Math.round(samples.reduce((a, s) => a + s[k], 0) / samples.length);
        res({
          fpsSwiftShader: Math.round(frames / ((performance.now() - t0) / 1000) * 10) / 10,
          gameFps: Math.round(r.fps), dynScale: r.dynScale,
          callsAvg: avg('calls'), callsMax: Math.max(...samples.map((s) => s.calls)),
          trisAvg: avg('tris'), linesAvg: avg('lines'), pointsAvg: avg('points'),
          programs: r.renderer.info.programs?.length ?? null,
          geometries: r.renderer.info.memory.geometries, textures: r.renderer.info.memory.textures,
          sceneMeshes: meshes, instancedMeshes: instanced, instances,
          pixelRatio: r.renderer.getPixelRatio(),
        });
      }
    };
    requestAnimationFrame(tick);
  }));
  console.log(quality, JSON.stringify(m), 'pageerrors:', JSON.stringify(errors.slice(0, 3)));
  await ctx.close();
}
await browser.close();
