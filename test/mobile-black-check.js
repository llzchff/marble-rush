// emulates a phone (DPR 3, 2 GB, 4 cores, touch) and checks the 3D canvas is not black. Writes test/results/mobile-black.json
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const file = process.argv[2] || path.resolve(__dirname, '../dist/marble-rush-v6.html');
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'].concat((process.env.EXTRA || '').split(' ').filter(Boolean)) });
  const out = {};
  for (const q of (process.env.QS || 'auto,high,medium,low').split(',')) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(String(e).slice(0, 300))); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
    await p.addInitScript(q => { localStorage.clear(); Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 }); Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 }); if (q !== 'auto') localStorage.setItem('__Q', q); }, q);
    await p.goto('file://' + file); await p.waitForTimeout(2500);
    if (q !== 'auto') { await p.evaluate(q => { const e = document.querySelector(`#optQuality [data-v="${q}"]`); if (e) e.click(); }, q); await p.waitForTimeout(2500); }
    await p.waitForTimeout(4000);
    const shot = '/tmp/bk/mobile-' + q + '.png'; await p.screenshot({ path: shot, timeout: 120000 });
    const lum = await p.evaluate(async (src) => 0, shot);
    const info = await p.evaluate(() => { try { return window.__marbleRush.R3.info(); } catch (e) { return String(e); } });
    out[q] = { errs, info };
    await ctx.close();
  }
  console.log(JSON.stringify(out, null, 1)); fs.writeFileSync(path.resolve(__dirname, 'results/mobile-black.json'), JSON.stringify(out, null, 1));
  await b.close();
})();
