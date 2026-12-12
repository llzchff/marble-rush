// 简/繁 switch repaints the fixed cabinet text at once (marquee, LED labels, START legend). Headless check.
const path = require('path'), fs = require('fs');
const pw = require('/opt/node-tools/node_modules/playwright-core');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { localStorage.clear(); const seen = []; window.__texts = seen; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { seen.push(String(t)); return f.call(this, t, ...a); }; });
  await p.goto('file://' + path.resolve(__dirname, '../dist/marble-rush-v6.html')); await p.waitForTimeout(3000);
  const R = {};
  R.switched = await p.evaluate(() => { window.__texts.length = 0; const btn = document.querySelector('#optScript [data-v="trad"]'); btn.click(); return window.__texts.filter(t => /[彈開珠]/.test(t)).slice(0, 12); });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: path.resolve(__dirname, '../docs/screenshots/s3-traditional-cabinet.png') });
  R.title = await p.title(); R.errors = errs;
  fs.writeFileSync(path.resolve(__dirname, 'results/trad-retext.json'), JSON.stringify(R, null, 1)); console.log(JSON.stringify(R));
  await b.close();
})();
