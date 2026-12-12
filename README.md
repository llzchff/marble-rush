# 弹珠狂潮 Marble Rush — 300 Marble Challenge

An offline, physics-based marble machine game for phones, tablets and desktop browsers. All in-game text is Simplified Chinese. Marbles are fictional and have no value.

## Play

Open `dist/marble-rush.html` in any modern browser. It's a single self-contained file with no internet, server or install needed. On a phone you can save it to your files and open it from there, or host it anywhere as a static file.

- **－ / ＋** set the bet (minimum 5, steps of 5, maximum 100).
- **开始 (Start)** spins the multiplier wheel and lights some channels.
- **Pull** the plunger down (drag down on the lower part of the screen or the knob) and let go. Deeper pull means a faster ball.
- Land in a lit channel to win bet × multiplier.
- Desktop keys: Enter = start, hold Space = pull, ←/→ = bet.

## Files

- `dist/marble-rush.html` — the playable game (built file)
- `src/` — editable source: `physics.js` (engine and machine layout), `rules.js` (reward table), `game.js` (graphics, sound, input, stats), `index.html`, `style.css`
- `build.js` — rebuilds the single HTML: `node build.js`
- `test/simulate.js` — physics and balance test suite: `node test/simulate.js 12000 test/results`
- `test/browser-check.js` — headless browser check (needs playwright-core and a Chromium binary)
- `test/results/` — raw results from the last run
- `docs/TESTING_REPORT.md` — measured test results
- `PROJECT_STATUS.md` — progress log

## Customise

- **Rewards:** edit `table` in `src/rules.js` (`mult`, `weight` = chance, `lit` = lit channels). The rules screen updates itself. Re-run `test/simulate.js` to measure the new return.
- **Starting marbles, bet limits:** `startMarbles`, `minBet`, `betStep`, `maxBet` in `src/rules.js`.
- **Bounciness, friction, gravity, spring:** `CFG` at the top of `src/physics.js` (`ePin`, `muPin`, `g`, `springK`, `springPreload`, `plungerMaxPull`).
- **Pins, windmills, guides:** `buildLayout()` and `CFG.spinners` in `src/physics.js`. After changes, run the suite to check for stuck balls and narrow gaps.
- **Colours and text:** `src/style.css`, `src/index.html` and the drawing code in `src/game.js`.

Then run `node build.js` to produce a new `dist/marble-rush.html`.

Saved data (settings, current session, personal best, last 50 sessions) lives in the browser's localStorage under keys starting `marbleRush.v1.`.
