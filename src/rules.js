/*
 * Marble Rush — game rules (shared by the game and the test suite)
 * Change these to rebalance. The physics never sees any of this.
 */
(function (root) {
  'use strict';
  const RULES = {
    startMarbles: 300,
    minBet: 5,
    betStep: 5,
    maxBet: 100,
    channels: 12,
    // multiplier, chance weight of the START roulette landing on it, and how many
    // of the 12 channels light up for it (picked uniformly at random each round)
    table: [
      { mult: 2,  weight: 46, lit: 5 },
      { mult: 4,  weight: 9,  lit: 4 },
      { mult: 6,  weight: 4,  lit: 3 },
      { mult: 8,  weight: 7,  lit: 2 },
      { mult: 10, weight: 34, lit: 1 }
    ]
  };

  // expected marbles back per marble bet, if the ball's channel is independent
  // of which channels are lit (true for random aiming: lit channels are random)
  RULES.theoreticalReturn = function () {
    let wsum = 0, r = 0;
    for (const t of RULES.table) wsum += t.weight;
    for (const t of RULES.table) r += (t.weight / wsum) * t.mult * t.lit / RULES.channels;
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

  if (typeof module !== 'undefined' && module.exports) module.exports = RULES;
  else root.MarbleRules = RULES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
