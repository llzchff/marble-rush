# Marble Rush v5 — changelog

v5 is built from v4. It keeps v4's board layout (128 nails, three rosettes, guard rows, one-way flap), its theme, UI and rules. v1–v4 are unchanged.

## What changed

### 1. The board is now a real incline
- The board lies at **37.5° from the floor** (`tiltDeg` in `src/physics.js`). The ball feels g·sin(37.5°) = 5,972 mm/s² along the board and presses on it with g·cos(37.5°) = 7,783 mm/s².
- **Rolling contact with the board.** The ball now has a roll state as well as its velocity. Sliding friction μ = 0.08 (steel on a waxed, lacquered board) turns slip into roll, using the solid-sphere inertia (I = 2/5·m·r²). A ball that rolls freely accelerates at 5/7 of the along-board gravity. After every nail bounce it slides briefly while it grips the board again, and that slip costs a little energy.
- Rolling resistance C_rr = 0.0025 (times the normal force) and a small air drag replace v4's single linear drag.
- **Why 37.5° and not v4's 33.4°.** v4's g = 5,400 mm/s² already stood for a 33.4° board, but the ball slid without rolling. With rolling friction at 33.4° the ball was too slow and went too far left. At 37.5° with μ = 0.08 the ball's average pace matches v4: median flight 3.55 s vs 3.64 s.
- The plunger's usable stroke now starts at 30% compression (was 26%). Rolling friction in the lane costs the ball some speed, and without this change twice as many weak pulls rolled back.

### 2. Three-dimensional look
- **Perspective.** The board is drawn as a plane leaning away from the player. The far (top) end is about 11% narrower and foreshortened. Side walls of the recess show the depth.
- **Height.** Nails are shafts standing 14 mm off the board with turned heads on top. Rails, dividers and the lane wall are 12 mm strips with visible side faces. The gold arch rail is a wall, and its LED dots sit on top of it.
- **Shadows.** Nails, rails, the steel ball and every tray marble cast a shadow on the board, offset away from the cabinet light. The ball is drawn raised by its own radius above its shadow.
- **The ball rolls visibly.** Two scuff marks on the steel turn with the ball's real roll, so rolling and sliding look different.
- **Lighting and glass.** The far end of the board is darker, glass reflections lie over the board, and the edge of the glass shows along the bezel.
- **Speed.** The board artwork is drawn in perspective once per resize. Moving parts are drawn straight onto the screen, each using the perspective at its own row, so the cost per frame is about the same as v4's.

### 3. Your marbles are real objects
- The tray under the channels holds your marbles as simulated glass spheres (9.2 mm). They feel the same tilted-board gravity (rolling, 5/7·g·sin θ) and collide with each other, the walls and the sloped floor.
- **Inserting.** The tray floor slopes about 2° toward the **insert slot (投珠口)** on the right. When you press START, the gate lifts, the bet marbles nearest the slot roll in and drop through it, then the gate closes. Each drop makes a sound and a short buzz. Up to 30 marbles are shown going in.
- **Payout.** A win pours out of the **dispenser chute (出珠口)** on the left. Bigger wins pour longer, from 0.5 s up to 3 s, with up to 60 marbles shown. A hopper motor hums while it runs.
- **Reserve heap (储备).** At most 90 marbles are live bodies. The rest sit in a heap on the left with a counter, and the heap refills the tray after a bet.
- The balance and the result still come only from the game rules and the steel ball's simulation. The tray only shows them.

### 4. Sounds and vibration
- **Nails by material.** Brass nails ring lower and longer; nickel-silver nails ring higher and drier. Pitch, loudness and brightness follow impact speed.
- **Other contacts.** Dividers give a short bright tink. The arch rail gives a soft ring. Walls and the lane give a metallic thud. Landing on the channel floor gives a deep knock. Very hard hits make the cover glass buzz.
- **Rolling.** The rolling noise follows the ball's real roll speed, and its hiss rises while the ball slides (slip).
- **Marbles.** Marble-on-marble clicks follow impact speed and are capped per frame. There are new sounds for the slot drop, the gate and the hopper.
- **Vibration.** Short buzzes scale with impact speed (6, 10 or 16 ms, at most one every 55 ms). The floor landing, slot drops and payout marbles each have their own buzz.

### 5. Text
- The pull tip is updated to the measured v5 pattern. The rules now explain the tray.

## Measured results, v4 vs v5 (same test scripts, same seeds)

12,000 launches each (`node test/simulate.js 12000`). The rattle test uses the same 4,000-launch sampling for both versions (`test/rattle-compare.js` method).

| Measure | v4 | v5 |
|---|---|---|
| Stuck balls / escapes / shaker nudges / speed-cap hits | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| Rolled back down the lane (free relaunch) | 583 (4.9%) | 589 (4.9%) |
| Weakest pull that leaves the lane | 4.8% | 4.8% |
| Channel share, lowest–highest | 4.61–10.90% | 3.35–15.20% |
| Chi-square vs uniform | 561.5 | 1,796.9 |
| Nail hits per launch | 46.3 | 45.7 |
| Rattle: lane changes in the last 75 mm (12,000 launches) | mean 2.69, 85.6% with 2+ | mean 2.83, 92.8% with 2+ |
| Rattle test (4,000, same sampling) | 2.66, 84.5% with 2+ | 2.81, 91.5% with 2+ |
| Flight time mean / median / p95 / max | 3.65 / 3.64 / 4.55 / 5.64 s | 3.58 / 3.55 / 4.49 / 5.40 s |
| Max penetration | 2.05 mm | 1.94 mm |
| Same pull repeated, 400 shots at 0.55: slots reached / top share | 12 / 12.5% | 12 / 14.8% |
| Pull vs channel correlation | −0.209 | −0.135 |
| Random-aim return per marble (theory 0.940) | 0.976 | 0.916 |
| Random-aim hit rate | 27.94% | 27.29% |
| Perfect-aim return (40-band table, 3,000 rounds) | 1.271 | 1.125 |
| Sessions, bet 5: median launches | 634 | 620 |
| Sessions, bet 25: median launches / reach 600+ | 54 / 37.1% | 56 / 38.1% |
| Replays from the same seed identical | 200/200 | 200/200 |
| Browser check FPS (iPhone, Android, iPad, desktop) | 60.6–60.9 | 60.9–61.0 |
| Browser errors | 0 | 0 |

Notes:
- **Spread is wider.** Channel 4 (index 3, under the left rosette) gets 15.2% and channel 12 gets 3.35%. Rolling balls follow their own path more closely, so the board sorts less evenly than v4. Lit slots are drawn at random, so random-aim return does not depend on spread. 0.916 vs theory 0.940 is about 1.3 standard errors over 11,411 rounds. I did not move nails to even it out: that is a separate tuning pass, and v4's layout was meant to stay.
- **Perfect aim pays less.** It fell from 1.271 to 1.125 because the same pull now scatters a little more.
- **Tray check** (`test/tray-check.js`, result in `test/results/tray-check.json`): with a bet of 25, all 25 marbles went into the slot and the tray refilled from the reserve within 3 s. A 150-marble payout poured 60 visible marbles and moved the rest into the reserve. No page errors.
