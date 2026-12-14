// v7 checks: bets of any count, top-up after the draw, quick-add, bonus rounds, machines, daily challenges,
// auto-launch, and marble accounting through all of it. Runs the real game.js in Node (test/harness.js).
// Writes test/results/v7-check.json
const load = require('./harness.js'), fs = require('fs'), path = require('path');
const out = {}; let fails = 0;
const ok = (name, cond, info) => { out[name] = { pass: !!cond, info }; if (!cond) { fails++; console.log('FAIL', name, JSON.stringify(info)); } };
function settle(M, sec) { let bad = 0; const n = Math.round((sec || 1) / 0.05); for (let i = 0; i < n; i++) { const c = M.advance(0.05); if (!c.ok) bad++; } return bad; }
function waitPhase(M, ph, max) { let t = 0, bad = 0; while (M.G.phase !== ph && t < (max || 30)) { const c = M.advance(0.05); if (!c.ok) bad++; t += 0.05; } return { t, bad }; }
function roundTo(M, ph) { return waitPhase(M, ph, 60); }
function finishRound(M) { let bad = 0; bad += waitPhase(M, 'result', 60).bad; bad += waitPhase(M, 'idle', 10).bad; return bad; }
function quiet(M) { let bad = 0; for (let i = 0; i < 400 && (M.B.owed > 0 || M.T.hop || M.T.pour || M.T.payDelay > 0); i++) { if (!M.advance(0.1).ok) bad++; } bad += settle(M, 2); return bad; }

// A. bets of any count before START (auto insert)
{ const M = load(); quiet(M);
  const b0 = M.S.bet; M.addMarbles(1); M.addMarbles(1); const b1 = M.S.bet;
  M.addMarbles(1000); const bmax = M.S.bet; M.addMarbles(-1000);
  M.S.bet = 7; M.pressStart(); const c = M.census();
  ok('A_any_count', b0 === 5 && b1 === 7 && bmax === 100 && c.pending === 7 && c.balance === 293 && c.ok, { b0, b1, bmax, pending: c.pending, balance: c.balance });
  // B. top-up after the draw
  let w = roundTo(M, 'ready');
  const before = M.census();
  const added = M.addMarbles(10); let bad = settle(M, 1.5);
  const mid = M.census();
  const big = M.addMarbles(1000); bad += settle(M, 3);
  const full = M.census();
  const more = M.addMarbles(1);
  ok('B_topup', added === 10 && mid.pending === 17 && M.S.bet === full.pending && full.pending === 100 && big === 83 && more === 0 && full.ok && bad === 0 && full.balance === 200 && full.inserting === 0,
    { added, midPending: mid.pending, big, fullPending: full.pending, bet: M.S.bet, balance: full.balance, more, bad, inserting: full.inserting, before: before.pending });
  // minus does nothing to inserted marbles; launch, win is pending x mult
  const mult = M.G.mult, lit = [...M.G.litSet];
  M.launchWith(0.62); bad += waitPhase(M, 'result', 60).bad;
  const hit = M.G.lastResult, win = M.G.winAmount;
  ok('B_win_uses_topped_bet', (!hit && win === 0) || win === 100 * mult, { hit, win, mult, ch: M.G.resultChannel, lit });
  bad += waitPhase(M, 'idle', 10).bad;
  ok('C_next_round_base_bet', M.S.bet === 7 && bad === 0, { bet: M.S.bet, bad });
  bad += quiet(M); const q = M.census();
  ok('C_conservation_after', q.ok && q.total === q.balance && q.pending === 0, q);
}
// D. manual insert: quick-add puts marbles in before START and tops up after the draw
{ const M = load(); quiet(M); M.setInsertMode('manual'); M.settings.insertMode = 'manual';
  const a = M.addMarbles(5); let bad = settle(M, 1); const a2 = M.addMarbles(3); bad += settle(M, 1);
  const c1 = M.census(); M.pressStart(); bad += roundTo(M, 'ready').bad;
  const t = M.addMarbles(20); bad += settle(M, 2); const c2 = M.census();
  ok('D_manual_quickadd_and_topup', a === 5 && a2 === 3 && c1.pending === 8 && t === 20 && c2.pending === 28 && M.S.bet === 28 && c2.ok && bad === 0, { a, a2, p1: c1.pending, t, p2: c2.pending, bet: M.S.bet, bad });
  M.launchWith(0.55); bad += finishRound(M); bad += quiet(M); const c3 = M.census();
  ok('D_after_round', c3.ok && c3.pending === 0 && bad === 0, { c3, bad });
  // reload with marbles inserted in manual mode: they come back
  M.addMarbles(9); settle(M, 1); const pend = M.census().pending, bal = M.census().balance;
  const M2 = load({ storage: M.LS }); const r = M2.census();
  ok('D_reload_returns_inserted', pend === 9 && r.balance === bal + 9 && r.ok, { pend, bal, after: r.balance });
}
// E. practice: no top-up, nothing moves
{ const M = load(); quiet(M); M.settings.practice = true; const b = M.census().balance;
  M.pressStart(); roundTo(M, 'ready'); const t = M.addMarbles(10); settle(M, 1);
  ok('E_practice_no_topup', t === 0 && M.census().balance === b && M.census().pending === 0, { t });
  M.launchWith(0.6); finishRound(M); ok('E_practice_balance', M.census().balance === b && M.census().ok, M.census());
}
// F. bonus rounds after a hit on the top multiplier (forced: every channel lit for that one round)
{ const M = load(); quiet(M); M.S.bet = 10; M.pressStart(); roundTo(M, 'ready');
  M.G.mult = M.RULES.topMult(); M.G.litSet = new Set([0,1,2,3,4,5,6,7,8,9,10,11]);
  M.launchWith(0.6); let bad = waitPhase(M, 'result', 60).bad;
  const won = M.G.winAmount, bonus = JSON.parse(JSON.stringify(M.S.bonus || null));
  bad += waitPhase(M, 'idle', 10).bad; bad += quiet(M);
  const res = [];
  for (let i = 0; i < 3; i++) {
    const b0 = M.census().balance;
    M.pressStart(); const afterStart = M.census().balance; bad += roundTo(M, 'ready').bad;
    const lit = M.G.litSet.size, cap = M.T ? M.addMarbles(5) : 0;
    M.launchWith(0.5 + i * 0.1); bad += waitPhase(M, 'result', 60).bad;
    res.push({ b0, afterStart, lit, topup: cap, win: M.G.winAmount, hit: M.G.lastResult });
    bad += waitPhase(M, 'idle', 10).bad; bad += quiet(M);
  }
  const fin = M.census();
  ok('F_bonus_rounds', won === 100 && bonus && bonus.left === 3 && bonus.bet === 10 && res.every(r => r.afterStart === r.b0 && r.lit === 12 && r.topup === 0 && (r.hit ? r.win === 20 : r.win === 0)) && !M.S.bonus && fin.ok && bad === 0,
    { won, bonus, res, left: M.S.bonus, bad });
  // next real round costs marbles again
  const b = M.census().balance; M.pressStart(); ok('F_after_bonus_normal', M.census().balance === b - M.S.bet && M.G.litSet.size === 0, { b, now: M.census().balance });
}
// G. machines
{ const M = load(); quiet(M);
  const r1 = M.chooseMachine('thrill'), top = M.RULES.topMult(), tab = M.RULES.table.map(t => t.mult).join(',');
  M.pressStart(); const r2 = M.chooseMachine('steady'); const still = M.RULES.machine;
  roundTo(M, 'ready'); M.launchWith(0.6); finishRound(M); quiet(M);
  const r3 = M.chooseMachine('steady');
  const saved = JSON.parse(M.LS['marbleRush.v1.settings']).machine;
  const M2 = load({ storage: M.LS });
  ok('G_machines', r1 && top === 50 && tab === '3,6,12,20,50' && !r2 && still === 'thrill' && r3 && saved === 'steady' && M2.RULES.machine === 'steady' && M2.RULES.topMult() === 6 && M.g.__retext >= 2,
    { r1, top, tab, r2, still, r3, saved, reloaded: M2.RULES.machine, retext: M.g.__retext });
  const R = M.RULES; const ret = {}; for (const id of ['steady', 'standard', 'thrill']) { R.setMachine(id); ret[id] = +R.theoreticalReturn().toFixed(4); } R.setMachine('steady');
  out.machineReturns = ret;
}
// H. daily challenges: progress and a reward paid once, as marbles from the hopper
{ const M = load(); quiet(M);
  const D = M.dailyState(); const ids = D.list.map(c => c.id);
  const c0 = D.list[0]; D.prog[c0.id] = c0.goal - 0; M.g.localStorage.setItem('marbleRush.v1.daily', JSON.stringify(D));
  const b0 = M.census().balance;
  M.challengeRound({ hit: false, mult: 2, win: 0, topped: 0, pull: 0.5 });
  let bad = quiet(M); const b1 = M.census().balance;
  M.challengeRound({ hit: false, mult: 2, win: 0, topped: 0, pull: 0.5 }); bad += quiet(M);
  const b2 = M.census().balance, D2 = M.dailyState();
  ok('H_daily', ids.length === 3 && new Set(ids).size === 3 && b1 === b0 + c0.reward && b2 === b1 && D2.done[c0.id] === 1 && M.census().ok && bad === 0,
    { ids, reward: c0.reward, b0, b1, b2, bad, toasts: M.toasts.slice(-2) });
  // same three all day, different on other days
  const R = M.RULES; const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map(d => R.challengesFor(d).map(c => c.id).join('+'));
  out.challengeDays = days;
  ok('H_daily_rotates', R.challengesFor('2026-12-14').join() === R.challengesFor('2026-12-14').join() && new Set(days).size >= 3, days);
}
// I. auto-launch: 10 rounds at 55%, then it stops by itself; stop button works mid-way
{ const M = load(); quiet(M); M.settings.autoCount = 10; M.settings.autoPower = 0.55; M.S.bet = 6;
  const L0 = M.S.launches; M.autoBegin(); let t = 0, bad = 0, maxP = 0;
  while ((M.AUTO.on || M.G.phase !== 'idle') && t < 400) { const c = M.advance(0.05); if (!c.ok) bad++; t += 0.05; if (M.G.lastPull != null) maxP = Math.max(maxP, M.G.lastPull); }
  bad += quiet(M); const L1 = M.S.launches;
  ok('I_auto_10', L1 - L0 === 10 && !M.AUTO.on && Math.abs(maxP - 0.55) < 1e-9 && M.census().ok && bad === 0, { launched: L1 - L0, t: +t.toFixed(1), maxP, bad });
  M.settings.autoCount = 0; M.autoBegin(); for (let i = 0; i < 200; i++) M.advance(0.05); M.autoStop('x'); const L2 = M.S.launches;
  for (let i = 0; i < 400; i++) M.advance(0.05); bad += quiet(M);
  ok('I_auto_stop', !M.AUTO.on && M.S.launches - L2 <= 1 && M.census().ok, { during: L2 - L1, after: M.S.launches - L2 });
}
// J. fuzz: 400 rounds, random bets, random top-ups (sometimes while the tray is empty), random pulls,
// manual/auto insert switching, machine switching; the accounting is checked every 0.05 s
{ const M = load(); quiet(M); let bad = 0, rounds = 0, tops = 0, maxPend = 0, topped = 0, bonusRounds = 0, t = 0, refills = 0;
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  while (rounds < 400 && t < 20000) {
    if (M.G.phase === 'over') break;
    if (M.G.phase === 'idle' && M.S.balance < 80 && !M.S.pending) { M.payTest(400); refills++; }
    if (M.G.phase === 'idle' && !M.T.startQueued) {
      if (Math.random() < 0.05) { const id = ['steady', 'standard', 'thrill'][rnd(0, 2)]; M.chooseMachine(id); }
      if (Math.random() < 0.1) M.settings.insertMode = M.settings.insertMode === 'manual' ? 'auto' : 'manual';
      if (M.settings.insertMode === 'manual' && !M.S.bonus) { M.addMarbles(rnd(5, 30)); for (let i = 0; i < 30; i++) { const c = M.advance(0.05); t += 0.05; if (!c.ok) bad++; } }
      else M.S.bet = Math.max(5, Math.min(rnd(5, 40), M.S.balance));
      if (M.S.bonus) bonusRounds++;
      M.pressStart();
    }
    if (M.G.phase === 'ready') {
      if (Math.random() < 0.5) { const n = rnd(1, 60); tops += M.addMarbles(n); }
      for (let i = 0; i < rnd(0, 40); i++) { const c = M.advance(0.05); t += 0.05; if (!c.ok) bad++; maxPend = Math.max(maxPend, c.pending); }
      if (M.G.phase === 'ready') { if (M.T.topWant) topped++; M.launchWith(0.1 + Math.random() * 0.85); rounds++; }
    }
    const c = M.advance(0.05); t += 0.05; if (!c.ok) bad++; maxPend = Math.max(maxPend, c.pending);
    if (M.G.phase === 'result' && Math.random() < 0.3) M.endRound();
  }
  bad += quiet(M); const fin = M.census();
  ok('J_fuzz', bad === 0 && fin.ok && maxPend <= 100 && rounds >= 200, { rounds, gameSeconds: +t.toFixed(0), tops, cancelledAtLaunch: topped, maxPending: maxPend, bonusRounds, refills, final: fin.balance, total: fin.total, forced: fin.forced, bad });
}
out.failures = fails;
fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'results', 'v7-check.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1).slice(0, 4000));
console.log(fails ? fails + ' FAILED' : 'ALL PASS');
