// Builds the resting positions of 300 glass marbles (r 4.6 mm) poured one by one into a basket.
// Soft-sphere simulation with gravity, wall/floor contacts, damping and tangential friction.
// Output: src/pile-template.js  (x, y, z in 0.1 mm, y up from the basket floor, origin at floor centre)
'use strict';
const fs = require('fs');
const R = 4.6, N = 300, HX = 47, HZ = 31;          // basket inner half sizes (mm)
const DROP = [-14, 0];                               // where the guide tube drops into the basket
let s = 20261212; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const P = [], V = [];
const g = -9810, dt = 1 / 2400, kN = 1e6, damp = 6, mu = 0.35;
const cell = 2 * R, grid = new Map();
function key(x, y, z) { return ((Math.floor(x / cell) + 64) * 4096 + (Math.floor(y / cell) + 8)) * 256 + Math.floor(z / cell) + 64; }
function step(active) {
  grid.clear();
  for (let i = 0; i < P.length; i++) { const k = key(P[i][0], P[i][1], P[i][2]); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
  const F = P.map(() => [0, g, 0]);
  for (const i of active) {
    const p = P[i], v = V[i], cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = grid.get(((cx + a + 64) * 4096 + (cy + b + 8)) * 256 + cz + c + 64); if (!L) continue;
      for (const j of L) {
        if (j === i) continue;
        const q = P[j], dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= 4 * R * R) continue;
        const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d, nz = dz / d, pen = 2 * R - d;
        const rv = [v[0] - V[j][0], v[1] - V[j][1], v[2] - V[j][2]], vn = rv[0] * nx + rv[1] * ny + rv[2] * nz;
        const fn = kN * pen - damp * 50 * vn;
        F[i][0] += fn * nx; F[i][1] += fn * ny; F[i][2] += fn * nz;
        const tx = rv[0] - vn * nx, ty = rv[1] - vn * ny, tz = rv[2] - vn * nz;
        F[i][0] -= mu * 120 * tx; F[i][1] -= mu * 120 * ty; F[i][2] -= mu * 120 * tz;
      }
    }
    // floor and walls
    if (p[1] < R) { F[i][1] += kN * (R - p[1]) - damp * 50 * v[1]; F[i][0] -= mu * 120 * v[0]; F[i][2] -= mu * 120 * v[2]; }
    if (p[0] < -HX + R) F[i][0] += kN * (-HX + R - p[0]) - damp * 50 * v[0];
    if (p[0] > HX - R) F[i][0] += kN * (HX - R - p[0]) - damp * 50 * v[0];
    if (p[2] < -HZ + R) F[i][2] += kN * (-HZ + R - p[2]) - damp * 50 * v[2];
    if (p[2] > HZ - R) F[i][2] += kN * (HZ - R - p[2]) - damp * 50 * v[2];
  }
  let ke = 0;
  for (const i of active) {
    const v = V[i]; for (let a = 0; a < 3; a++) { v[a] += F[i][a] * dt; v[a] *= 0.9995; P[i][a] += v[a] * dt; }
    ke = Math.max(ke, v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  }
  return ke;
}
for (let n = 0; n < N; n++) {
  let top = 0; for (const p of P) if (Math.hypot(p[0] - DROP[0], p[2] - DROP[1]) < 14) top = Math.max(top, p[1]);
  P.push([DROP[0] + (rnd() - 0.5) * 4, top + 3 * R, DROP[1] + (rnd() - 0.5) * 4]); V.push([(rnd() - 0.5) * 60, -400, (rnd() - 0.5) * 60]);
  // settle: everything near the new marble is awake
  for (let it = 0; it < 900; it++) {
    const pn = P[n], act = [];
    for (let i = 0; i <= n; i++) if (Math.hypot(P[i][0] - pn[0], P[i][1] - pn[1], P[i][2] - pn[2]) < 40 || i === n) act.push(i);
    const ke = step(act);
    if (it > 120 && ke < 400) break;
  }
}
// final relaxation of the whole pile
const all = P.map((_, i) => i); for (let it = 0; it < 1500; it++) if (step(all) < 50 && it > 200) break;
let maxY = 0, minGap = 99;
for (let i = 0; i < N; i++) { maxY = Math.max(maxY, P[i][1]); for (let j = i + 1; j < N; j++) minGap = Math.min(minGap, Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]) - 2 * R); }
const arr = []; for (const p of P) arr.push(Math.round(p[0] * 10), Math.round(p[1] * 10), Math.round(p[2] * 10));
fs.writeFileSync(__dirname + '/../src/pile-template.js',
  '/* 300 marble resting places in a basket, from tools/gen-pile.js (soft-sphere settle, poured one by one).\n' +
  ` * x,y,z in 0.1 mm; y up from the basket floor. Pile top ${maxY.toFixed(1)} mm, closest overlap ${minGap.toFixed(2)} mm. */\n` +
  'window.MarblePile=' + JSON.stringify({ r: R, hx: HX, hz: HZ, drop: DROP, p: arr }) + ';\n');
console.log('pile top', maxY.toFixed(1), 'mm; min gap', minGap.toFixed(2), 'mm');
