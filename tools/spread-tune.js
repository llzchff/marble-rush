// evaluate candidate layouts for channel spread. node tools/spread-tune.js <candidates.json> [launchesPerWorker=1500]
const { fork } = require('child_process'); const path = require('path'); const fs = require('fs');
if (process.argv[2] === '--worker') {
  const P = require('../src/physics.js'); const cfg = JSON.parse(process.argv[3]); const n = +process.argv[4]; const seed0 = +process.argv[5];
  const rng = P.makeRng(seed0); const c = new Array(12).fill(0); let ret = 0, stuck = 0;
  for (let i = 0; i < n; i++) { const pull = rng(); const seed = (rng() * 4294967296) >>> 0; const r = P.simulateLaunch(pull, seed, { time: rng() * 100, cfg });
    if (r.channel != null) c[r.channel]++; else if (r.returned) ret++; else stuck++; }
  process.send({ c, ret, stuck }); process.exit(0);
}
const cands = JSON.parse(fs.readFileSync(process.argv[2])); const per = +process.argv[3] || 1500;
(async () => {
  for (const cand of cands) {
    const res = await Promise.all([1, 2, 3, 4].map(k => new Promise(r => { const w = fork(__filename, ['--worker', JSON.stringify(cand.cfg), per, 777 + k * 1000]); w.on('message', r); })));
    const c = new Array(12).fill(0); let ret = 0, stuck = 0; for (const x of res) { x.c.forEach((v, i) => c[i] += v); ret += x.ret; stuck += x.stuck; }
    const tot = c.reduce((a, b) => a + b, 0); const sh = c.map(v => +(v / tot * 100).toFixed(1));
    const e = tot / 12; const chi = c.reduce((a, v) => a + (v - e) ** 2 / e, 0);
    console.log(cand.name.padEnd(14), 'min', Math.min(...sh), 'max', Math.max(...sh), 'chi', chi.toFixed(0), 'ret', ret, 'stuck', stuck, sh.join(' '));
  }
})();
