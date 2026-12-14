# Marble Rush v7 · 加注与新玩法 (2026-12-14)

Built from v6 (v6 folder untouched). Physics, board, 3D cabinet, bank model and the v6 start-up red-line check are unchanged.

## ① Bets of any count, top-ups after the draw, quick-add menu
- Bet is any whole number from 5 to 100 (rules.js `betStep` 1, was 5; `maxBet` 100 per round, top-ups included). The cabinet ＋/－ keys move by 1; held, they move by 5 after about a second.
- Top-up: after the multiplier is drawn and the channels light, the player can add marbles until the ball is launched, as on the real machine. Each added marble rolls from the tray through the insert slot. A win pays (everything inserted) × multiplier. Inserted marbles can't be taken back (－ says so). A top-up counts for that round only; the next round starts from the bet before the top-up.
- If the tray runs short, a basket is tipped into the cup first. Marbles still waiting when the ball is launched are cancelled with a message, never lost.
- Quick-add menu: side button 加珠 (glows when a top-up is possible) opens a panel with ＋1, ＋5, ＋10, ＋20, 加满, and 回到 5 颗. ＋1 held keeps adding one by one. Before START (auto insert) it sets the bet; in manual insert, and after the draw, each button puts that many marbles in. The 投珠 button (manual insert) also works for top-ups. Panel and button follow the left-hand setting; text goes through the 简/繁 switch (21 characters added to the map, incl. 练/习 that were missing in v6).
- Keyboard: ↑ +1, Shift+↑ or PageUp +10, A opens the panel.
- Caption shows 投入 N · 命中得 X live while topping up; a hint line says a top-up is still possible.

## Odds (user decided 2026-12-14: keep, the player may come out ahead)
- Standard machine, random aim, flat bet: 94.0%. Topping up to 100 only on 4×/6×/8× (return per marble 1.33/1.50/1.33), base bet 5 otherwise: 127.8% theory, +6.67 marbles per round on an average 24-marble bet.
- Measured with the real physics (test/topup-strategy.js, 3,000 rounds, random pull 10-95%, results/topup-strategy-standard.json): 609 rounds topped up; return 150.1% (154.0% with bonus rounds); flat 5-marble bets in the same run 100.7%; 0 accounting errors. Big bets on a few multipliers make 3,000 rounds a noisy sample, so the theory figure (127.8%) is the better guide.
- Other machines, same strategy (theory): 刺激机 188.4% (top up on 20×/50×); 稳健机 has no multiplier above 100%, so topping up doesn't help (92.1%).
- Bonus rounds add about 0.17 marbles per marble bet on the standard machine (theory, flat bet).

## New features (user said yes to all five, 2026-12-14)
1. **Bonus rounds**: a hit on the machine's top multiplier gives 3 free rounds with all 12 channels lit; each pays the winning round's bet × 2 (rules.js `bonus`). Nothing is inserted, no top-ups. Saved across reloads.
2. **Three machines** (菜单 > 机台, only while idle with nothing inserted): 稳健机 2/3/4/5/6× (6/3/3/2/2 lit, 92.1%), 标准机 (v6 table, 94.0%), 刺激机 3/6/12/20/50× (2/2/1/1/1 lit, 95.5%). The board lenses and printed 'N 槽' labels repaint at once; the rules table shows the active machine.
3. **Daily challenges** (菜单 > 每日挑战): three a day from a pool of 8, same three all day, picked by the local date; rewards 25-50 marbles come out of the hopper like a win, once each. Practice rounds don't count.
4. **Auto-launch** (菜单 > 自动发射): power 8-100% and 10/20/50/unlimited rounds; START, roulette, pull and release by itself; a red 停止自动 button stops it. Stops when marbles run out, on power-off, new game or finish.
5. **Vibration**: already in v6 (wins, near misses, basket swaps, off switch and 轻/中/强 in the menu). Added patterns for bonus rounds, challenge rewards and each top-up marble. iPhone Safari has no vibration.

## Tests
- No headless browser in this session (browser download is blocked here), so nothing was drawn or screenshotted. New `test/harness.js` runs the real physics.js, rules.js, bank.js and game.js in Node with stand-ins for the page and the 3D renderer.
- `test/v7-check.js`: 18 checks, all pass (results/v7-check.json): any-count bets; top-up 7 → 17 → 100 cap, win = 100 × mult; next round back to 7; manual insert quick-add 5+3 then +20 after the draw; reload returns inserted marbles; practice can't top up; bonus 3 rounds, all lit, +20 each, nothing inserted; machine switch blocked mid-round, saved across reload; daily reward paid once; auto-launch 10 rounds at exactly 55% then stops, stop button works; 400-round fuzz (random bets, 6,223 top-up marbles, machine and insert-mode switching, 6 bonus rounds) with the marble count checked every 0.05 s: 0 errors.
- `test/bank-check.js` re-run: all pass, 20,000-op fuzz 0 violations.
- Not re-run: the 12,000-launch physics simulation (physics unchanged) and the browser checks.

# Marble Rush v6 · 写实街机版 — Stage 3

## Fix: black 3D view (14:20 UTC report; screenshot 14:31 UTC showed the Claude desktop app, wide artifact pane)
- Start-up check added in the page head: any error while the page loads, including a WebGL context that can't be created, is shown in a red line at the top. After 6 s, if the game hasn't started or the 3D view hasn't drawn a frame, the line says so and gives the reason. Measured: with WebGL switched off in the test browser, the line reads "这个浏览器窗口无法启动 3D 画面（WebGL 2 不可用或被关闭）…" with the exact error; with WebGL on, no line appears and the game runs.
- At the user's window size (1352×1234, 1.5x screen) the headless browser draws the machine normally with 0 errors, so the real cause is still unconfirmed. Most likely the app's viewer could not create a WebGL 2 context (the side buttons are plain HTML and still show).
- Earlier note (written when the report was thought to be from a phone): on the user's screen the 3D view stayed black while the side buttons showed. It could not be reproduced here: in a headless browser set up like a phone (3x screen, 2 GB, 4 cores, touch) all four quality levels draw normally with 0 errors (`test/mobile-black-check.js`). The page is now built so that the same fault can no longer leave a silent black screen, and so that the phone itself says what went wrong:
  - The game loop schedules its next frame first, so an error in one frame can no longer stop the game (before, a single error stopped every later frame).
  - A drawing error steps down: low quality first, then simpler glass (no refraction or clear coat), then plain materials. A shader that the phone's GPU can't compile is caught the same way.
  - If the phone frees graphics memory (lost GPU context), the game saves, reloads once the GPU is back, and from then on starts on low quality on that device.
  - A red line at the top of the screen says what happened, for example 画面出错，已改用低画质：…, and goes away after 90 good frames. If WebGL 2 can't start at all, it says that.
  - Phones (touch screen narrower than 600 px) now start on 中 in 自动, which uses less graphics memory than 高.
- Measured (`test/gfx-failsafe-check.js`, phone set-up): three forced drawing errors → low, then plain materials, picture still drawn, loop kept running; forced shader error caught; lost context → saved, reloaded, low quality, running; 0 page errors.

## After Stage 3, round 3: a free pile in every basket; baskets drawn in one go
- The basket heap now forms by itself. Each marble drops from the tube mouth onto whatever is already there, bounces, rolls off the heap, and stays exactly where it comes to rest, turned the way it rolled. No two baskets look alike, and the heap grows into a mound under the tube that spreads toward the walls. The spots from the offline pile are now only used for marbles that land without a live body (skip, more than 48 landing at once, or after a reload), and only if that spot is free; otherwise the marble is dropped instantly with the same physics.
- Safety net: before a marble is laid to rest it is pushed clear of any marble it still presses into; if it is wedged, it lifts free and rolls on; after 4 s it is dropped again from a nearby spot.
- Measured (`test/settle-check.js`): win of 450 at normal speed: 440 live landings, 440 at rest, 0.38 s average to rest, at most 12 live at once, deepest overlap between resting marbles 0.26 mm, full basket heap top 52 mm (basket wall 48 mm, so a full basket is slightly heaped), total exact, 0 errors. Then a skipped win of 1,000 on top: 138 marbles dropped instantly, 855 at their offline spots, first frame after the skip 16.5 ms (headless), deepest overlap 0.5 mm, total exact.
- All baskets are now 3 instanced meshes for the whole scene. With 35 baskets (10,300 marbles, quality 高) the basket view takes 474 draw calls (was 702; it was 1,170 before Stage 3 polish). Headless FPS did not change (0.70–0.72), because software drawing is limited by triangles, not calls.

## After Stage 3, round 2: marbles land for real in the basket
- A marble that comes out of the guide tube is now a live body for its first moments in the basket: gravity (9.81 m/s²), contact with the basket floor and walls, with the marbles already lying there and with other marbles still landing (the one that came first keeps its way), restitution 0.32, rolling friction, and it rolls (turns about the axis across its path). Once it is slow and has found its place it goes to sleep and is drawn at its resting spot of the pile, the same spot the offline 300-marble physics pile (tools/gen-pile.js) found. Up to 48 bodies are live at once; counting never depends on them, so totals and the 300 cap are unchanged. Skipped payouts land without the animation.
- Measured (`test/settle-check.js`, win of 450 at normal speed): 440 marbles landed in baskets, 440 went to sleep, 0 left awake, average 0.68 s from landing to sleep, at most 17 live at once; every marble slept within 0.39 mm of its pile spot; 31 of 440 (7%) jammed against a neighbour and slipped the last bit home without contact after 2 s; total 750 exact, no basket over 300, 0 violations, 0 page errors.

## After Stage 3, round 2: instant skip; quality switch
- Skip is now instant for the counting: every marble still owed is dealt out at once. As much as fits goes to the upper tray through the hopper mouth as usual; the rest is booked straight into the baskets under the chute, changed at exactly 300 each. Only the few marbles already in the chute (6–9) finish their fall, about 1.2 s. Measured (`test/skip-quality-check.js`): wins of 400, 1,000 and 2,500 skipped after 1 s → 0 owed at once, totals 700 / 1,700 / 4,200 exact, 1 / 4 / 12 full baskets, no basket over 300, 0 errors.
- 菜单 > 画质: 自动 / 高 / 中 / 低 (saved). Auto starts on 中 on a device that reports ≤3 GB memory or ≤4 CPU cores, otherwise 高, and steps down if frames run slow. 低 turns off shadows and ball reflections, uses simpler (non-refracting) glass and 1x pixels. Measured with 2,664 marbles on screen: triangles 3.04 M (高) / 2.35 M (中) / 1.64 M (低).

## After Stage 3: 简/繁 repaints the cabinet at once; faster skip
- Switching 简体/繁体 now repaints the fixed text on the cabinet straight away (marquee 弹珠狂潮/彈珠狂潮, the LED labels on the head panel, the 开始/開始 button legend); before, it changed on the next load. Checked in `test/trad-retext-check.js` (the repaint drew 彈珠狂潮, 彈珠, 開始; 0 errors).
- Skip now runs the payout hopper at 40x (was 16x). Every marble still travels its full route, so the time left after a skip is mostly the marbles already in the air: 400 marbles finished in 3.0 s of game time after the skip (was 3.9 s); a 10,000-marble payout at skip speed took 75.5 s of game time (was 98.5 s), counts exact (10,300, 0 errors).

## After Stage 3: fewer draw calls for baskets
- Each basket is now 3 meshes (floor, clear walls, rim) that share geometry built once, instead of 9 boxes each with its own geometry.
- Measured (`test/perf-10000.js`, headless software graphics; before: `results/perf-10000-before-merge.json`): basket view with 10,300 marbles 1,170 → 702 draw calls; machine view 476 → 456. Software frame rate is limited by triangles, so it barely moved (basket view 0.75 → 0.73 FPS, machine view 1.13 → 1.24); a phone GPU gains more from fewer draw calls, not measured. Counts after the 10,000 payout: 10,300 exact, 0 errors.

## After Stage 3: even channel spread (nails only)
- The two fans of three nails under the side rosettes were re-set: outer nails ±38 mm from the centre nail (was ±33), centre nail 4 mm lower than the outer ones (was 6). Their outer nails sat right above channels 3 and 10 and shaded them.
- Measured on 12,000 launches each (`test/simulate.js`; before: `results/summary-before-spread.json`, after: `results/summary.json`): channel share 4.22%–13.50% → 5.68%–12.73%; chi-square against an even spread 1,446 → 499; 0 stuck, 0 escaped, 589 too-weak returns in both; 200/200 identical replays; return per marble bet with random aim 0.936 → 0.933 (the rules' theoretical 0.94 does not depend on the spread).
- Tried and rejected (each 4,000 launches, `tools/spread-tune.js`): a splitter nail under the centre diamond, nail pairs and triangles above the centre channels, extra guard rows (these trapped balls), wider/narrower/lower fans.

## Stage 3, step 6: classic and realistic look (section 9)
- 菜单 > 画面风格: 经典 (as before: floating win numbers, the 大奖 banner, hints, the pull gauge) or 写实 (none of these: the overlay canvas draws nothing, no win shake or sparks; only the machine, its lamps, displays, sounds and moving parts show what happened). Accounting is the same in both.
- Measured (`test/look-check.js`, a forced 10x win): classic drew 9,551 overlay pixels and the banner; realistic drew 0 overlay pixels and no banner; counts correct in both.

## Stage 3, step 5: manual insert (section 9)
- 菜单 > 投珠: 自动投珠 (as before) or 手动投珠. In manual mode a 投珠 button appears beside the 珠篮 button (it follows the left-hand setting); each tap rolls one marble from the tray into the slot, holding it keeps inserting. START needs at least 5 inserted, and the round's bet is what went in, up to the usual maximum.
- Inserted marbles are saved; a reload or ending the session returns them. Checked in `test/manual-insert-check.js`.

## Stage 3, step 4: tests and deliverables (section 11)
- New `test/stage3-check.js`: 100 rounds, skip during payout, next round during payout, reload during a basket swap, frame rate per state. All passed with 0 accounting errors and 0 page errors; numbers in `docs/TEST-REPORT-STAGE3.md`.
- New docs: `docs/V5-VS-V6.md`, `docs/KNOWN-ISSUES.md`, `docs/TEST-REPORT-STAGE3.md`.
- New TXT copy of the game: `dist/marble-rush-v6.txt` (rename to .html to play).

## Stage 3, step 3 (part): performance with 10,000 marbles (section 10)
- Glass marble shells use fewer triangles (16×11 instead of 20×14).
- A basket sitting under another one in a tower no longer draws its marbles (the top basket hides them); every count stays the same.
- Measured (`test/perf-10000.js`, headless Chromium + SwiftShader software graphics, not a phone or GPU): paying out 10,000 marbles took 98.5 s of game time at skip speed with 0 conservation errors, ending at 10,300 marbles = 33 full baskets + 1 partial + 110 in the tray. The game logic used 2.9 ms of CPU per second of game time. Drawn marbles fell from 6,076 to 1,948 and triangles from 11.4 million to 3.0 million; software frame rate rose from 0.91 to 1.13 FPS (machine view) and 0.33 to 0.75 FPS (basket view).

## Stage 3, step 2: options (section 9), so far
- 文字: 简体 / 繁体. Every Chinese character the game uses has a Traditional form (131 characters differ); page text and text drawn on the machine's displays switch at once; the fixed labels printed on the 3D machine change the next time the game opens.
- 操作手: 右手 / 左手 swaps the 珠篮 and 视角复位 buttons to the other side.
- 练习模式: free rounds. No marbles go in or come out, the result shows 练习：命中 / 未中, and practice rounds stay out of the statistics.
- 历史记录 now opens with the last 10 / 50 / 100 rounds: hit rate, net marbles and return per marble bet, kept across sessions.
- 慢动作重播上一球 in the menu: the last ball's real recorded path at quarter speed, with that round's lit channels; tap to stop.
- 关机 / 开机 in the menu: the marquee, displays, multiplier lamps, buttons and cabinet lights go dark; switching on, each lamp warms up after its own delay with a short flicker, with a relay clunk and transformer hum. The game opens with this power-on. While off, START and the launcher do nothing; a tap on the machine switches it on.
- Checked headless: in Traditional mode no simplified character is left in the page text; a real round took 5 marbles and a practice round took none, with the total exact both times; the statistics table matched the logged rounds.

## Stage 3, step 1: sound and vibration (section 7)
- Every sound now belongs to one material family, each with its own volume: 钢珠 (nails, plunger, landing, glass buzz, rolling), 玻璃弹珠 (marble clicks, slot, pour, chute, basket), 机械 (gates, hopper motor, basket change, ball return, buttons), 灯光与提示音 (roulette, lamps, win/lose), plus 总音量. In 菜单 > 音量与震动; saved.
- New sounds for the Stage 2 parts: basket pouring into the loading cup, marbles rattling down the guide chute, marbles landing in a basket (higher as it fills), the basket sliding along the shelf and the empty one being set down, the steel ball dropping and returning to the launch lane.
- Vibration strength 轻 / 中 / 强. Small buzzes are spaced at least 120 ms apart (60 ms on 强), 轻 skips the smallest ticks, and nothing vibrates before the first tap.
- Checked headless: no errors, settings saved and restored, a 400-marble payout with all the new sounds kept the total exact. How it sounds can't be checked in headless testing.


Built from v5 (v5 folder untouched). Single offline HTML: `dist/marble-rush-v6.html` (about 940 KB, Three.js r187 bundled inside, no network needed).

## What changed in Stage 2 (baskets, glass marbles, mechanical flow)

### Marble baskets (section 4)
- New bank model (`src/bank.js`): every marble is in exactly one place: the upper tray, a basket, or "still to be paid out". The total shown is always tray + all baskets + still to come. The 60 / 30 visual caps of v5 and Stage 1 are gone.
- 300 marbles per basket. A new player starts with one full basket on the shelf.
- Payout path: the hopper fills the upper tray first (up to 110 marbles). When the tray is full, marbles go down a clear guide chute under the deck into the basket on the shelf.
- A basket counts a marble the moment it leaves the hopper, so a basket can never get more than 300 even with marbles still in the chute. At 300 the payout pauses, the full basket slides along the shelf and an empty one is put under the chute (1.15 s), then the payout continues.
- Shelf with 4 places; more baskets stack in towers of 5 beside the machine; spare empty baskets stand on the floor.
- Refill: when the tray holds fewer marbles than the bet, a basket (the partial one first) is lifted, tipped into a loading cup on the left of the glass, and the marbles roll into the tray from its left wall. Pouring stops when the tray reaches 110.
- Each basket shows a natural pile: 300 positions precomputed offline by a soft-sphere simulation of marbles poured one by one (`tools/gen-pile.js`); a basket with n marbles shows the first n. Marbles keep their look when they move from basket to tray.
- Basket panel (珠篮 button): total = full baskets × 300 + partial + tray + still to come, a chip per basket, 换上空篮 (manual change), 返回机台. The camera moves to a view of the shelf.
- Menu: payout speed 1× / 2× / 4× / skip, and automatic basket change on/off (off = the payout waits for 换上空篮).
- Status line: 总数 / 满篮 / 本篮 x/300 / 上皿 / 出珠.

### Glass marbles (section 5)
- Instanced glass marbles (up to 7,000 drawn): clear shells with transmission, milky shells, cat's-eye vanes, two-colour swirl ribbons, tinted glass and (high quality) small bubble clusters. Muted colours, no candy look. Low quality uses simpler transparent shells.

### Mechanical flow (section 6)
- All bet marbles roll through the tray gate into the insert slot (no 30-marble cap). START waits until the tray actually holds the bet.
- Nothing appears from nowhere: every marble comes from a basket through the cup, or from the hopper into the tray or down the chute.
- Steel ball return: after a round the ball sinks at the channel, travels behind the board (hidden) and rises out of a hole in the launch lane. Pulling is blocked during the return (1.05 s).
- The 15 steps are listed in `docs/MECHANICAL-FLOW.md`.

## Measured in Stage 2

### Basket arithmetic (`test/bank-check.js`, Node, exact)
| Test | Result |
|---|---|
| 299 + 1 | baskets [0, 300] — the full basket moves on, an empty one is under the chute |
| 300 + 1 | [1, 300] |
| 295 + 150 | [145, 300] |
| 599 + 1000 | [99, 300×5], 5 full |
| 600, insert 100 | [300, 200], tray empty |
| refill takes the partial basket first | yes (the 40 basket) |
| 5 left, insert all, reload | 5 back in the tray |
| reload during a payout | total kept, tray 110, [130, 300] |
| reload during a basket change | total kept, 2 full |
| random fuzz, 20,000 operations | 0 violations, final total 1,057,370 = expected, up to 3,608 baskets |

### In the browser (`test/stage2-check.js`, headless Chromium + SwiftShader software graphics, 390×844, game clock stepped by the test)
- Conservation checked at every step of every flow below: 0 violations.
- New player: 300 in one basket → pour of 100 into the tray → tray 100, basket 200.
- Payout of 400 with 95 in the tray: tray filled to 110, 385 down the chute, first basket change after exactly 300 → baskets [85, 200, 300], no basket ever above 300.
- Manual change: the 85 basket moves to the line, an empty one comes under the chute.
- Bet of 100: all 100 marbles rolled into the slot in 2.2 s of game time; forced pushes 0.
- Reload during a payout (with a round in progress): the bet in play is returned and the unpaid rest is put in the baskets; total 845 + 100 returned = 945, ok.
- Found and fixed: a refill pour that was still running while a payout filled the tray could push the tray to 134 (cap 110). Pours now stop at 110 and the rest stays in the basket.
- Frame rate (software graphics, not a phone or GPU): 1.2 FPS idle, 1.6 FPS during a payout. Scene: 458 draw calls, about 767,000 triangles, 286 glass marbles drawn. Not meaningful for real devices; Stage 3 is the performance stage.
- No real-device testing was possible.

### Screenshots (`docs/screenshots/s2-*.png`)
Pour from a basket, full tray, launch lane, chute payout, basket view, after a manual change, small phone and desktop.

## Known issues (Stage 2)
- The basket pile is a precomputed settled pile; marbles landing in a basket animate onto their spot rather than being simulated against each other.
- Skip = the payout runs 16× faster to the end; it does not jump.
- The routes inside the cabinet (ball return behind the board, chute inside the stand) are hidden, as in a real machine.
- On tall phone screens the shelf is outside the machine view; the 珠篮 button shows it.
- In headless testing animations run slowly because frames are rare; basket slides were checked settled after 25 s.
- Sound for the new parts, the remaining options and performance work are Stage 3.

---

# Stage 1 notes

## What changed in Stage 1

### Real 3D machine (render3d.js, Three.js r187, bundled locally)
- The whole machine is now a real 3D scene: a cabinet standing in a dim arcade room, board leaning back at the same 37.5° the physics uses, one consistent key light with real shadows, PBR materials, ACES tone mapping.
- Physics and rendering are separate: `physics.js` is unchanged in code apart from configurable fan nails; the renderer only reads ball, plunger and game state.
- View: fixed default camera fitted to the screen and safe areas; drag above or beside the board turns the view a little (±12° left/right, ±8° up/down); pinch or wheel zooms (1×–1.8×); a "视角复位" button (or key 0) resets.
- Board: lacquered purple with metal flake, printed gold pinstripes and channel labels, baked contact shadows under every nail and wall, a roughness map with wear where the ball runs most, clear coat.
- Glass: a separate glass sheet with reflection only (no milky wash), fine scratch map, a visible green edge at the frame.
- Frame: chrome bezel, domed screws with slots, seams, gold outer rail, cabinet sides with chrome trim.

### Steel ball
- Polished steel (metalness 1) with a scratch/roughness map that turns with the ball's roll (rotation integrated from the physics' rolling velocity).
- Reflections come from a cube camera placed at the ball each frame (high quality 128 px, medium 64 px every other frame, low uses the room environment), so the nails, lit lamps and LEDs near the ball show in it and do not turn with the ball.
- Contact shadow (soft dark spot) under the ball plus its real cast shadow.
- After a round, the ball now sinks into the recovery hole instead of fading out (full recycling path comes in Stage 2).

### Nails
- Every nail is a 3D part: shaft (radius = physics radius, 19 mm tall), base flange, flat head with a slight dome. Brass and nickel-silver are different materials (colour and roughness); each head is turned randomly so highlights differ. One instanced mesh per metal.

### Launcher, buttons, LED modules, lamps
- Coil-spring launcher: a 12-turn steel wire spring (1.7 mm wire, 16 mm coil) between the plunger head and an end stop, rebuilt every frame as it compresses; closed end coils; after release a damped surge wave runs through the coils. Centre rod, chrome plunger head with a rubber pad, brass bushing at the stop, knob on the rod in a chrome slot, so the knob moves exactly with the plunger.
- Physical buttons (－, ＋, 开始, menu, sound, vibration): translucent caps in chrome bezels that travel in when pressed and spring back with a small overshoot (damped spring).
- LED modules: black housing, chrome ring, 7-segment display with unlit segments faintly visible, smoked acrylic mask on top. VFD-style stats strip. Back-lit marquee.
- Multiplier display: flush lenses inlaid in the board (domes would hit the ball's path), dot-matrix readout window.
- Channel lamps: frosted lens behind each lit channel, and real point lights (pool of 5) that light the nearby nails and the ball.
- Rail LED bulbs along the arch.

### v5 bugs fixed (section 8)
1. **Pull lever range**: the pull is now measured along the knob's own travel on screen, and full pull fits between where the finger starts and the bottom of the screen. Measured with a real pointer pressed on the knob centre and dragged down: 100% reached on all 5 tested screen sizes (375×667, 390×844, 430×932, 820×1180, 1366×768).
2. **Save-restore order**: a bet still in play when the page closed is returned first, and only then is the balance checked. Before, a session with 3 marbles + 5 in play was thrown away and a new 300 game started.
3. **Payout spawn**: the payout chute mouth moved inside the tray (x 35.5–38.5; tray wall at 30 + marble radius 4.6 = 34.6). Measured: lowest marble x after payouts 34.6–42.6 on all 5 screens.
4. **Payout count in sync**: the marble count on the LED now counts up as each marble drops out of the chute (one drop may stand for several marbles in a big payout). The payout delay is a game timer, not a setTimeout. Tap during a payout finishes the count at once.
5/6. **No duplicate or missing payout**: the balance is credited once, when the ball settles, and saved; the pour is only a display of it. Restart and settle cancel any pour in progress. The automatic "game over" settle is a game timer too, so a quick restart can no longer trigger it on the new game.
7. **Slot spread** (see below): fixed with nail positions only, tested before and after.
8. **pointercancel** now cancels the pull safely (spring returns, no launch). Measured on all 5 screens: phase back to "ready", pull 0, ball not launched.

### Slot spread (bug 8.7) — nail changes only, no steering
Cause found: the two 3-nail "fans" under the side rosettes acted as funnels into channels 4 and 9; channel 4 was high at every pull strength, so it was structural, not a pull effect. Several layouts were tried (convex fans, no fans, narrow fans, a splitter nail; the splitter and narrow fans trapped balls and were rejected). A random search over fan position/width/shape, the right wall arcs and the low wall bumps (36 candidates × 2,000 launches, any candidate that created a new ball-trapping gap rejected) picked the final layout:
- fans moved from x 104/267, y 514, ±31 mm, middle +10 to x 110/262, y 521, ±33 mm, middle +6
- right wall arcs y 368/482 → 366/507; low wall bumps y 590 → 589

| 12,000 random launches | v5 | v6 |
|---|---|---|
| Lowest channel share | 3.35% (ch 12) | 4.22% (ch 10) |
| Highest channel share | 15.20% (ch 4) | 13.50% (ch 6) |
| χ² vs even spread | 1796.9 | 1446.5 (−19.5%) |
| Stuck / escaped | 0 / 0 | 0 / 0 |
| Rolled back down the lane | 589 | 589 |
| Nail hits per launch | 45.7 | 45.1 |
| Lane changes below guard rows (mean) | 2.83 | 2.71 |
| Balls changing lane 2+ times | 92.8% | 86.6% |
| Random-aim return | 0.916 | 0.936 |
| Perfect-aim return | 1.125 | 1.245 |
| Narrow nail gaps (5 mm to ball size) | 42 | 43 |

The spread is better but still not even (4.2–13.5%). A skilled player's best return went up (1.125 → 1.245); random play stays under 1.0.

## Measured in the browser (headless — see the note)
Headless Chromium with SwiftShader (software WebGL running on the CPU, 4 cores), device pixel ratio 1:

| Screen | idle FPS | flight FPS | payout FPS | console errors |
|---|---|---|---|---|
| 375×667 | 3.2 | 1.4 | 3.3 | 0 |
| 390×844 | 2.8 | 1.5 | 2.6 | 0 |
| 430×932 | 2.3 | 1.5 | 2.5 | 0 |
| 820×1180 | 1.8 | 1.2 | 1.9 | 0 |
| 1366×768 | 2.2 | 1.4 | 2.5 | 0 |

These frame rates come from software rendering with no GPU and do **not** show how fast it runs on a real phone, iPad or desktop GPU. No real-device testing was possible here. v5's 2D version measured about 61 FPS in the same headless setup, so the 3D version is far heavier; real-device FPS is the main open question for Stage 3 (quality low/medium/high/auto is already wired in; auto steps down when frames are slow).

## Known issues (Stage 1)
- Real-device frame rate unknown (see above). The ball's cube-map reflection renders the scene 6 extra times per frame on high quality; medium halves it, low turns it off.
- The tray is still the v5 temporary tray (live marbles capped at 90, payout visual capped at 60 drops). Baskets, the 300-per-basket system and no visual caps are Stage 2.
- Glass marbles in the tray are simple glossy spheres; real glass marbles (transparent, cat's-eye, swirls, bubbles) are Stage 2.
- Ball recycling path, sounds per material, optional features, Simplified/Traditional switch: Stages 2–3.
- Slot spread improved but not even (4.2–13.5%).

## Save / reload / restart checks (headless, test/save-check.js → test/results/save-check.json)
- Saved session with 3 marbles and a 5-marble bet in play, then the page opened: balance 8, launches 40 kept (v5 started a new 300 game here).
- Reload right as a winning round settled (10 marbles still to be shown on the LED): after reload the balance is 13 and the LED shows 13 — paid once, nothing lost.
- Restart from the menu during a 200-marble pour: new game shows 300, nothing left pouring.
