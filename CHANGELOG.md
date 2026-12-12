# 弹珠狂潮 v4 changelog: windmills removed

Built on v3. v1, v2 and v3 are left untouched in their own folders. As you asked, the only change is removing the windmills. The UI, purple theme, LED displays, 2x-10x multiplier arc, marble trough, every other nail zone and the reward table (2x 5 lit, 4x 4, 6x 3, 8x 2, 10x 1; weights 46/9/4/7/34) are exactly as in v3.

## What changed
- **Windmills gone everywhere:** the three rotating windmills are removed from the physics (no more moving arms or hub, no spin phase drawn per launch), the drawing, the hit sound, the rules text and the test suite. Nothing in the code refers to them any more.
- **Nail rosettes in their place:** each former windmill spot now holds a 7-nail rosette, the same 9 mm silver nails as the rest of the board. It is a hub nail inside a hexagon of six, 32 mm across from the hub. A faint inlaid ring marks each rosette, so the spot doesn't read as empty.
- **Guide nails:** v3 had 4 guide nails over each windmill. The two shoulder nails stay (now brass) and steer balls onto the rosette. The two inner ones were removed because they would have sat too close to the hexagon and could trap a ball.
- **One small shift:** the right rosette sits 1 mm right of the old windmill centre, so its gap to the centre diamond is 23.3 mm, the same as on the left.
- **Rules screen:** the text now mentions "三组梅花钉" (three nail rosettes) instead of windmills. The strength tip is unchanged because the new measurements show the same pattern: a very light pull mostly lands right, a slightly harder one left, and a strong pull spreads out with a slight lean to the left.
- **Nail count:** 128 (v3 had 113).

Every gap in the new rosettes is either 22.5 mm or more (the ball passes) or the ball cannot get in, the same rule as v3. There were no stuck balls in 6,000 tuning launches or in the 12,000-launch suite.

## Measured results: v3 vs v4 (12,000 launches each, same test suite)

| Measure | v3 | v4 |
|---|---|---|
| Stuck balls (never settled) | 0 | 0 |
| Escaped the board | 0 | 0 |
| Shaker nudges needed | 0 | 0 |
| Speed-cap hits | 0 | 0 |
| Rolled back down the lane | 584 (4.9%) | 583 (4.9%) |
| Channel share, lowest to highest | 5.96% to 10.73% | 4.61% to 10.90% |
| Chi-square vs perfectly even | 279.5 | 561.5 (less even) |
| Balls crossing lane columns 2+ times near the bottom | 83.6% | 85.6% |
| Same, 4,000-launch comparison test (`test/rattle-compare.js`) | 84.3% | 84.5% |
| Mean lane crossings near the bottom | 2.66 | 2.69 |
| Nail hits per launch | 36.5 | 46.3 |
| Flight time, mean / p95 / max | 3.42 / 4.13 / 5.07 s | 3.65 / 4.55 / 5.64 s |
| Deepest contact overlap | 2.05 mm | 2.05 mm |
| Identical replays | 200/200 | 200/200 |
| Same pull repeated 400 times: slots reached / top slot share (pull 0.55) | 12 / 12.5% | 12 / 12.5% |
| Pull vs channel correlation | -0.207 | -0.209 |
| Random-aim return per marble bet (theory 0.940) | 0.960 | 0.976 |
| Hit rate, random aim | 27.4% | 27.9% |
| Perfect-aim return (40-band table learned from 6,000 launches) | 1.256 | 1.271 |
| Session at bet 5, median launches | 636 | 634 |
| Session at bet 25, median launches / share ever above 600 | 60 / 39.5% | 54 / 37.1% |
| Browser check (4 screen sizes) | no errors, 60.7-61 FPS | no errors, 60.6-60.9 FPS |

Notes:
- Without the windmills, a repeated identical pull still reaches all 12 slots. The ±0.6% spring tolerance and the dense nails are enough to scatter it.
- The slot spread is wider than v3's. Slot 11 gets 4.6% and slots 9-12 together get 24.5%, because the right side of the board now has fewer moving parts pushing balls across. Every slot is still reached at every pull strength above the lane's 5% slack.
- Random-aim return depends only on the multiplier weights and lit counts, not the board. The measured 0.976 is within sampling noise of the 0.940 theory. Perfect aim rose slightly, from 1.256 to 1.271, still below v2's 1.285. The weights were therefore left unchanged.

## Files
- `dist/marble-rush-v4.html`: the game, one offline file
- `src/`: source; `build.js`: builds the HTML
- `test/simulate.js`, `test/results/summary.json`, `test/results/launches.csv`: the 12,000-launch suite and its raw results
- `test/rattle-compare.js`: the 4,000-launch lane-crossing comparison (run it with any version's `src/physics.js`)
- `test/browser-check.js`, `test/results/browser-check.json`: headless browser run
- `docs/screenshots/`: the board on phone, tablet and desktop
