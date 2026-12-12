# 第三阶段测试结果（实测，2026-12-12）

环境：云端 Linux，无头 Chromium + SwiftShader 软件 WebGL，手机尺寸 390×844。不是手机，也不是显卡。
游戏时间用游戏自己的 update() 每秒 60 步推进。原始数据：`test/results/stage3-check.json`、`perf-10000.json`、`summary.json`、`bank-check.json`、`stage2-check.json`。

## 第 11 节流程（test/stage3-check.js）
| 测试 | 结果 |
|---|---|
| 连续 100 局（拉杆力度随机） | 100 局全部完成，0 局卡住；中奖 26 局；300 → 260 颗；758 秒游戏时间；记账错误 0 次 |
| 付款中跳过（派 400 颗，1 秒后跳过，40 倍速） | 跳过时还欠 384 颗，3 秒游戏时间出完；260 → 660 = 260 + 400，错误 0 |
| 付款中按开始下一局 | 直接开始（不必等），付款和下注都正确，660 → 855 颗，记账一致 |
| 换篮途中重新载入 | 换篮中余额 1,555；重新载入后 1,555，记账一致 |
| 0 个页面错误 | 0 |

## 各状态帧率（软件绘图，只能互相比较）
| 状态 | FPS |
|---|---|
| 待机 | 1.16 |
| 出珠中 | 1.16 |
| 珠篮视图 | 0.98 |
| 钢珠飞行中 | 0.66 |
| 慢动作重播 | 0.76 |
| 关机 | 1.19 |

## 10,000 颗（test/perf-10000.js）
跳过速度派出 10,000 颗：75.5 秒游戏时间（16 倍速时 98.5 秒），0 次错误，最后 10,300 颗 = 33 个满篮 + 1 个未满 + 托盘 110。游戏逻辑每秒游戏时间用 2.5 ms CPU。
优化历程：绘制的弹珠 6,076 → 1,948，三角形 1,140 万 → 300 万；珠篮视图绘制调用 1,170 → 702。软件绘图 FPS：机台 1.19，珠篮视图 0.71（优化前 0.91 / 0.33）。

## 12,000 次发射（test/simulate.js，Node 跑同一套物理）
调整扇形钉后：12,000 次中 11,411 次落入通道，589 次力道太小退回；0 次永久卡住，0 次穿出边界；最大穿透 1.94 mm；200/200 次重放结果完全相同。
12 个槽的占比：调整前 4.22%–13.50%（卡方 1,446），调整后 5.68%–12.73%（卡方 499）。

## 第二阶段已测（未改动的部分）
299+1、300+1、295+150、599+1000、600 下注 100、剩 5 颗、全部投入、重新载入：见 `bank-check.json`（全部通过，随机 20,000 次操作 0 错误）和 `stage2-check.json`。

## 手动投珠（test/manual-insert-check.js → results/manual-insert.json）
没投珠时按开始：不开局，提示先投珠。点按 7 次：余额 300 → 293，投入中 7，记账一致；按开始后本局下注 = 7。
投入 3 颗后重新载入：3 颗退回（290 + 3 = 293），记账一致。0 个页面错误。

## 经典与写实画面（test/look-check.js → results/look-check.json）
强制一次 10 倍中奖：经典模式叠加层画出 9,551 个像素并显示大奖横幅；写实模式叠加层 0 个像素、没有横幅。两种模式记账都正确，0 个页面错误。

## 简/繁即时更新（test/trad-retext-check.js）
点「繁体」后立刻重画：跑马灯「彈珠狂潮」、显示屏标签「彈珠」、按钮「開始」。0 个页面错误。

## Round 2 after Stage 3 (13:50–14:00 UTC, all headless Chromium + SwiftShader unless noted)
- Instant skip (`test/skip-quality-check.js`): skipped wins of 400 / 1,000 / 2,500 → 0 owed right away; 6 / 9 / 9 marbles already in the chute land within 1.2 s; totals 700 / 1,700 / 4,200 exact; 1 / 4 / 12 full baskets; no basket over 300; 0 violations.
- Quality: low 1.64 M triangles, no reflection cube; medium 2.35 M, cube 64; high 3.04 M, cube 128; auto picked medium on this 4-core VM. 0 errors.
- Live landing in the basket (`test/settle-check.js`): 440 landed, 440 asleep, 0 awake at the end, 0.68 s average to sleep, max 17 live at once, worst distance from pile spot at sleep 0.39 mm, 31 jams (7%) finished without contact, total exact, 0 errors.
- Retest `test/stage3-check.js`: 100 rounds 300 → 250, 35 wins, 0 stuck, 0 forced; skip 384 owed → 0 game seconds, 650 exact; next round during payout ok; reload during swap 1,555 = 1,555; headless FPS idle 1.18, payout 1.20, basket view 0.81, ball in flight 0.84, replay 0.99, power off 1.23; 0 errors.
- Retest `test/simulate.js` (Node, same engine): 12,000 launches, 0 stuck, 0 escaped, 589 too weak, 200/200 identical replays, random-aim return 0.933 per marble bet (theory 0.940).

## Round 3 after Stage 3 (free pile, instanced baskets)
- `test/settle-check.js`: 440 live landings, all at rest, 0.38 s average, max 12 live, resting overlap ≤ 0.26 mm, full heap top 52 mm; skipped 1,000 on top: 138 instant drops + 855 offline spots, first frame 16.5 ms, overlap ≤ 0.5 mm; totals exact; 0 errors.
- `test/perf-10000.js` (QUALITY=high): basket view 474 draw calls (was 702), 3.14 M triangles, headless FPS 0.70; payout of 10,000 in 75.5 game s, 2.9 ms logic per game second, total 10,300 exact, 0 errors. Results: test/results/perf-10000.json, perf-10000-before-instancing.json.
- `test/stage3-check.js`: 100 rounds 300 → 330, 24 wins, 0 stuck, 1 marble pushed into the slot after a tray timeout (count still right; known issue 7); skip, next round during payout and reload during swap all ok; headless FPS idle 1.23, payout 1.15, basket view 1.02, ball in flight 0.87, replay 0.95, power off 1.20; 0 errors.
- `test/skip-quality-check.js`: skips of 400 / 1,000 / 2,500 exact, 0 owed right after, 0 baskets over 300; low / medium / high 1.73 M / 2.50 M / 3.20 M triangles; 0 errors.
