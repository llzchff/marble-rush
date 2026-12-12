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
  const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const results = { note: 'Headless Chromium, SwiftShader (CPU software WebGL), 4 CPU cores. Frame rates here say nothing reliable about a real phone GPU.', viewports: {} };
  for (const vp of VPS) {
    const mobile = vp.name !== 'desktop';
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    await page.goto(URL); await page.waitForTimeout(2500);
    const R = { errors };
    await page.screenshot({ path: `${shots}/${vp.name}-1-idle.png` });
    // ---- frame rate per state, per quality ----
    R.fps = {};
    for (const q of ['high', 'low']) {
      await page.evaluate(q => { const M = window.__marbleRush; M.R3.setQuality(q); }, q);
      await page.waitForTimeout(400);
      R.fps[q] = { idle: await fpsOver(page, 2500) };
    }
    await page.evaluate(() => window.__marbleRush.R3.setQuality('high'));
    // ---- pull from the knob's centre with a real pointer: does it reach 100%? ----
    await page.evaluate(() => window.__marbleRush.pressStart());
    await page.waitForFunction(() => window.__marbleRush.G.phase === 'ready', null, { timeout: 30000 });
    await page.screenshot({ path: `${shots}/${vp.name}-2-ready.png` });
    const k = await page.evaluate(() => window.__marbleRush.knob());
    await page.mouse.move(k.rest.x, k.rest.y); await page.mouse.down();
    await page.waitForTimeout(100);
    const steps = 12;
    for (let i = 1; i <= steps; i++) { await page.mouse.move(k.rest.x, Math.min(vp.h - 2, k.rest.y + (k.range + 6) * i / steps)); await page.waitForTimeout(30); }
    const maxPull = await page.evaluate(() => window.__marbleRush.G.pull);
    R.pull = { knobY: Math.round(k.rest.y), viewportH: vp.h, rangePx: Math.round(k.range), maxPullReached: +maxPull.toFixed(3), roomBelowKnobPx: Math.round(vp.h - k.rest.y) };
    // pointercancel during the pull must not launch
    await page.evaluate(() => { const M = window.__marbleRush; const cv = document.getElementById('game'); cv.dispatchEvent(new PointerEvent('pointercancel', { pointerId: M.G.pullPointer == null ? 1 : M.G.pullPointer, bubbles: true })); });
    await page.waitForTimeout(150);
    R.pointercancel = await page.evaluate(() => ({ phase: window.__marbleRush.G.phase, pull: window.__marbleRush.G.pull, ballState: window.__marbleRush.machine.state }));
    await page.mouse.up();
    await page.waitForTimeout(150);
    R.pointercancel.afterMouseUp = await page.evaluate(() => window.__marbleRush.G.phase);
    // ---- fly: frame rate in flight ----
    await page.evaluate(() => { const M = window.__marbleRush; if (M.G.phase !== 'ready') M.cancelPull(); M.launchWith(0.62); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${shots}/${vp.name}-3-flight.png` });
    R.fps.high.flight = await fpsOver(page, 2500);
    await page.waitForFunction(() => ['result', 'ready', 'idle'].includes(window.__marbleRush.G.phase), null, { timeout: 120000 });
    // ---- payout: count stays in step with the marbles; frame rate during the pour ----
    const pay = await page.evaluate(() => { const M = window.__marbleRush; const before = M.S.balance; M.payTest(400); return { before }; });
    const samples = [];
    for (let i = 0; i < 6; i++) { samples.push(await page.evaluate(() => { const M = window.__marbleRush; return { shown: M.shownBalance(), bal: M.S.balance, payLeft: M.trayState().payLeft, minX: M.trayState().minX }; })); await page.waitForTimeout(250); }
    await page.screenshot({ path: `${shots}/${vp.name}-4-payout.png` });
    R.fps.high.payout = await fpsOver(page, 2000);
    await page.waitForFunction(() => window.__marbleRush.trayState().payLeft === 0, null, { timeout: 60000 });
    const end = await page.evaluate(() => { const M = window.__marbleRush; return { shown: M.shownBalance(), bal: M.S.balance, minX: M.trayState().minX }; });
    R.payout = { added: 400, before: pay.before, samples, end, countMonotonic: samples.every((s, i) => i === 0 || s.shown >= samples[i - 1].shown), endsEqual: end.shown === end.bal, minTrayX: end.minX };
    R.info = await page.evaluate(() => window.__marbleRush.R3.info());
    results.viewports[vp.name] = R;
    console.log(vp.name, JSON.stringify({ fps: R.fps, pull: R.pull, cancel: R.pointercancel, payoutOK: R.payout.countMonotonic && R.payout.endsEqual, minX: R.payout.minTrayX, errors: errors.length }));
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, 'browser-check.json'), JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
