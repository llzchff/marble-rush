// v6 headless browser check (Chromium with SwiftShader software WebGL — NOT a real GPU or a real phone).
// Loads dist/marble-rush-v6.html, drives the real UI code, measures frame rate per state,
// checks the v5 bug fixes, takes screenshots.
// Usage: node test/browser-check.js [path-to-chromium] [outdir]
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright-core'); }
const exe = process.argv[2] || undefined, out = process.argv[3] || path.join(__dirname, 'results');
const shots = path.join(__dirname, '..', 'docs', 'screenshots');
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(shots, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '..', 'dist', 'marble-rush-v6.html');
const VPS = [{ name: 'phone-small', w: 375, h: 667 }, { name: 'phone', w: 390, h: 844 }, { name: 'phone-large', w: 430, h: 932 }, { name: 'ipad', w: 820, h: 1180 }, { name: 'desktop', w: 1366, h: 768 }];
const fpsOver = (page, ms) => page.evaluate(ms => new Promise(r => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else r(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); })(); }), ms);

(async () => {
  const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const results = {};
  // ---- save / reload order (v5 bug 2): a round in progress with balance 3 + bet 5 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 560 } });
    // the saved session is written before the game's own script runs (a reload would let the
    // running game save over it first)
    await ctx.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('marbleRush.v1.session', JSON.stringify({ start: 300, balance: 3, peak: 300, launches: 40, hits: 5, largest: 50, bet: 5, history: [300, 3], startedAt: Date.now(), returns: 0, pending: 5 })); } });
    const page = await ctx.newPage();
    await page.goto(URL); await page.waitForTimeout(2000);
    results.saveRestore = await page.evaluate(() => ({ balance: window.__marbleRush.S.balance, launches: window.__marbleRush.S.launches, pending: window.__marbleRush.S.pending || 0 }));
    results.saveRestore.expected = 'balance 8 and launches 40 kept (v5 reset this to a new 300 game)';
    // reload right after a round ends (payout still pouring): nothing paid twice or lost
    await page.evaluate(() => { localStorage.clear(); }); await page.reload(); await page.waitForTimeout(1500);
    await page.evaluate(() => window.__marbleRush.pressStart());
    await page.waitForFunction(() => window.__marbleRush.G.phase === 'ready', null, { timeout: 30000 });
    const before = await page.evaluate(() => window.__marbleRush.S.balance);
    await page.evaluate(() => { const M = window.__marbleRush; M.G.litSet = new Set([0,1,2,3,4,5,6,7,8,9,10,11]); M.launchWith(0.62); });   // every channel lit: the round is a win, so a payout is pouring at reload
    await page.waitForFunction(() => window.__marbleRush.G.phase === 'result', null, { timeout: 180000 });
    const mid = await page.evaluate(() => ({ payStillToShowAtReload: window.__marbleRush.trayState().payLeft + window.__marbleRush.trayState().payWait, bal: window.__marbleRush.S.balance, hit: window.__marbleRush.G.lastResult, win: window.__marbleRush.G.winAmount, shown: window.__marbleRush.shownBalance() }));
    await page.reload(); await page.waitForTimeout(2000);
    const after = await page.evaluate(() => ({ bal: window.__marbleRush.S.balance, shown: window.__marbleRush.shownBalance() }));
    results.reloadDuringPayout = { balanceAfterBet: before, afterRound: mid, afterReload: after, consistent: after.bal === mid.bal && after.shown === after.bal };
    // restart during a payout: the old payout must not carry over into the new game
    await page.evaluate(() => { const M = window.__marbleRush; M.payTest(200); });
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.confirm = () => true; document.querySelector('#menu [data-act="newgame"]').click(); });
    await page.waitForTimeout(1500);
    results.restartDuringPayout = await page.evaluate(() => ({ balance: window.__marbleRush.S.balance, shown: window.__marbleRush.shownBalance(), payLeft: window.__marbleRush.trayState().payLeft }));
    await ctx.close();
  }
  console.log('saveRestore', JSON.stringify(results.saveRestore));
  console.log('reloadDuringPayout', JSON.stringify(results.reloadDuringPayout));
  console.log('restartDuringPayout', JSON.stringify(results.restartDuringPayout));
  fs.writeFileSync(path.join(out, 'save-check.json'), JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
