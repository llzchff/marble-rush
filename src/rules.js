/*
 * Marble Rush — game rules (shared by the game and the test suite)
 * Change these to rebalance. The physics never sees any of this.
 * v7: bets of any count (betStep 1), three machines to choose from, a bonus after a 10x hit,
 *     daily challenges. RULES.table always holds the active machine's table.
 */
(function (root) {
  'use strict';
  // Each machine has exactly 5 multipliers (the cabinet has 5 lenses on the roulette).
  // weight: chance of the START roulette landing on it; lit: how many of the 12 channels light up.
  const MACHINES = {
    standard: { name: '标准机', desc: '原来的机台', table: [
      { mult: 2,  weight: 46, lit: 5 },
      { mult: 4,  weight: 9,  lit: 4 },
      { mult: 6,  weight: 4,  lit: 3 },
      { mult: 8,  weight: 7,  lit: 2 },
      { mult: 10, weight: 34, lit: 1 }
    ] },
    steady: { name: '稳健机', desc: '倍率低、亮灯多，常常小赢', table: [
      { mult: 2, weight: 45, lit: 6 },
      { mult: 3, weight: 25, lit: 3 },
      { mult: 4, weight: 15, lit: 3 },
      { mult: 5, weight: 10, lit: 2 },
      { mult: 6, weight: 5,  lit: 2 }
    ] },
    thrill: { name: '刺激机', desc: '倍率高、亮灯少，难中但一中就多', table: [
      { mult: 3,  weight: 40, lit: 2 },
      { mult: 6,  weight: 28, lit: 2 },
      { mult: 12, weight: 20, lit: 1 },
      { mult: 20, weight: 9,  lit: 1 },
      { mult: 50, weight: 3,  lit: 1 }
    ] }
  };
  const RULES = {
    startMarbles: 300,
    minBet: 5,
    betStep: 1,          // v7: any count from minBet up (was 5)
    maxBet: 100,         // per round, top-ups included
    quickAdd: [1, 5, 10, 20],
    channels: 12,
    machines: MACHINES,
    machine: 'standard',
    table: MACHINES.standard.table,
    // after a hit on the top multiplier: free rounds with every channel lit (no marbles go in)
    bonus: { rounds: 3, mult: 2 },
    // daily challenges: three a day, picked from this list by the date
    challenges: [
      { id: 'hit6',    text: '命中 6× 或以上 3 次',      goal: 3,   reward: 40 },
      { id: 'rounds',  text: '完成 20 局',               goal: 20,  reward: 25 },
      { id: 'bigwin',  text: '单局赢 100 颗或以上',       goal: 1,   reward: 50 },
      { id: 'streak',  text: '连续命中 2 局',             goal: 2,   reward: 40 },
      { id: 'hits',    text: '命中 8 次',                goal: 8,   reward: 30 },
      { id: 'topup',   text: '加注后命中 2 次',           goal: 2,   reward: 35 },
      { id: 'won',     text: '今天一共赢回 300 颗',        goal: 300, reward: 50 },
      { id: 'soft',    text: '用不到四成的力度命中 3 次',   goal: 3,   reward: 35 }
    ]
  };
  RULES.setMachine = function (id) {
    if (!MACHINES[id]) id = 'standard';
    RULES.machine = id; RULES.table = MACHINES[id].table;
    return RULES.table;
  };
  RULES.topMult = function () { return RULES.table[RULES.table.length - 1].mult; };

  // expected marbles back per marble bet, if the ball's channel is independent
  // of which channels are lit (true for random aiming: lit channels are random)
  RULES.theoreticalReturn = function (table) {
    table = table || RULES.table;
    let wsum = 0, r = 0;
    for (const t of table) wsum += t.weight;
    for (const t of table) r += (t.weight / wsum) * t.mult * t.lit / RULES.channels;
    return r;
  };

  // draw a round: rnd() must return uniform [0,1)
  RULES.drawRound = function (rnd) {
    let wsum = 0;
    for (const t of RULES.table) wsum += t.weight;
    let x = rnd() * wsum, pick = RULES.table[RULES.table.length - 1];
    for (const t of RULES.table) { if (x < t.weight) { pick = t; break; } x -= t.weight; }
    const idx = [];
    for (let i = 0; i < RULES.channels; i++) idx.push(i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp; }
    return { mult: pick.mult, lit: idx.slice(0, pick.lit).sort(function (a, b) { return a - b; }) };
  };

  // the three challenges for a local date string 'YYYY-MM-DD' (same three all day)
  RULES.challengesFor = function (day) {
    let h = 2166136261; for (let i = 0; i < day.length; i++) { h ^= day.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    const pool = RULES.challenges.slice(), out = [];
    while (out.length < 3 && pool.length) { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; out.push(pool.splice(h % pool.length, 1)[0]); }
    return out;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = RULES;
  else root.MarbleRules = RULES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
