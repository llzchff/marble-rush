/*
 * Marble Rush — automated physics test suite
 * Runs the real game physics (src/physics.js) and rules (src/rules.js) headless.
 *
 *   node test/simulate.js [launches=12000] [outdir=test/results]
 *
 * Writes:
 *   launches.csv   one row per simulated launch (raw data)
 *   summary.json   every measured statistic used in the report
 */
'use strict';
const fs = require('fs'), path = require('path');
const P = require('../src/physics.js');
const RULES = require('../src/rules.js');

const N = +process.argv[2] || 12000;
const OUT = process.argv[3] || path.join(__dirname, 'results');
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const rng = P.makeRng(20261212);
const summary = { launches: N, generated: new Date().toISOString(), engine: { stepDt: P.CFG.STEP_DT, substeps: P.CFG.SUBSTEPS } };

// ------------------------------------------------------------------
// 1. Geometry audit: smallest gap between neighbouring obstacles
// ------------------------------------------------------------------
(function geometry() {
  const L = P.buildLayout(P.CFG), D = P.CFG.ballR * 2;
  const segDist = (px, py, s) => {
    const ex = s.x2 - s.x1, ey = s.y2 - s.y1; let t = ((px - s.x1) * ex + (py - s.y1) * ey) / (ex * ex + ey * ey);
    t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (s.x1 + ex * t), py - (s.y1 + ey * t)) - s.r;
  };
  let pinPin = Infinity, pinSeg = Infinity, narrow = [];
  for (let i = 0; i < L.pins.length; i++) {
    const a = L.pins[i];
    for (let j = i + 1; j < L.pins.length; j++) {
      const b = L.pins[j]; const g = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
      if (g < pinPin) pinPin = g;
      if (g < D) narrow.push(['pin', i, 'pin', j, +g.toFixed(2)]);
    }
    for (const s of L.segs) {
      if (s.kind === 'floor') continue;
      const g = segDist(a.x, a.y, s) - a.r; if (g < pinSeg) pinSeg = g;
      if (g < D) narrow.push(['pin', i, s.kind, +g.toFixed(2)]);
    }
    // pin vs top rail (inner arc)
    if (a.y < 200) { const g = 200 - Math.hypot(a.x - 200, a.y - 200) - a.r; if (g < D) narrow.push(['pin', i, 'rail', +g.toFixed(2)]); }
  }
  // spinner clearance: arm tip sweep vs pins
  let spin = Infinity;
  for (const sp of P.CFG.spinners) for (const p of L.pins) spin = Math.min(spin, Math.hypot(p.x - sp.x, p.y - sp.y) - sp.len - 2 - p.r);
  summary.geometry = { ballDiameter: D, pins: L.pins.length, colliders: L.segs.length + L.arcs.length + P.CFG.spinners.length,
    minPinPinGap: +pinPin.toFixed(2), minPinWallGap: +pinSeg.toFixed(2), minSpinnerClearance: +spin.toFixed(2), gapsNarrowerThanBall: narrow,
    narrowGapSummary: { tooNarrowToEnter_le5mm: narrow.filter(n => n[n.length - 1] <= 5).length, between5mmAndBall: narrow.filter(n => n[n.length - 1] > 5).length,
      note: 'v3 nail chains and wall bumps are deliberately <=5 mm apart so the ball cannot enter. The 5-22 mm entries are the back nails of a chain and the guard nails straight above the dividers: pockets the ball cannot reach from above. Every one was checked by the stuck-ball counts below.' } };
})();

// ------------------------------------------------------------------
// 2. Main run: N launches, pull uniform in [0,1], random seed + windmill phase
// ------------------------------------------------------------------
const rows = [];
for (let i = 0; i < N; i++) {
  const pull = rng();
  const seed = (rng() * 4294967296) >>> 0;
  const r = P.simulateLaunch(pull, seed, { time: rng() * 100 });
  r.seed = seed; rows.push(r);
}
const csv = ['pull,seed,channel,returned,timed_out,escaped,seconds,nudges,speed_clamps,pin_hits,wall_hits,spinner_hits,launch_speed,field_max_speed,max_penetration,lane_crossings'];
for (const r of rows) csv.push([r.pull.toFixed(5), r.seed, r.channel == null ? '' : r.channel + 1, +r.returned, +r.timedOut, +r.escaped, r.seconds.toFixed(3), r.nudges, r.clamped,
  r.pinHits, r.wallHits, r.spinnerHits, r.launchSpeed.toFixed(0), r.fieldMaxSpeed.toFixed(0), r.maxPenetration.toFixed(3), r.laneCrossings].join(','));
fs.writeFileSync(path.join(OUT, 'launches.csv'), csv.join('\n'));

const landed = rows.filter(r => r.channel != null);
const hist = new Array(12).fill(0); landed.forEach(r => hist[r.channel]++);
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
summary.main = {
  total: N, landed: landed.length, returnedDownLane: rows.filter(r => r.returned).length,
  stuckPermanently: rows.filter(r => r.timedOut).length, escapedBoundary: rows.filter(r => r.escaped).length,
  launchesNeedingShakerNudge: rows.filter(r => r.nudges > 0).length, totalNudges: rows.reduce((a, r) => a + r.nudges, 0),
  speedCapHits: rows.reduce((a, r) => a + r.clamped, 0),
  maxPenetrationMm: +Math.max.apply(null, rows.map(r => r.maxPenetration)).toFixed(3),
  meanPenetrationMaxMm: +mean(rows.map(r => r.maxPenetration)).toFixed(3),
  channelCounts: hist, channelShare: hist.map(h => +(h / landed.length * 100).toFixed(2)),
  minChannelShare: +(Math.min.apply(null, hist) / landed.length * 100).toFixed(2), maxChannelShare: +(Math.max.apply(null, hist) / landed.length * 100).toFixed(2),
  chiSquareVsUniform: +hist.reduce((a, h) => a + Math.pow(h - landed.length / 12, 2) / (landed.length / 12), 0).toFixed(1),
  flightSeconds: { mean: +mean(landed.map(r => r.seconds)).toFixed(2), p50: +pct(landed.map(r => r.seconds), 0.5).toFixed(2), p95: +pct(landed.map(r => r.seconds), 0.95).toFixed(2), max: +Math.max.apply(null, landed.map(r => r.seconds)).toFixed(2) },
  pinHitsPerLaunch: +mean(landed.map(r => r.pinHits)).toFixed(1),
  laneCrossingsBelowGuardRows: { mean: +mean(landed.map(r => r.laneCrossings)).toFixed(2), shareWith2Plus: +(landed.filter(r => r.laneCrossings >= 2).length / landed.length * 100).toFixed(1), shareWith4Plus: +(landed.filter(r => r.laneCrossings >= 4).length / landed.length * 100).toFixed(1) },
  spinnerTouchShare: +(landed.filter(r => r.spinnerHits > 0).length / landed.length * 100).toFixed(1),
  launchSpeed: { min: Math.round(Math.min.apply(null, rows.map(r => r.launchSpeed))), max: Math.round(Math.max.apply(null, rows.map(r => r.launchSpeed))) },
  fieldMaxSpeedMax: Math.round(Math.max.apply(null, landed.map(r => r.fieldMaxSpeed))),
  launchesWhereFieldSpeedExceededLaunchSpeed: landed.filter(r => r.fieldMaxSpeed > r.launchSpeed * 1.001).length
};

// ------------------------------------------------------------------
// 3. Launch strength vs landing position
// ------------------------------------------------------------------
const bins = [];
for (let b = 0; b < 20; b++) {
  const lo = b / 20, hi = (b + 1) / 20;
  const inBin = rows.filter(r => r.pull >= lo && r.pull < hi);
  const l = inBin.filter(r => r.channel != null);
  const h = new Array(12).fill(0); l.forEach(r => h[r.channel]++);
  const sp = inBin.map(r => r.launchSpeed);
  let ent = 0; for (const c of h) if (c) { const p = c / l.length; ent -= p * Math.log2(p); }
  bins.push({ pull: `${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}%`, n: inBin.length, returned: inBin.length - l.length,
    launchSpeedMmS: Math.round(mean(sp)), meanChannel: l.length ? +(mean(l.map(r => r.channel)) + 1).toFixed(2) : null,
    topChannelShare: l.length ? +(Math.max.apply(null, h) / l.length * 100).toFixed(1) : null, entropyBits: +ent.toFixed(2), channels: h });
}
summary.strength = { bins };
// correlation pull ↔ launch speed, and pull ↔ channel (landed only)
const corr = (xs, ys) => { const mx = mean(xs), my = mean(ys); let a = 0, b = 0, c = 0; for (let i = 0; i < xs.length; i++) { a += (xs[i] - mx) * (ys[i] - my); b += (xs[i] - mx) ** 2; c += (ys[i] - my) ** 2; } return a / Math.sqrt(b * c); };
summary.strength.corrPullLaunchSpeed = +corr(rows.map(r => r.pull), rows.map(r => r.launchSpeed)).toFixed(4);
summary.strength.corrPullChannel = +corr(landed.map(r => r.pull), landed.map(r => r.channel)).toFixed(3);
summary.strength.minimumPullThatLeavesLane = +Math.min.apply(null, landed.map(r => r.pull)).toFixed(3);

// ------------------------------------------------------------------
// 4. Determinism and repetitiveness
// ------------------------------------------------------------------
(function () {
  let same = 0;
  for (let i = 0; i < 200; i++) { const a = P.simulateLaunch(0.3 + i / 300, 999 + i, { time: i }), b = P.simulateLaunch(0.3 + i / 300, 999 + i, { time: i }); if (a.channel === b.channel && a.seconds === b.seconds && a.finalX === b.finalX) same++; }
  // the same pull repeated 400 times: only spring tolerance and windmill phase differ
  const rep = {};
  for (const pull of [0.35, 0.55, 0.8]) {
    const h = new Array(12).fill(0); let ret = 0;
    for (let i = 0; i < 400; i++) { const r = P.simulateLaunch(pull, 5000 + i, { time: rng() * 100 }); if (r.channel == null) ret++; else h[r.channel]++; }
    const n = 400 - ret; let ent = 0; for (const c of h) if (c) { const p = c / n; ent -= p * Math.log2(p); }
    rep[pull] = { channels: h, distinctChannels: h.filter(x => x).length, topShare: +(Math.max.apply(null, h) / n * 100).toFixed(1), entropyBits: +ent.toFixed(2) };
  }
  summary.determinism = { identicalReplays: same + '/200', samePullRepeated: rep };
})();

// ------------------------------------------------------------------
// 5. Rules on top of the physics: random aim
// ------------------------------------------------------------------
(function () {
  const multCount = {}; let hits = 0, returned = 0, paid = 0; const perMult = {};
  RULES.table.forEach(t => { multCount[t.mult] = 0; perMult[t.mult] = { n: 0, hits: 0 }; });
  for (const r of landed) {
    const round = RULES.drawRound(rng);
    multCount[round.mult]++; perMult[round.mult].n++;
    if (round.lit.indexOf(r.channel) >= 0) { hits++; paid += round.mult; perMult[round.mult].hits++; }
  }
  summary.rulesRandomAim = {
    rounds: landed.length, theoreticalReturn: +RULES.theoreticalReturn().toFixed(4),
    measuredReturnPerMarbleBet: +(paid / landed.length).toFixed(4), hitRate: +(hits / landed.length * 100).toFixed(2),
    multiplierShare: Object.fromEntries(Object.entries(multCount).map(([k, v]) => [k + 'x', +(v / landed.length * 100).toFixed(2)])),
    hitRateByMultiplier: Object.fromEntries(Object.entries(perMult).map(([k, v]) => [k + 'x', +(v.hits / v.n * 100).toFixed(2)]))
  };
})();

// ------------------------------------------------------------------
// 6. A skilled player: learns where each pull band tends to land (from the
//    first half of the main run), then picks the band that best covers the lit
//    channels. Each of these launches is a fresh physics simulation.
// ------------------------------------------------------------------
(function () {
  const B = 40, half = rows.slice(0, rows.length / 2);
  const table = []; for (let b = 0; b < B; b++) table.push({ n: 0, h: new Array(12).fill(0) });
  half.forEach(r => { const b = Math.min(B - 1, Math.floor(r.pull * B)); table[b].n++; if (r.channel != null) table[b].h[r.channel]++; });
  const M = 3000; let paid = 0, hits = 0, rounds = 0, ret = 0;
  for (let i = 0; i < M; i++) {
    const round = RULES.drawRound(rng);
    let best = 0, bv = -1;
    for (let b = 0; b < B; b++) { const t = table[b]; if (!t.n) continue; let v = 0; round.lit.forEach(c => v += t.h[c]); v /= t.n; if (v > bv) { bv = v; best = b; } }
    let r; let tries = 0;
    do { r = P.simulateLaunch((best + rng()) / B, (rng() * 4294967296) >>> 0, { time: rng() * 100 }); tries++; } while (r.channel == null && tries < 5);
    if (r.channel == null) { ret++; continue; }
    rounds++;
    if (round.lit.indexOf(r.channel) >= 0) { hits++; paid += round.mult; }
  }
  summary.rulesSkilledAim = { rounds, measuredReturnPerMarbleBet: +(paid / rounds).toFixed(4), hitRate: +(hits / rounds * 100).toFixed(2), note: 'pull chosen from a 40-band landing table learned from 6,000 launches; pull within the band is random' };
})();

// ------------------------------------------------------------------
// 7. Sessions: start 300, play until < 5 marbles or 2,000 launches.
//    Each launch outcome is drawn from the measured physics landings above
//    (bootstrap resampling), with a fresh multiplier/lit-channel draw.
// ------------------------------------------------------------------
(function () {
  const out = {};
  for (const bet of [5, 10, 25]) {
    const lens = [], peaks = [], finals = []; let capped = 0;
    for (let s = 0; s < 4000; s++) {
      let bal = 300, peak = 300, n = 0;
      while (bal >= 5 && n < 2000) {
        const b = Math.min(bet, Math.floor(bal / 5) * 5);
        bal -= b; n++;
        const r = landed[(rng() * landed.length) | 0];
        const round = RULES.drawRound(rng);
        if (round.lit.indexOf(r.channel) >= 0) bal += b * round.mult;
        if (bal > peak) peak = bal;
      }
      if (n >= 2000) capped++;
      lens.push(n); peaks.push(peak); finals.push(bal);
    }
    out['bet' + bet] = { sessions: 4000, meanLaunches: Math.round(mean(lens)), medianLaunches: pct(lens, 0.5), p10: pct(lens, 0.1), p90: pct(lens, 0.9),
      reachedCap2000: capped, meanPeak: Math.round(mean(peaks)), medianPeak: pct(peaks, 0.5), p90Peak: pct(peaks, 0.9), maxPeak: Math.max.apply(null, peaks),
      shareEverAbove600: +(peaks.filter(p => p >= 600).length / 40).toFixed(1) };
  }
  summary.sessions = out;
})();

summary.runtimeSeconds = +((Date.now() - t0) / 1000).toFixed(1);
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
