// v6 stage 3 headless check (section 11): 100 rounds, skip during payout, next round during payout,
// reload during a basket swap, frame rate per state.
// Chromium + SwiftShader software WebGL on a cloud VM: frame rates here are NOT phone or GPU numbers.
// Game time is advanced with the page's own update() at 60 steps per game second.
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright-core'); }
const exe = process.argv[2] || '/tmp/chromium';
const out = path.join(__dirname, 'results'), shots = path.join(__dirname, '..', 'docs', 'screenshots');
const URL = 'file://' + path.resolve(__dirname, '..', 'dist', 'marble-rush-v7.html');
const fpsOver = (page, ms) => page.evaluate(ms => new Promise(r => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else r(+(n / ((performance.now() - t0) / 1000)).toFixed(2)); })(); }), ms);
(async () => {
  const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const R = { note: 'Headless Chromium + SwiftShader software WebGL on a cloud VM. Not a phone, not a GPU.', generated: new Date().toISOString() };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(URL); await page.waitForTimeout(3000);
  const ev = (f, a) => page.evaluate(f, a);
  // settle the opening pour
  await ev(() => { const M = window.__marbleRush; for (let i = 0; i < 100 && (M.census().pour || M.census().pourFlights); i++) M.advance(0.1); M.advance(1); });

  // 1. 100 rounds with real launches at varied pull strength
  R.rounds = await ev(() => {
    const M = window.__marbleRush; let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const out = { played: 0, wins: 0, startBal: M.S.balance, bad: [], gameSeconds: 0, stuck: 0, ended: null };
    for (let r = 0; r < 100; r++) {
      if (M.G.phase === 'over') { out.ended = 'over at round ' + r; break; }
      const b0 = M.S.balance; M.pressStart(); let t = 0;
      while (M.G.phase !== 'ready' && t < 30) { const c = M.advance(0.1); t += 0.1; if (!c.ok) out.bad.push([r, 'pre', c]); if (M.G.phase === 'idle' && t > 3) M.pressStart(); }
      if (M.G.phase !== 'ready') { out.stuck++; continue; }
      M.launchWith(0.3 + 0.65 * rnd());
      let t2 = 0;
      while (M.G.phase !== 'idle' && M.G.phase !== 'over' && t2 < 90) {
        const c = M.advance(0.1); t2 += 0.1; if (!c.ok && out.bad.length < 5) out.bad.push([r, M.G.phase, c]);
        if (M.G.phase === 'result' && M.G.phaseT > 3) M.endRound();
      }
      while ((M.census().owed > 0 || M.T.hop) && t2 < 200) { M.advance(0.1); t2 += 0.1; }
      out.gameSeconds += t + t2; out.played++; if (M.S.balance > b0) out.wins++;
    }
    out.endBal = M.S.balance; out.final = M.census(); out.gameSeconds = +out.gameSeconds.toFixed(1);
    return out;
  });
  console.log('rounds', JSON.stringify(R.rounds).slice(0, 400));

  // 2. skip during a payout
  R.skip = await ev(() => {
    const M = window.__marbleRush; const before = M.census().total;
    M.payTest(400); M.advance(1.0); const mid = M.census(); M.finishPour(); let t = 0, bad = 0;
    while ((M.census().owed > 0 || M.T.hop || M.census().chuteFlights > 0) && t < 120) { const c = M.advance(0.1); t += 0.1; if (!c.ok) bad++; }
    M.advance(2); const c = M.census();
    return { before, owedAtSkip: mid.owed, gameSecondsAfterSkip: +t.toFixed(1), after: c.total, expected: before + 400, violations: bad, ok: c.ok && c.total === before + 400 };
  });
  console.log('skip', JSON.stringify(R.skip));

  // 3. next round pressed during a payout
  R.nextDuringPayout = await ev(() => {
    const M = window.__marbleRush; const before = M.S.balance;
    M.payTest(200); M.advance(0.6); const phaseBefore = M.G.phase; M.pressStart(); const phaseAfterPress = M.G.phase;
    let t = 0, bad = 0;
    while (M.G.phase !== 'ready' && t < 60) { const c = M.advance(0.1); t += 0.1; if (!c.ok) bad++; if (M.G.phase === 'idle' && M.T.startQueued) {} }
    const reached = M.G.phase; let win = 0;
    if (reached === 'ready') { const b = M.S.balance; M.launchWith(0.6); let t2 = 0; while (M.G.phase !== 'idle' && t2 < 90) { const c = M.advance(0.1); t2 += 0.1; if (!c.ok) bad++; if (M.G.phase === 'result' && M.G.phaseT > 3) M.endRound(); } }
    let t3 = 0; while ((M.census().owed > 0 || M.T.hop) && t3 < 120) { M.advance(0.1); t3 += 0.1; }
    M.advance(2); const c = M.census();
    return { before, phaseBefore, phaseAfterPress, queued: phaseAfterPress === 'idle', reached, after: c.balance, total: c.total, violations: bad, ok: c.ok };
  });
  console.log('next', JSON.stringify(R.nextDuringPayout));

  // 4. reload during a basket swap
  const swapState = await ev(() => {
    const M = window.__marbleRush; M.payTest(700); let t = 0;
    while (!M.T.swap && t < 200) { M.advance(0.1); t += 0.1; }
    return { swapping: !!M.T.swap, balance: M.S.balance, census: M.census(), gameSeconds: +t.toFixed(1) };
  });
  await page.reload(); await page.waitForTimeout(3000);
  const afterReload = await ev(() => { const M = window.__marbleRush; const a = M.census(); for (let i = 0; i < 300 && (M.census().owed > 0 || M.T.hop || M.census().pour); i++) M.advance(0.1); M.advance(2); return { atLoad: a, settled: M.census() }; });
  R.reloadDuringSwap = { swapState, afterReload, ok: afterReload.settled.ok && afterReload.settled.balance === swapState.balance };
  console.log('reloadSwap', JSON.stringify({ sw: swapState.swapping, bal: swapState.balance, after: afterReload.settled.balance, ok: R.reloadDuringSwap.ok }));

  // 5. frame rate by state (software graphics)
  const fps = {};
  await ev(() => window.__marbleRush.advance(1)); fps.idle = await fpsOver(page, 3000);
  await ev(() => window.__marbleRush.payTest(300)); fps.payout = await fpsOver(page, 3000);
  await ev(() => { const M = window.__marbleRush; for (let i = 0; i < 300 && (M.census().owed > 0 || M.T.hop); i++) M.advance(0.1); });
  await ev(() => window.__marbleRush.setBasketView(true)); await page.waitForTimeout(500); fps.basketView = await fpsOver(page, 3000);
  await ev(() => window.__marbleRush.setBasketView(false)); await page.waitForTimeout(500);
  await ev(() => { const M = window.__marbleRush; M.pressStart(); let t = 0; while (M.G.phase !== 'ready' && t < 30) { M.advance(0.1); t += 0.1; } M.launchWith(0.6); M.advance(0.4); });
  fps.ballInFlight = await fpsOver(page, 3000);
  await ev(() => { const M = window.__marbleRush; let t = 0; while (M.G.phase !== 'idle' && t < 60) { M.advance(0.1); t += 0.1; if (M.G.phase === 'result' && M.G.phaseT > 3) M.endRound(); } for (let i = 0; i < 300 && (M.census().owed > 0 || M.T.hop); i++) M.advance(0.1); M.advance(1.5); });
  await ev(() => { const b = document.querySelector('[data-act="replay"]'); b && b.click(); }); fps.replay = await fpsOver(page, 3000);
  fps.replayPhase = await ev(() => window.__marbleRush.G.phase);
  await page.mouse.click(195, 400); await ev(() => window.__marbleRush.advance(0.5));
  await ev(() => { const b = document.querySelector('[data-act="power"]'); b && b.click(); window.__marbleRush.advance(2); }); fps.powerOff = await fpsOver(page, 3000);
  R.fps = fps; console.log('fps', JSON.stringify(fps));
  R.finalCensus = await ev(() => window.__marbleRush.census());
  R.errors = errors;
  fs.writeFileSync(path.join(out, 'stage3-check.json'), JSON.stringify(R, null, 1));
  console.log('errors', errors.length, errors.slice(0, 3));
  await browser.close();
})();
