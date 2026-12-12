# Marble Rush — physics and balance testing report

All numbers below were measured by running the game's own physics code (`src/physics.js`) and rules (`src/rules.js`) headless in Node.js with `test/simulate.js`. Nothing is estimated by hand. Raw data: `test/results/launches.csv` (one row per launch) and `test/results/summary.json` (every statistic). Run date: 12 Dec 2026. Runtime: 77 s on one CPU core.

Reproduce: `node test/simulate.js 12000 test/results`

## 1. Test setup

- **Launches:** 12,000 in the main run, plus 1,200 repeat-pull runs, 400 determinism replays and about 3,600 "skilled player" launches (about 17,000 physics simulations in total).
- **Launcher strength:** pull depth drawn uniformly from 0–100% for every launch. Each launch also gets a random seed (for the ±0.6% spring tolerance) and a random windmill phase.
- **Engine:** fixed time step of 1/240 s with 6 sub-steps (an effective 1/1440 s), impulse contacts with restitution, Coulomb friction coupled to ball spin, two collision passes per sub-step and positional correction. The exact same engine runs in the browser.

## 2. Stability

| Check | Result |
|---|---|
| Balls stuck forever (no landing within 40 s) | **0 of 12,000** |
| Balls needing the anti-stall shaker nudge | **0** |
| Balls escaping the cabinet (tunnelling) | **0** |
| Hits on the 6,000 mm/s safety speed cap | **0** |
| Deepest overlap with any obstacle | 1.79 mm (mean worst per launch 0.63 mm), for an 11 mm ball radius |
| Launches where the ball later moved faster than it was launched | **0** (no energy gain from collisions) |
| Identical replays with the same seed and pull | **200 / 200** (fully deterministic) |
| Gaps narrower than the 22 mm ball | none (smallest pin-to-pin gap 22.0 mm, pin to wall 23.4 mm, windmill clearance 25.6 mm) |

Flight time from release to landing: mean 3.50 s, median 3.53 s, 95th percentile 4.27 s, longest 5.26 s. A ball strikes 29 pins on average, and 69% of landed balls touch a windmill.

## 3. Launch strength and landing

Pull depth drives launch speed directly (correlation 0.967). Speed rises from about 560 mm/s at 5–10% pull to about 5,100 mm/s at full pull.

- **Below about 25% pull** the ball does not clear the top rail and rolls back onto the plunger. This happened on 2,981 of 12,000 launches (all with pull under 25%; the smallest pull that reached the field was 24.8%). The game treats this as a free relaunch, so no marbles are lost. The power gauge marks this zone in red.
- **Medium pull (35–55%)** lands mostly in channels 1–5. Mean channel 3.2–3.7.
- **Strong pull (60–100%)** lands mostly in channels 7–12. Mean channel 7.9–9.1.
- **Transition zones (30–35% and 55–60%)** spread across all 12 channels almost evenly.

So the player gets a real but loose say in left versus right, and no pull band locks onto one channel. The most likely channel in any 5% band never took more than 25% of its landings.

| Pull | Launch speed (mm/s) | Mean channel | Busiest channel share |
|---|---|---|---|
| 25–30% | 2,440 | 9.4 | 22.8% |
| 30–35% | 2,684 | 6.5 | 11.8% |
| 35–40% | 2,914 | 3.4 | 21.4% |
| 45–50% | 3,338 | 3.2 | 24.1% |
| 55–60% | 3,733 | 6.7 | 10.7% |
| 65–70% | 4,068 | 8.3 | 17.7% |
| 85–90% | 4,800 | 9.1 | 21.4% |
| 95–100% | 5,123 | 8.1 | 17.8% |

(Full 20-band table with per-channel counts: `summary.json` → `strength.bins`.)

**No repetitive trajectories:** the same pull, repeated 400 times with only spring tolerance and windmill phase varying, still reached all 12 channels at 35%, 55% and 80% pull (top channel 22.5%, 13.8% and 17.5%).

## 4. Channel distribution (9,019 landings)

| Channel | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Share % | 7.0 | 8.0 | 7.7 | 7.0 | 5.5 | 7.0 | 8.2 | 8.6 | 10.2 | 12.7 | 11.8 | 6.3 |

Every channel is reachable. The spread runs from 5.5% (channel 5) to 12.7% (channel 10), so it is not uniform (chi-square 569 against uniform). Because lit channels are drawn uniformly at random every round, this unevenness does not change the expected return for a player who doesn't aim.

## 5. Rules, multipliers and expected return

Final reward table (after tuning):

| Multiplier | Chance | Lit channels | Return for random aim |
|---|---|---|---|
| 2× | 30% | 5 | 0.250 |
| 4× | 30% | 2 | 0.200 |
| 6× | 20% | 2 | 0.200 |
| 8× | 12% | 1 | 0.080 |
| 10× | 8% | 1 | 0.067 |
| **Total** | | | **0.797** |

Measured on top of the 9,019 real landings (random lit draw each round):

- **Expected return per launch, random aim: 0.788 marbles back per marble bet** (theory 0.797). Hit rate 22.7%.
- Measured multiplier mix: 2× 31.1%, 4× 29.3%, 6× 19.6%, 8× 11.9%, 10× 8.2%.
- Hit rate by multiplier: 2× 42.3%, 4× 16.6%, 6× 15.2%, 8× 9.2%, 10× 8.0%.
- **Ideal skilled player: 1.21 return per marble, 30.7% hit rate** (3,000 fresh physics launches). This model player has memorised a 40-band map of where each pull lands (learned from 6,000 launches) and always aims at the band that best covers the lit channels. A real person can't match that precision, so this is an upper bound on what skill is worth.

**Tuning history:** the first table (2× lit 5, 4× lit 3, 6× lit 2, weights 28/30/22) gave a random-aim return of 0.88 (theory 0.90) and an ideal-aim return of 1.31, which let a careful player grow marbles almost without limit. Cutting 4× to 2 lit channels and shifting a little weight from 6× to 2× brought those to 0.79 and 1.21. A casual player now loses slowly, and good aim is clearly rewarded.

## 6. Session length (start 300, play until fewer than 5 marbles)

4,000 sessions per bet size, each launch drawn from the measured landings above with a fresh multiplier draw. Random aim.

| Bet | Mean launches | Median | 10th–90th pct | Mean peak | 90th pct peak | Highest peak | Sessions reaching 600+ |
|---|---|---|---|---|---|---|---|
| 5 | 295 | 256 | 144–500 | 337 | 400 | 625 | 0.1% |
| 10 | 147 | 118 | 56–278 | 372 | 490 | 1,510 | 3.3% |
| 25 | 58 | 36 | 14–124 | 447 | 700 | 2,500 | 17.7% |

Small bets give long, steady sessions. Large bets give short, swingy sessions with a real chance of a big peak. Peak marbles is the main score.

## 7. Fairness

- The landing comes only from the physics. There is no code path that steers the ball, and nothing reads the player's balance or history.
- The multiplier and lit channels are drawn before launch with `crypto.getRandomValues`, independent of the shot.
- The ±0.6% spring tolerance is drawn per shot from its own random stream, never from the outcome.

## 8. Browser checks (headless Chromium)

`test/browser-check.js` loaded `dist/marble-rush.html` at four viewports and played three rounds on each:

| Viewport | Console errors | Frame rate |
|---|---|---|
| iPhone portrait 390×664 @3× | none | 60.8 FPS |
| Android portrait 412×780 @2.6× | none | 60.9 FPS |
| iPad portrait 820×1080 @2× | none | 60.9 FPS |
| Desktop 1366×768 | none | 60.9 FPS |

Screenshots are in `docs/screenshots/`.

## 9. What could not be tested here

- **Real devices.** I could not run iOS Safari or a physical Android phone. Frame rates above are from headless Chromium on a server CPU, and real phones may be slower.
- **Vibration.** `navigator.vibrate` works on Android Chrome but isn't supported by iOS Safari. The vibration toggle has no effect there.
- **Sound.** I checked that the Web Audio graph builds without errors, but I could not listen to it.
- **Human aim.** The skilled-player figure uses a model, not real people.
