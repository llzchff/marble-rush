// instant skip + quality switch (headless Chromium + SwiftShader). Writes test/results/skip-quality.json
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => localStorage.clear());
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v6.html')); await p.waitForTimeout(3000);
  const R = {};
  R.skip = await p.evaluate(() => {
    const M = window.__marbleRush; for (let i = 0; i < 100 && (M.census().pour || M.census().pourFlights); i++) M.advance(0.1); M.advance(1);
    const out = [];
    for (const win of [400, 1000, 2500]) {
      const before = M.census().total; M.payTest(win); M.advance(1.0); const atSkip = M.census();
      M.finishPour(); const right = M.census();
      let t = 0, bad = 0; while ((M.census().chuteFlights > 0 || M.census().dq > 0 || M.T.swap) && t < 30) { const c = M.advance(0.1); t += 0.1; if (!c.ok) bad++; }
      M.advance(2); const c = M.census();
      out.push({ win, before, owedAtSkip: atSkip.owed, owedRightAfterSkip: right.owed, inAirRightAfterSkip: right.chuteFlights, secondsUntilAllLanded: +t.toFixed(1), after: c.total, expected: before + win, baskets: c.baskets, full: c.full, overCap: c.baskets.filter(n => n > 300).length, violations: bad, ok: c.ok && c.total === before + win });
    }
    return out;
  });
  R.quality = [];
  for (const v of ['low', 'medium', 'high', 'auto']) {
    await p.evaluate(v => document.querySelector(`#optQuality [data-v="${v}"]`).click(), v); await p.waitForTimeout(800);
    R.quality.push(await p.evaluate(() => Object.assign(window.__marbleRush.quality(), { info: window.__marbleRush.R3.info() })));
  }
  R.errors = errs; fs.writeFileSync(path.resolve(__dirname, 'results/skip-quality.json'), JSON.stringify(R, null, 1)); console.log(JSON.stringify(R));
  await b.close();
})();
