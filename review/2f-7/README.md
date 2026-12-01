# 2f bodies, seventh GPU check (main @ 11b24e7)

RTX 5070, ANGLE D3D11, Chromium headless on the real GPU, 1600x900, scale 1, seed `adventron`. Per-frame bone log; plain game frames are uncapped (about 10 ms median, up to 27 ms), so "per frame" values below are per such frame.

| # | Point | Result |
|---|---|---|
| 1 | Jumps at house doors | **Pass (no jump), but the climb is fast.** Wenna from the garden into the house (fair, hour 9): largest root rise in one frame 4.0 cm (pelvis 5.4 cm, a 27 ms frame); she climbs 1.55 m (12.28 to 13.83) over about 1.1 s, most of it (1.2 m) in the last 0.5 s. Brannoc in to the noon meal: largest step 4.1 cm (pelvis 5.3 cm, 27 ms frame); 0.92 m (12.82 to 13.74) in about 0.6 s. Last check: 1.49 m in one frame. That is about 1.5-2.4 m/s upward, several times a person's pace on stairs. |
| 2 | Sitting down | **Pass: no slide while sitting.** In every sit-down both feet are still (0.00 m/s) while the hips go down: Brannoc onto the stool (`?bodies` 36.8-37.3 s), Brannoc at noon (31.5-32.0 s), Wenna to mend (57.2-57.9 s). The foot movements around it are lifted steps: Brannoc on the stool 1.2-1.3 m/s with the foot 5-8 cm up; at noon 2-3 m/s steps 10-19 cm up (one swing peaks at 8.6 m/s); Wenna 1-4.5 m/s steps 6-7 cm up. Small planted creeps after sitting: Brannoc 0.35 m/s for 0.25 s (stool), 0.58 m/s for 0.2 s (noon). |
| 3 | Tongs while laying the tools down | **Fail (brief).** At about 16.8-17.0 s the tongs' handles still hang down through the side of the anvil (tools-laydown/ 17.0 s); from 17.2 s they lie flat on the face (tools-laydown-side/ 17.8 s). |
| 4a | Blow | **Pass.** 31 blows, 1.0 s each, elbow 36 deg at impact, hammer at least 22 cm from the head bone. |
| 4b | Turns | **Pass.** Forge 0.00 m/s; anvil 0.40 m/s in 4 of 942 frames; later 0.42 m/s in 3 of 1,021. |
| 4c | Meals | **Pass.** Brannoc and Wenna eat seated at the table at noon (game-brannoc-noon/). |
| 4d | Rain under the roof | **Pass.** Rain only outside the windows while Wenna mends (game-wenna-mend-rain/). |
| 4e | Tools on the anvil | **Pass.** They lie on the anvil before the first blow and are taken up by hand (tools-pickup/). |
| 4f | Getting out of bed | **Pass, same one-frame blip** (3.0 m/s, 5 cm, at the first step, 69.9 s). |
| 4g | Mending | **Pass.** Wenna mends seated at the table in rain for the whole 100 s; in fair weather after kneeling in the garden. |
| 4h | Frame time | Plain game, uncapped: median 9.8-10.1 ms, 95th percentile 27-27.5 ms, worst 44-47 ms. No console errors. |
