// live landing of marbles in the basket (headless Chromium + SwiftShader). Writes test/results/settle.json
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => localStorage.clear());
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v7.html')); await p.waitForTimeout(3000);
  const R = await p.evaluate(() => {
    const M = window.__marbleRush, X = M.R3.ext;
    for (let i = 0; i < 100 && (M.census().pour || M.census().pourFlights); i++) M.advance(0.1); M.advance(1);
    const before = M.census().total; const t0 = performance.now();
    M.payTest(450);                       // normal speed: fills the tray, then the basket, then one swap
    let maxActive = 0, t = 0, bad = 0, samples = [];
    while ((M.census().owed > 0 || M.census().chuteFlights > 0 || X.activeBodies() > 0 || M.T.swap) && t < 400) {
      const c = M.advanceLive(0.25); t += 0.25; if (!c.ok) bad++;
      const a = X.activeBodies(); if (a > maxActive) maxActive = a; if (samples.length < 40 && a) samples.push([+t.toFixed(2), a]);
    }
    M.advanceLive(2);
    const c = M.census(), st = X.settleStats;
    return { before, win: 450, after: c.total, exact: c.total === before + 450, baskets: c.baskets, overCap: c.baskets.filter(n => n > 300).length,
      gameSeconds: t, wallMs: Math.round(performance.now() - t0), violations: bad, activeAtEnd: X.activeBodies(), maxActiveSeen: maxActive,
      stats: Object.assign({}, st, { avgSettleSec: +(st.sumT / Math.max(1, st.slept)).toFixed(3) }), piles: X.pileCheck(), samples: samples.slice(0, 12) };
  });
  R.skipAfterFree = await p.evaluate(() => {
    const M = window.__marbleRush, X = M.R3.ext; const before = M.census().total; X.settleStats.quickPlaced = X.settleStats.slotPlaced = 0;
    M.payTest(1000); M.advanceLive(1); M.finishPour();
    const t0 = performance.now(); M.advanceLive(1 / 60); const firstFrameMs = +(performance.now() - t0).toFixed(1);
    M.advanceLive(4); const c = M.census();
    return { before, after: c.total, exact: c.total === before + 1000, baskets: c.baskets, firstFrameAfterSkipMs: firstFrameMs, quickPlaced: X.settleStats.quickPlaced, slotPlaced: X.settleStats.slotPlaced, piles: X.pileCheck() };
  });
  R.errors = errs; fs.writeFileSync(path.resolve(__dirname, 'results/settle.json'), JSON.stringify(R, null, 1)); console.log(JSON.stringify(R));
  await b.close();
})();
