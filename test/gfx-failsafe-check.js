// fail-safe rendering: forced drawing errors, a forced shader error and a lost context. Writes test/results/gfx-failsafe.json
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v7.html')); await p.evaluate(() => localStorage.clear());
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v7.html')); await p.waitForTimeout(4000);
  const R = {};
  const state = () => p.evaluate(() => { const M = window.__marbleRush, n = document.getElementById('gfxNote'); return { quality: M.R3.quality, plain: M.R3.gfx.plainLevel, note: n && n.style.display !== 'none' ? n.textContent : '', frames: M.perf.frames }; });
  R.start = await state();
  // 1) three drawing errors in a row
  await p.evaluate(() => { const r = window.__marbleRush.R3.renderer, orig = r.render.bind(r); let n = 0; r.render = function (s, c) { if (n++ < 3) throw new Error('forced draw error ' + n); return orig(s, c); }; });
  await p.waitForTimeout(6000); R.afterDrawErrors = await state();
  // 2) a shader that fails to compile (reported through the renderer's shader-error hook)
  await p.evaluate(() => { window.__marbleRush.R3.gfx.shaderError = 'forced shader error'; }); await p.waitForTimeout(4000); R.afterShaderError = await state();
  // 3) lost and restored GPU context
  const ok = await p.evaluate(() => { const ext = window.__marbleRush.R3.renderer.getContext().getExtension('WEBGL_lose_context'); if (!ext) return false; ext.loseContext(); setTimeout(() => ext.restoreContext(), 1500); return true; });
  await p.waitForTimeout(1000); R.whileLost = Object.assign({ hasExt: ok }, await state());
  await p.waitForTimeout(9000); R.afterRestoreReloaded = await state();
  await p.screenshot({ path: path.resolve(__dirname, '../docs/screenshots/s3-failsafe-plain.png'), timeout: 120000 });
  const f0 = R.afterRestoreReloaded.frames; await p.waitForTimeout(3000); R.stillRunning = (await state()).frames > f0;
  R.errors = errs; fs.writeFileSync(path.resolve(__dirname, 'results/gfx-failsafe.json'), JSON.stringify(R, null, 1)); console.log(JSON.stringify(R, null, 1));
  await b.close();
})();
