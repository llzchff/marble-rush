// Measured return of "top up only on good multipliers" with the real physics and game flow (Node harness).
// Base bet 5; after the draw, top up to 100 when mult*lit/12 > 1; random pull 10%-95%. Bonus rounds included.
// Usage: node test/topup-strategy.js [rounds] [machine]
const load = require('./harness.js'), fs = require('fs'), path = require('path');
const N = +(process.argv[2] || 1000), mach = process.argv[3] || 'standard';
const M = load(); M.chooseMachine(mach);
const q = () => { for (let i = 0; i < 400 && (M.B.owed > 0 || M.T.hop || M.T.pour || M.T.payDelay > 0); i++) M.advance(0.1); };
q(); M.advance(2);
let rounds = 0, bet = 0, won = 0, flat = { bet: 0, won: 0 }, bonusWon = 0, bad = 0, topped = 0;
while (rounds < N) {
  if (M.G.phase === 'idle') { if (M.S.balance < 200 && !M.S.bonus) M.payTest(1000); M.S.bet = 5; M.pressStart(); }
  if (M.G.phase === 'ready') {
    const bonus = M.G.bonusRound, t = M.RULES.table.find(x => x.mult === M.G.mult);
    if (!bonus && t && t.mult * t.lit / 12 > 1) { M.addMarbles(1000); topped++; for (let i = 0; i < 80 && M.T.topWant + M.census().inserting > 0; i++) M.advance(0.05); }
    const b = bonus ? 0 : M.census().pending;
    M.launchWith(0.1 + Math.random() * 0.85);
    while (M.G.phase !== 'result') { if (!M.advance(0.05).ok) bad++; }
    if (bonus) bonusWon += M.G.winAmount; else { rounds++; bet += b; won += M.G.winAmount; flat.bet += 5; if (M.G.lastResult) flat.won += 5 * M.G.mult; }
  }
  if (!M.advance(0.05).ok) bad++;
}
q();
const r = { machine: mach, rounds, topped, marblesBet: bet, marblesWon: won, bonusWon, returnWithTopUp: +((won + bonusWon) / bet).toFixed(4), returnWithTopUpNoBonus: +(won / bet).toFixed(4), flatBet5Return: +(flat.won / flat.bet).toFixed(4), accountingErrors: bad, ok: M.census().ok };
fs.writeFileSync(path.join(__dirname, 'results', 'topup-strategy-' + mach + '.json'), JSON.stringify(r, null, 1));
console.log(JSON.stringify(r));
