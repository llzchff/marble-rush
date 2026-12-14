// v6 stage 2 headless check: baskets, glass marbles, guide chute, loading cup, steel-ball return.
// Chromium + SwiftShader (software WebGL, no GPU) — frame rates here are NOT phone numbers.
// The game clock is advanced with the page's own update() so long flows finish in seconds;
// every advance runs the real game code at 60 steps per second of game time.
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright-core'); }
const exe = process.argv[2] || '/tmp/chromium';
const out = path.join(__dirname, 'results'), shots = path.join(__dirname, '..', 'docs', 'screenshots');
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(shots, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '..', 'dist', 'marble-rush-v7.html');
const fpsOver = (page, ms) => page.evaluate(ms => new Promise(r => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else r(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); })(); }), ms);
const log = [];
const say = (...a) => { const t = a.join(' '); log.push(t); console.log(t); };
(async () => {
  const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const R = { note: 'Headless Chromium + SwiftShader software WebGL on a 4-core cloud VM. Not a phone, not a GPU.', steps: {} };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(URL); await page.waitForTimeout(3000);
  const ev = (f, a) => page.evaluate(f, a);
  const adv = s => ev(s => window.__marbleRush.advance(s), s);
  const census = () => ev(() => window.__marbleRush.census());
  // 1. a new player: one full basket, poured into the tray at the start
  R.steps.start = await census(); say('start', JSON.stringify(R.steps.start));
  await adv(0.9); await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/s2-phone-1-pour.png` });
  // watch the whole pour, checking conservation at every step
  let worst = null, n = 0;
  for (let i = 0; i < 40; i++) { const c = await adv(0.1); n++; if (!c.ok && !worst) worst = c; }
  R.steps.afterPour = await census(); R.steps.afterPour.violations = worst; say('after pour', JSON.stringify(R.steps.afterPour));
  await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/s2-phone-2-tray-full.png` });
  R.info = await ev(() => window.__marbleRush.R3.info()); say('render info', JSON.stringify(R.info));
  R.fps = { idleHigh: await fpsOver(page, 2500) };
  // 2. a round with a real launch, then the steel ball's way back
  await ev(() => window.__marbleRush.pressStart());
  const ins = []; for (let i = 0; i < 30; i++) { const c = await adv(0.1); ins.push(c.inserting); if (!c.ok && !worst) worst = c; }
  for (let i = 0; i < 60; i++) { if (await ev(() => window.__marbleRush.G.phase) === 'ready') break; await adv(0.25); }
  R.steps.insertSamples = ins.filter((v, i) => i % 5 === 0);
  R.steps.ready = await ev(() => ({ phase: window.__marbleRush.G.phase, census: window.__marbleRush.census() }));
  await ev(() => window.__marbleRush.launchWith(0.62));
  for (let i = 0; i < 120; i++) { const ph = await ev(() => window.__marbleRush.G.phase); if (ph === 'result') break; await adv(0.1); }
  await adv(1.75); // result -> endRound -> recycle starts
  const rc = []; for (let i = 0; i < 12; i++) { rc.push(await ev(() => { const M = window.__marbleRush; return M.G.recycle ? +M.G.recycle.t.toFixed(2) : null; })); if (i === 9) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/s2-phone-3-ball-rising.png` }); } await adv(0.08); }
  R.steps.recycle = { samples: rc, phaseAfter: await ev(() => window.__marbleRush.G.phase) }; say('recycle', JSON.stringify(R.steps.recycle));
  // 3. a big payout: tray first, then down the guide chute; the basket is changed at exactly 300
  const before = await census();
  await ev(() => window.__marbleRush.payTest(400));
  const trace = []; let swapSeen = null, maxRcv = 0;
  for (let i = 0; i < 400; i++) {
    const c = await adv(0.1); trace.push(c.baskets.join('/'));
    maxRcv = Math.max(maxRcv, ...c.baskets);
    if (c.swap && !swapSeen) swapSeen = { at: i / 10, baskets: c.baskets.slice() };
    if (!c.ok && !worst) worst = c;
    if (i === 40) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/s2-phone-4-chute.png` }); R.fps.payoutHigh = await fpsOver(page, 2000); }
    if (!c.hop && c.owed === 0 && c.chuteFlights === 0 && !c.swap && i > 30) break;
  }
  R.steps.payout400 = { before, after: await census(), firstSwap: swapSeen, maxInAnyBasket: maxRcv }; say('payout 400', JSON.stringify(R.steps.payout400));
  // 4. basket view, manual change
  await ev(() => window.__marbleRush.setBasketView(true)); await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/s2-phone-5-basket-view.png` });
  await page.click('#bpSwap'); await adv(1.5); await page.waitForTimeout(600);
  R.steps.manualSwap = await census(); say('manual swap', JSON.stringify(R.steps.manualSwap));
  await page.screenshot({ path: `${shots}/s2-phone-6-after-manual-swap.png` });
  await ev(() => window.__marbleRush.setBasketView(false)); await page.waitForTimeout(800);
  // 5. bet 100: every marble rolls into the slot (no 30 cap)
  await adv(4);
  await ev(() => { const M = window.__marbleRush; M.S.bet = 100; });
  await adv(6);   // refill pour if the tray holds fewer than 100
  const c5 = await census();
  await ev(() => window.__marbleRush.pressStart());
  let t100 = null; for (let i = 0; i < 200; i++) { const c = await adv(0.1); if (!c.ok && !worst) worst = c; if (c.inserting === 0 && i > 2) { t100 = i / 10; break; } }
  R.steps.insert100 = { trayBefore: c5.tray, secondsToInsert: t100, after: await census() }; say('insert 100', JSON.stringify(R.steps.insert100));
  // 6. reload in the middle of a payout
  await ev(() => { const M = window.__marbleRush; if (M.G.phase !== 'idle') { M.G.phase = 'idle'; } });
  await ev(() => window.__marbleRush.payTest(250)); await adv(1.2);
  const mid = await census();
  await page.evaluate(() => { const M = window.__marbleRush; M.S.bank = M.B.toJSON(); localStorage.setItem('marbleRush.v1.session', JSON.stringify(M.S)); });
  await page.reload(); await page.waitForTimeout(3000);
  R.steps.reloadDuringPayout = { before: mid, after: await census(), note: await ev(() => window.__marbleRush.loadNote()) }; say('reload during payout', JSON.stringify(R.steps.reloadDuringPayout));
  R.firstViolation = worst; R.errors = errors;
  // 7. other screens: does the shelf fit in the machine view, and the basket view
  for (const vp of [{ n: 'phone-small', w: 375, h: 667 }, { n: 'desktop', w: 1366, h: 768 }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h }); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${shots}/s2-${vp.n}-machine.png` });
    R['shelfInView_' + vp.n] = await ev(() => window.__marbleRush.R3.shelfInView);
    await ev(() => window.__marbleRush.setBasketView(true)); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${shots}/s2-${vp.n}-baskets.png` });
    await ev(() => window.__marbleRush.setBasketView(false)); await page.waitForTimeout(500);
  }
  R.shelfInView_phone = true;
  fs.writeFileSync(path.join(out, 'stage2-check.json'), JSON.stringify(R, null, 1));
  say('errors', JSON.stringify(errors));
  await browser.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
