/*
 * Marble Rush v6 — where every marble is (pure counting, no drawing; shared with the tests)
 * -----------------------------------------------------------------------------------------
 *  tray       marbles in the machine's upper tray (incl. ones still on their way into it)
 *  baskets    the player's baskets, in line order; baskets[0] sits under the guide chute
 *             and receives the overflow. Each holds at most 300, and a marble counts for
 *             its basket from the moment it is sent down the chute (so in-flight marbles
 *             are never double-booked and a basket can never end above 300)
 *  owed       won marbles the hopper has not dispensed yet
 *  total = tray + sum(baskets) + owed     (the bet of a round in progress is held outside)
 */
(function (root) {
  'use strict';
  const BASKET = 300, TRAY_CAP = 110;
  let nextId = 1;
  function basket(n) { return { id: nextId++, n: n || 0, seed: (Math.random() * 1e9) | 0 }; }

  function Bank(data) {
    const d = data || {};
    this.tray = d.tray | 0;
    this.owed = d.owed | 0;
    this.baskets = (d.baskets && d.baskets.length ? d.baskets : [{ n: 0 }]).map(b => Object.assign(basket(0), { n: b.n | 0, seed: b.seed != null ? b.seed : (Math.random() * 1e9) | 0 }));
    for (const b of this.baskets) if (b.id >= nextId) nextId = b.id + 1;
    this.autoSwap = d.autoSwap !== false;
  }
  Bank.BASKET = BASKET; Bank.TRAY_CAP = TRAY_CAP;
  Bank.fresh = function (total) {
    // a new player: one full basket of 300 under the chute (more full baskets if the start is bigger)
    const b = new Bank({ baskets: [] }); b.baskets = [];
    let t = total; while (t > 0) { const n = Math.min(BASKET, t); b.baskets.push(basket(n)); t -= n; }
    if (!b.baskets.length) b.baskets.push(basket(0));
    return b;
  };
  const P = Bank.prototype;
  P.toJSON = function () { return { tray: this.tray, owed: this.owed, autoSwap: this.autoSwap, baskets: this.baskets.map(b => ({ n: b.n, seed: b.seed })) }; };
  P.inBaskets = function () { let s = 0; for (const b of this.baskets) s += b.n; return s; };
  P.total = function () { return this.tray + this.inBaskets() + this.owed; };
  P.full = function () { let k = 0; for (const b of this.baskets) if (b.n >= BASKET) k++; return k; };
  P.receiving = function () { return this.baskets[0]; };

  // ---- payout: one marble out of the hopper. Upper tray first, then the basket under the chute.
  // Returns {to:'tray'} | {to:'basket', b, slot} | {wait:'swap'} (basket full, swap first) | null (nothing owed)
  P.dispenseOne = function (trayRoom) {
    if (this.owed <= 0) return null;
    const cap = trayRoom == null ? TRAY_CAP : trayRoom;
    if (this.tray < cap) { this.tray++; this.owed--; return { to: 'tray' }; }
    const r = this.baskets[0];
    if (r.n >= BASKET) return { wait: 'swap' };
    r.n++; this.owed--;
    return { to: 'basket', b: r, slot: r.n - 1 };
  };
  // the full (or, by hand, partly filled) basket under the chute moves to the end of the line,
  // and an empty one takes its place. Returns the basket that moved, or null.
  P.swap = function () {
    const r = this.baskets[0];
    if (r.n === 0) return null;
    this.baskets.shift(); this.baskets.push(r);
    // an empty basket already in the line is reused before a new one is taken from the stack
    const ei = this.baskets.findIndex(b => b.n === 0);
    if (ei >= 0) { const e = this.baskets.splice(ei, 1)[0]; this.baskets.unshift(e); }
    else this.baskets.unshift(basket(0));
    return r;
  };
  // which basket a refill of the upper tray takes from: a part-filled basket first (the
  // smallest one, so part-filled baskets get used up), then the last full one in the line
  P.pourSource = function (busy) {
    let best = null;
    for (const b of this.baskets) if (b.n > 0 && b.n < BASKET && !(busy && busy(b)) && (!best || b.n < best.n)) best = b;
    if (best) return best;
    for (let i = this.baskets.length - 1; i >= 0; i--) { const b = this.baskets[i]; if (b.n > 0 && !(busy && busy(b))) return b; }
    return null;
  };
  // one marble leaves a basket (from the top of its pile) for the upper tray; returns its slot
  P.pourOne = function (b) {
    if (!b || b.n <= 0) return -1;
    b.n--; this.tray++;
    return b.n;
  };
  // empty baskets other than the one under the chute go back to the stack
  P.tidy = function () {
    for (let i = this.baskets.length - 1; i >= 1; i--) if (this.baskets[i].n === 0) this.baskets.splice(i, 1);
  };
  // START: the bet leaves the upper tray through the insert slot
  P.insert = function (bet) { if (bet > this.tray) return false; this.tray -= bet; return true; };
  P.pay = function (win) { this.owed += win; };
  // page closed mid-flow: what was still owed is put where the hopper would have put it
  P.settle = function (trayRoom) {
    let guard = 100000;
    while (this.owed > 0 && guard-- > 0) { const r = this.dispenseOne(trayRoom); if (r && r.wait) this.swap(); }
    this.tidy();
  };
  // ready-made player load out for the tests: n marbles as full baskets plus one partial under the chute
  Bank.check = function (bank, expected) { return bank.total() === expected && bank.baskets.every(b => b.n >= 0 && b.n <= BASKET) && bank.tray >= 0 && bank.owed >= 0; };

  if (typeof module !== 'undefined' && module.exports) module.exports = Bank;
  else root.MarbleBank = Bank;
})(typeof globalThis !== 'undefined' ? globalThis : this);
