# 弹珠狂潮 v3 changelog: hand-crafted nail board

Built on v2. v1 and v2 are left untouched in their own folders. Kept as they were: the UI, colour theme, LED displays, the 2x-10x multiplier arc, the bottom marble trough, all v2 features and the v2 reward table (2x 5 lit, 4x 4, 6x 3, 8x 2, 10x 1).

## What changed, point by point

### 1. The uniform grid is gone; the board is laid out by zone
The even 7-8 nail grid (pitch 34 mm, 11 rows) has been removed. The board is now built from separate, hand-placed zones:
- **Crown arch:** 11 nails on a 185 mm arc that sweeps from the left wall to the right wall under the display.
- **Inner arch:** 7 nails on a 152 mm arc. They sit staggered against the crown arch, so a ball falling through one gap meets a nail on the next row.
- **Windmill guide rings:** 4 nails around each of the three windmills, set 55 mm from the hub at 30°, 64°, 116° and 150°. The top of each ring is open, so balls are funnelled down onto the arms. The sides then guide them around.
- **Centre diamond:** 4 nails between the two lower windmills.
- **V clusters:** a 3-nail point-up V on each side, under the arch ends.
- **Fans:** a 3-nail curved fan under each lower windmill.

### 2. Upper arch deflector nails; the long top-left bar is gone
- **Removed:** the long slanted guide bar on the top left.
- **Rim bumps:** 3 brass nails sit in the upper-left rim at 145°, 160° and 172°. They kick a ball that is sliding down the rail back into the field.
- **Inner rim nails:** 4 brass nails follow the top curve at 165 mm from the arch centre, at 100°, 118°, 136° and 154°. They stay outside the 2x-10x display. A ball that hugs the rail passes behind them. A ball that leaves the rail early, which depends on launch force, hits them.
- **Brass ramp:** a short curved ramp of 6 brass nails sits where the left rim meets the wall. It throws a ball coming down the rail back into the field, further the faster the ball comes. It is about a third of the old bar's length.

### 3. Shooter exit and side walls
- **Flap:** the long diagonal bar across the top-right exit is gone. In its place is a compact 28 mm one-way flap at the arch entrance, hinged at the cabinet wall with a brass pin. It now lifts visibly while the ball comes up the lane.
- **Right wall:** the two floating slanted sticks are gone. Each is replaced by a 4-nail brass arc that curves gently away from the wall at the same height.
- **Left wall:** three matching brass arcs.
- **Low wall nails:** silver nails just above the channels on both walls replace the v2 kicker stubs. They still help wall-hugging balls reach channels 2 and 11.

### 4. Bottom guard nails on the 12-lane pitch
There are three rows above the channels, on the 30.9 mm lane pitch:
- **Bottom row:** a nail centred straight above each of the 11 lane dividers, 15 mm above the divider tops.
- **Middle row:** nails over the lane centres, staggered half a lane.
- **Top row:** another row above the dividers.

Each gap is about 23 mm, just wider than the 22 mm ball, so balls hesitate and bounce between neighbouring slots before they drop. Measured over 12,000 launches, 83.6% of balls now cross between lane columns at least twice in this last stretch. Under the same 4,000-launch test, the figure was 32.8% in v2 and is 84.3% in v3.

### 5. Bigger, brass and silver nails
- **Size:** field nails are 9 mm across (v2 pins were 6 mm), both on screen and in the physics. Bottom guard nails are 7.6 mm, the widest that still lets the ball pass between nails on the lane pitch.
- **Look:** nails are drawn as turned brass or nickel-silver heads. Each has a dark rim, a domed gradient, a turned ring, a specular dot and a soft cast shadow. Brass marks the rim and wall nails; silver marks the field and guard nails.
- **Sound:** brass nails ring slightly lower than silver ones.
- **Density:** there are 113 nails (v2 had 87 pins). Spacing is set to just over a ball width wherever balls are meant to pass. Measured nail hits per launch went from 27.3 to 36.5.

### Smaller changes
- **Hit flashes:** they scale with each nail's size.
- **Rules screen:** the text now describes the new board. The strength tip has been rewritten from the new measurements: a very light pull mostly lands right, a slightly harder one mostly left, and a strong pull spreads wider with a slight lean to the left.
- **Test suite:** it records lane crossings for each launch (new `lane_crossings` column in `launches.csv`). It also separates the deliberate 5 mm-or-less nail chains from other narrow gaps in the geometry audit.

## How the layout was checked
Two nails at similar height that are 5-22 mm apart form a cradle that can hold the ball forever. Every zone was therefore placed so that each gap is either 22.5 mm or more (the ball passes) or 5 mm or less (the ball cannot enter). The narrow 5-22 mm gaps that remain are the back nails of a chain and the guard nails straight above the dividers. The ball cannot reach those pockets from above.

During tuning, two early versions did trap balls: a ramp nail next to a V cluster, and a rim bump next to an inner rim nail. Both were found by the stuck-ball count and moved. The final layout had no stuck balls in about 30,000 tuning launches and none in the 12,000-launch suite.

## Measured results: v2 vs v3 (12,000 launches each, same test suite)

| Measure | v2 | v3 |
|---|---|---|
| Stuck balls (never settled) | 0 | 0 |
| Escaped the board | 0 | 0 |
| Shaker nudges needed | 0 | 0 |
| Speed-cap hits | 0 | 0 |
| Rolled back down the lane | 584 (4.9%) | 584 (4.9%) |
| Lowest pull that leaves the lane | 4.8% | 4.8% |
| Channel share, lowest to highest | 5.82% to 12.27% | 5.96% to 10.73% |
| Chi-square vs perfectly even | 628 | 279.5 (more even) |
| Balls crossing lane columns 2+ times near the bottom* | 32.8% | 84.3% (83.6% in the full run) |
| Mean lane crossings near the bottom* | 1.22 | 2.66 |
| Nail hits per launch | 27.3 | 36.5 |
| Windmill touched | 75.8% | 64.8% |
| Flight time, mean / p95 / max | 3.45 / 4.22 / 5.12 s | 3.42 / 4.13 / 5.07 s |
| Deepest contact overlap | 1.76 mm | 2.05 mm |
| Identical replays | 200/200 | 200/200 |
| Pull vs launch speed correlation | 0.952 | 0.952 |
| Pull vs channel correlation | 0.353 | -0.207 |
| Random-aim return per marble bet (theory 0.940) | 0.920 | 0.960 |
| Hit rate, random aim | 27.0% | 27.4% |
| Perfect-aim return (40-band table learned from 6,000 launches) | 1.285 | 1.256 |
| Session at bet 5, median launches | 632 | 636 |
| Session at bet 25, median launches / share ever above 600 | 56 / 38% | 60 / 39.5% |
| Browser check (4 screen sizes) | no errors, 60.8-61 FPS | no errors, 60.7-61 FPS |

*Lane crossings count how often the ball moves from one lane column to the next below the top guard row (y > 553 mm). The full v2 suite did not record this, so both versions were run through the same separate 4,000-launch test (`test/rattle-compare.js`: the same random pulls, seeds and windmill phases).

## Balance
The multiplier weights are unchanged (2x 46, 4x 9, 6x 4, 8x 7, 10x 34). With random aim the return depends only on the weights and lit counts, not the board: it stays 0.940 in theory, and the measured 0.960 is within sampling noise. The skill that matters is how well a player can aim, and v3 is slightly less aimable (1.256 vs 1.285), so no change was needed. Under the 5/4/3/2/1 lit table, random aim still cannot go below 0.833.

## Files
- `dist/marble-rush-v3.html`: the game, one offline file
- `src/`: source; `build.js`: builds the HTML
- `test/simulate.js`, `test/results/summary.json`, `test/results/launches.csv`: the 12,000-launch suite and its raw results
- `test/browser-check.js`, `test/results/browser-check.json`: headless browser run
- `docs/screenshots/`: the new board on phone, tablet and desktop
