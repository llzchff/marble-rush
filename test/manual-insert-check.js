// manual insert check (headless Chromium + SwiftShader). Writes test/results/manual-insert.json
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v7.html')); await p.waitForTimeout(3000);
  const R = {};
  R.a = await p.evaluate(() => { const M = window.__marbleRush; for (let i = 0; i < 100 && (M.census().pour || M.census().pourFlights); i++) M.advance(0.1); M.advance(1);
    M.setInsertMode('manual'); const c0 = M.census();
    M.pressStart(); const phaseNoInsert = M.G.phase;
    for (let i = 0; i < 7; i++) { M.insertOne(); M.advance(0.15); }
    const mid = M.census(); M.advance(3); const after = M.census();
    M.pressStart(); let t = 0; while (M.G.phase !== 'ready' && t < 30) { M.advance(0.1); t += 0.1; }
    return { start: c0.balance, phaseWithoutInsert: phaseNoInsert, afterSeven: { balance: mid.balance, pending: mid.pending, ok: mid.ok }, settled: { inserting: after.inserting, ok: after.ok }, bet: M.S.bet, phase: M.G.phase }; });
  await p.evaluate(() => document.querySelector('#insertBtn') && 0);
  R.visible = await p.evaluate(() => getComputedStyle(document.getElementById('insertBtn')).display);
  // insert 3 more then reload: inserted marbles come back
  R.reload = await p.evaluate(() => { const M = window.__marbleRush; M.launchWith(0.6); let t = 0; while (M.G.phase !== 'idle' && t < 90) { M.advance(0.1); t += 0.1; if (M.G.phase === 'result' && M.G.phaseT > 3) M.endRound(); } for (let i = 0; i < 300 && (M.census().owed > 0 || M.T.hop); i++) M.advance(0.1); M.advance(2);
    for (let i = 0; i < 3; i++) { M.insertOne(); M.advance(0.1); } const c = M.census(); return { balance: c.balance, pending: c.pending, total: c.total }; });
  await p.screenshot({ path: path.resolve(__dirname, '../docs/screenshots/s3-manual-insert.png') });
  await p.reload(); await p.waitForTimeout(3000);
  R.afterReload = await p.evaluate(() => { const M = window.__marbleRush; M.advance(3); const c = M.census(); return { balance: c.balance, total: c.total, ok: c.ok, mode: getComputedStyle(document.getElementById('insertBtn')).display }; });
  R.errors = errs;
  fs.writeFileSync(path.resolve(__dirname, 'results/manual-insert.json'), JSON.stringify(R, null, 1)); console.log(JSON.stringify(R));
  await b.close();
})();
