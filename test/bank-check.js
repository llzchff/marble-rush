// Marble conservation with the basket bank (pure counting, Node). Usage: node test/bank-check.js
'use strict';
const Bank = require('../src/bank.js');
const out = { scenarios: [], fuzz: null };
// dispense everything owed, changing the basket as soon as it holds 300 (as the game does)
function payAll(b, win, trayRoom) {
  b.pay(win); let guard = 1e6;
  while (b.owed > 0 && guard--) { const r = b.dispenseOne(trayRoom); if (r && r.wait) b.swap(); else if (r && r.to === 'basket' && r.b.n >= 300 && b.autoSwap) b.swap(); }
}
function make(baskets, tray) { const b = new Bank({ tray: tray || 0, baskets: baskets.map(n => ({ n })) }); return b; }
function rec(name, b, expect) {
  const got = { total: b.total(), tray: b.tray, baskets: b.baskets.map(x => x.n), full: b.full(), receiving: b.receiving().n };
  const ok = Object.keys(expect).every(k => JSON.stringify(expect[k]) === JSON.stringify(got[k])) && b.baskets.every(x => x.n >= 0 && x.n <= 300);
  out.scenarios.push({ name, ok, got, expect }); console.log((ok ? 'PASS ' : 'FAIL ') + name, JSON.stringify(got));
}
const FULL = Bank.TRAY_CAP;   // upper tray already full, so every payout marble goes down the chute
{ const b = make([299], FULL); payAll(b, 1, FULL); rec('299+1', b, { total: 300 + FULL, full: 1, receiving: 0, baskets: [0, 300] }); }
{ const b = make([300], FULL); if (b.receiving().n >= 300) b.swap(); payAll(b, 1, FULL); rec('300+1', b, { total: 301 + FULL, full: 1, receiving: 1, baskets: [1, 300] }); }
{ const b = make([295], FULL); payAll(b, 150, FULL); rec('295+150', b, { total: 445 + FULL, full: 1, receiving: 145, baskets: [145, 300] }); }
{ const b = make([299, 300], FULL); payAll(b, 1000, FULL); rec('599+1000', b, { total: 1599 + FULL, full: 5, receiving: 99 }); }
{ const b = make([300, 300], 0); let src = b.pourSource(); const from = b.baskets.indexOf(src); for (let i = 0; i < 100; i++) b.pourOne(src); b.tidy(); const okIns = b.insert(100);
  rec('600 insert 100', b, { total: 500, tray: 0, baskets: [300, 200] }); out.scenarios[out.scenarios.length - 1].pouredFrom = from; void okIns; }
{ // partial first: a part-filled basket is used before a full one
  const b = make([120, 300, 40], 0); const src = b.pourSource(); rec('partial first (40 before 120 and 300)', b, { total: 460 }); out.scenarios[out.scenarios.length - 1].source = src.n; out.scenarios[out.scenarios.length - 1].ok = out.scenarios[out.scenarios.length - 1].ok && src.n === 40; }
{ // 5 left, all inserted, page closed: the bet goes back to the tray on load
  const b = make([0], 5); b.insert(5); const saved = JSON.parse(JSON.stringify(b)); const pending = 5;
  const r = new Bank(saved); r.tray += pending; rec('5 left, insert all, reload', r, { total: 5, tray: 5 }); }
{ // page closed during a payout: what is owed is settled into tray and baskets
  const b = make([290], 100); b.pay(150); for (let i = 0; i < 30; i++) b.dispenseOne(Bank.TRAY_CAP);
  const r = new Bank(JSON.parse(JSON.stringify(b))); r.settle(Bank.TRAY_CAP); rec('reload during payout (290 + tray 100, win 150)', r, { total: 540, tray: 110, owed: undefined }); }
{ // page closed during a basket change: the order already changed, counts are intact
  const b = make([300, 300], FULL); b.swap(); const r = new Bank(JSON.parse(JSON.stringify(b))); rec('reload during swap', r, { total: 600 + FULL, full: 2, receiving: 0 }); }
// fuzz: random pays, pours, inserts, manual swaps and save/load round trips
let s = 7; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
let b = Bank.fresh(300), expected = 300, bad = 0, ops = 0, maxBaskets = 0;
for (let i = 0; i < 20000; i++) {
  const u = rnd(); ops++;
  if (u < 0.3) { const w = 1 + Math.floor(rnd() * 400); payAll(b, w, Bank.TRAY_CAP); expected += w; }
  else if (u < 0.55) { const src = b.pourSource(); if (src) { const n = 1 + Math.floor(rnd() * 100); for (let k = 0; k < n && src.n > 0 && b.tray < Bank.TRAY_CAP; k++) b.pourOne(src); b.tidy(); } }
  else if (u < 0.85) { const bet = 5 * (1 + Math.floor(rnd() * 20)); if (b.insert(bet)) expected -= bet; }
  else if (u < 0.92) b.swap();
  else b = new Bank(JSON.parse(JSON.stringify(b)));
  if (!Bank.check(b, expected)) bad++;
  maxBaskets = Math.max(maxBaskets, b.baskets.length);
  if (expected < 50) { payAll(b, 500, Bank.TRAY_CAP); expected += 500; }
}
out.fuzz = { ops, violations: bad, finalTotal: b.total(), expected, maxBaskets };
console.log('fuzz', JSON.stringify(out.fuzz));
require('fs').mkdirSync(__dirname + '/results', { recursive: true });
require('fs').writeFileSync(__dirname + '/results/bank-check.json', JSON.stringify(out, null, 1));
