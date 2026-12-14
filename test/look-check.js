// classic vs realistic look check: realistic draws nothing on the overlay canvas during a big win.
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v7.html')); await p.waitForTimeout(3000);
  const R = {};
  for (const look of ['classic', 'real']) {
    R[look] = await p.evaluate(async look => {
      const M = window.__marbleRush; M.setLook(look);
      for (let i = 0; i < 100 && (M.census().pour || M.census().pourFlights); i++) M.advance(0.1);
      M.pressStart(); let t = 0; while (M.G.phase !== 'ready' && t < 30) { M.advance(0.1); t += 0.1; }
      M.G.litSet = new Set([0,1,2,3,4,5,6,7,8,9,10,11]); M.G.mult = 10; M.launchWith(0.62);
      t = 0; while (M.G.phase !== 'result' && t < 60) { M.advance(0.1); t += 0.1; }
      M.advance(0.6);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cv = [...document.querySelectorAll('canvas')].find(c => c.getContext && !c.__three && c.getContext('2d'));
      let ink = -1;
      if (cv) { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; ink = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++; }
      const r = { phase: M.G.phase, floaters: M.G.floaters.length, particles: M.G.particles.length, banner: !!M.G.banner, overlayPixels: ink };
      let t2 = 0; while (M.G.phase !== 'idle' && t2 < 60) { M.advance(0.1); t2 += 0.1; if (M.G.phase === 'result' && M.G.phaseT > 3) M.endRound(); }
      for (let i = 0; i < 400 && (M.census().owed > 0 || M.T.hop); i++) M.advance(0.1);
      r.censusOk = M.census().ok; return r;
    }, look);
  }
  R.errors = errs; fs.writeFileSync(path.resolve(__dirname, 'results/look-check.json'), JSON.stringify(R, null, 1)); console.log(JSON.stringify(R));
  await p.screenshot({ path: path.resolve(__dirname, '../docs/screenshots/s3-realistic-look.png') });
  await b.close();
})();
