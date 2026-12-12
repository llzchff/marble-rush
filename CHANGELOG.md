# Marble Rush v2 — review findings and changelog

Version 1 is unchanged (`../dist/marble-rush.html`, `../marble-rush.zip` and its published page). This folder is a separate build: `dist/marble-rush-v2.html`.

All test numbers come from running `test/simulate.js` (12,000 launches) on each version's own physics and rules. Raw v2 data is in `test/results/`. v1 data is in `../test/results/`.

## The 20 biggest weaknesses found in v1

| # | Area | Weakness in v1 | v2 |
|---|---|---|---|
| 1 | Game feel / physics | The bottom 25% of the plunger stroke did nothing: every pull under about 25% rolled back. A quarter of the control was dead, and 25% of random pulls were wasted. | **Fixed.** The first 5% of the stroke now takes up the spring's slack, and the rest maps to 26–100% compression. Fall-backs dropped from 2,981 to 584 per 12,000 random pulls, and the whole gauge is usable. |
| 2 | Skill / UI | There was no memory of the last pull, so a good shot couldn't be repeated deliberately. | **Fixed.** A white marker on the power gauge shows the last pull, with "上次 xx%" while you aim. It's remembered between visits. |
| 3 | Rules | The lit-channel counts didn't follow the classic machine (v1 used 5/2/2/1/1). | **Changed to your mapping:** 2× lights 5, 4× lights 4, 6× lights 3, 8× lights 2, 10× lights 1. Balanced through the multiplier weights only (see the balance section). |
| 4 | Tempo | Each round spent about 2.7 s on the multiplier wheel plus 0.75 s on the light chase. | **Fixed.** The wheel is about 40% faster (about 1.6 s), the chase is 0.6 s, and tapping the board skips straight to aiming. |
| 5 | Tempo | After every landing, the player waited 1.7 s with no way to continue. | **Fixed.** Tap to continue after 0.35 s. A small "点按继续" line appears. |
| 6 | Physics / visuals | Left versus right was too predictable from pull strength, and the field had large empty areas in the upper middle. | **Improved.** Added a third windmill in the centre (x 186, y 352). 76% of balls now touch a windmill (v1 69%). Busiest channel at 80% pull fell from 17.5% to 13.8%. |
| 7 | Physics | Channel spread was uneven (5.5%–12.7%). | **Slightly improved:** 5.8%–12.3%, chi-square 628 (v1 569, but v2 has 2,400 more landings, so the shares are the fairer comparison). Still not even, so this stays on the list for later. |
| 8 | Visuals | A fast ball was hard to follow on small screens. | **Fixed.** Speed-scaled motion trail, drawn only above 900 mm/s. |
| 9 | Drama | Nothing happened as the ball dropped towards a lit channel. | **Fixed.** That channel strobes brighter and a rising tick sound plays while the ball is low over it. This is presentation only and never touches the physics. |
| 10 | Feedback | A miss next to a lit channel felt the same as a far miss. | **Fixed.** "差一点！" floater, its own two-note sound and a double vibration pulse. |
| 11 | Celebration | 8× and 10× wins looked almost the same as a 2× win. | **Fixed.** Large "大奖！" / "超级大奖！" banner with the amount, plus a screen shake. |
| 12 | Sound | There was no sound of the ball rolling, only impacts. | **Fixed.** A continuous rolling whirr whose loudness and pitch follow the ball's speed. |
| 13 | Sharing | The "保存图片" button did nothing inside the Claude page viewer, which blocks plain downloads. | **Fixed for the published page.** Uses the viewer's download capability when it's there, and keeps the normal link in the offline file. Long-press saving still works. |
| 14 | Performance | Fixed canvas density of up to 2.5× on every phone, with no fallback for slow devices. | **Fixed.** Adaptive resolution: if more than a third of frames run slower than about 38 FPS, the canvas density steps down in 0.5 steps (to 1.25 at least). |
| 15 | Accessibility | Screen shake and flashes ignored the system "reduce motion" setting. | **Fixed.** With reduce motion on, there's no shake and flashes are dimmer. |
| 16 | Stats | The results screen didn't show how each multiplier went. | **Fixed.** Results list hits per multiplier (for example "6× 命中 2 / 5"). |
| 17 | Rules screen | The rules didn't say how many channels light up for each multiplier. | **Fixed.** Listed in the rules, together with the skip and last-pull tips. |
| 18 | Physics realism | Windmills are motor-driven at constant speed instead of spinning freely from hits. | Not changed: a free-spinning version changes the whole balance and needs its own tuning round. |
| 19 | Desktop layout | In landscape on desktop the machine is drawn fairly small (portrait-first layout). | Not changed: needs a separate landscape layout with side panels. |
| 20 | Balance | A player who aims perfectly makes marbles over time (v1 measured 1.21 per marble bet). | Measured again under your mapping: 1.28. See the balance section. This can't be brought down with weights alone. |

## Measured comparison (12,000 launches each, pull drawn uniformly 0–100%)

| Measure | v1 | v2 |
|---|---|---|
| Balls stuck forever | 0 | 0 |
| Balls escaping the cabinet | 0 | 0 |
| Shaker nudges needed | 0 | 0 |
| Speed-cap hits | 0 | 0 |
| Launches that gained energy | 0 | 0 |
| Deepest overlap with an obstacle | 1.79 mm | 1.76 mm |
| Identical replays (same seed and pull) | 200 / 200 | 200 / 200 |
| Smallest gap between obstacles | 22.0 mm (= ball) | 22.0 mm (= ball) |
| Pulls that rolled back down the lane | 2,981 (24.8%) | **584 (4.9%)** |
| Smallest pull that reached the field | 24.8% | **4.8%** |
| Balls landed | 9,019 | 11,416 |
| Channel share, lowest to highest | 5.5% – 12.7% | 5.8% – 12.3% |
| Balls touching a windmill | 68.7% | 75.8% |
| Pins struck per launch | 29.2 | 27.3 |
| Flight time, mean / 95th pct / longest | 3.50 / 4.27 / 5.26 s | 3.45 / 4.22 / 5.12 s |
| Pull vs launch speed correlation | 0.967 | 0.952 |
| Same pull ×400 at 80%: busiest channel | 17.5% | 13.8% |
| Multiplier weights 2×/4×/6×/8×/10× | 30/30/20/12/8 | 46/9/4/7/34 |
| Lit channels 2×/4×/6×/8×/10× | 5/2/2/1/1 | 5/4/3/2/1 |
| **Return per marble bet, random aim (theory)** | 0.797 | 0.940 |
| **Return per marble bet, random aim (measured)** | 0.788 | 0.920 |
| Hit rate, random aim | 22.7% | 27.0% |
| **Return per marble bet, ideal aim (measured)** | 1.209 | 1.285 |
| Bet 5: mean / median launches per session | 295 / 256 | 842 / 632 (12% reach the 2,000 cap) |
| Bet 25: mean / median launches per session | 58 / 36 | 180 / 56 |
| Bet 25: sessions peaking at 600+ | 17.7% | 38.0% |

## Balance under your lit-channel mapping

With lit counts 5/4/3/2/1 on 12 channels, a random shot pays back exactly multiplier × lit ÷ 12 for each multiplier:

| Multiplier | Lit | Random-aim return for that multiplier |
|---|---|---|
| 2× | 5 | 0.83 |
| 4× | 4 | 1.33 |
| 6× | 3 | 1.50 |
| 8× | 2 | 1.33 |
| 10× | 1 | 0.83 |

So the overall random-aim return can never go below 0.83, even if only 2× and 10× ever came up. I kept your mapping and set the weights to 46/9/4/7/34. That keeps 4×, 6× and 8× rare and gives a random-aim return of 0.92 (theory 0.94). The more often 4×, 6× and 8× appear, the higher it goes: equal weights would give 1.17.

An ideal aimer reaches about 1.28, because lit channels on one side can be targeted with medium or strong pulls. The extra centre windmill reduced how predictable each pull is, but not enough to bring this under 1.0. Lowering it further would need either fewer lit channels per multiplier or much more random physics. I didn't change your mapping. Real people can't aim as precisely as the model, so 1.28 is an upper bound.

## Other changes

- The rules screen states the lit counts and the new tips.
- Page title "弹珠狂潮 v2". Saved data keeps v1's keys, so history carries over when both run in the same browser.
- New CFG keys in `src/physics.js`: `pullKnee` (0.05) and `pullFloor` (0.26). Set both to 0 to get v1's pull response back.

## Checks

Headless Chromium, `test/browser-check.js`, three rounds each: iPhone 390×664 @3×, Android 412×780 @2.6×, iPad 820×1080 @2×, desktop 1366×768. No console errors, 60.8–61.0 FPS. Real iOS and Android devices, vibration and sound still couldn't be checked by hand.
