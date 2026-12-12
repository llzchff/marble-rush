// Loads the built game in headless Chromium at phone size, plays rounds through the
// real UI code, records console errors and takes screenshots.
// Usage: node test/browser-check.js [path-to-chromium] [outdir]
const path = require('path');
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('playwright'); }
const exe = process.argv[2] || undefined, out = process.argv[3] || path.join(__dirname, 'screens');
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const results = {};
  for (const vp of [{ name: 'iphone', w: 390, h: 664, dpr: 3 }, { name: 'android', w: 412, h: 780, dpr: 2.6 }, { name: 'ipad', w: 820, h: 1080, dpr: 2 }, { name: 'desktop', w: 1366, h: 768, dpr: 1 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: vp.name !== 'desktop', isMobile: vp.name !== 'desktop' && vp.name !== 'ipad' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    await page.goto('file://' + path.resolve(__dirname, '..', 'dist', 'marble-rush-v3.html'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${vp.name}-1-idle.png` });
    // measure frame rate over 2 s
    const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); })(); }));
    const rounds = [];
    for (let k = 0; k < 3; k++) {
      await page.evaluate(() => window.__marbleRush.pressStart());
      await page.waitForFunction(() => window.__marbleRush.G.phase === 'ready', null, { timeout: 8000 });
      if (k === 0) await page.screenshot({ path: `${out}/${vp.name}-2-ready.png` });
      await page.evaluate(p => window.__marbleRush.launchWith(p), 0.45 + k * 0.2);
      await page.waitForTimeout(900);
      if (k === 0) await page.screenshot({ path: `${out}/${vp.name}-3-flight.png` });
      await page.waitForFunction(() => ['result', 'ready'].includes(window.__marbleRush.G.phase), null, { timeout: 30000 });
      const st = await page.evaluate(() => ({ phase: window.__marbleRush.G.phase, ch: window.__marbleRush.G.resultChannel, hit: window.__marbleRush.G.lastResult, bal: window.__marbleRush.S.balance }));
      if (k === 0) await page.screenshot({ path: `${out}/${vp.name}-4-result.png` });
      rounds.push(st);
      if (st.phase === 'ready') { await page.evaluate(() => window.__marbleRush.launchWith(0.7)); }
      await page.waitForFunction(() => window.__marbleRush.G.phase === 'idle', null, { timeout: 30000 });
    }
    // results screen via menu
    await page.evaluate(() => { document.querySelector('[data-act="finish"]').click(); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${vp.name}-5-results.png` });
    await page.evaluate(() => { document.querySelector('[data-act="share"]').click(); });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${vp.name}-6-share.png` });
    results[vp.name] = { fps: +fps.toFixed(1), errors, rounds };
    await ctx.close();
  }
  console.log(JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
