# 2f bodies, eighth GPU check (main @ e1f4e99, AssetGenerator d69373d)

RTX 5070, ANGLE D3D11, Chromium headless on the real GPU, 1600x900, scale 1, seed `adventron`. Per-frame bone log; plain-game frames are uncapped (about 11 ms median, up to 28 ms).

| # | Point | Result |
|---|---|---|
| 1 | House steps | **Pass at the smithy, small finds elsewhere.** Smithy (building 47): 6 risers of 0.156 m from the door ground 12.96 to the floor 13.90, flight 1.5 m; they start on the ground, none buried, no gaps (steps/ ...-47-front, -side, -low). Five nearest houses: 49 (5 x 0.146 m), 50 (4 x 0.142 m), 51 (2 x 0.162 m), 45 (4 x 0.173 m) look right. Finds: at cottage 49 a bench stands right against the side of the flight (steps/steps-01-cottage-49-front.png); cottage 52's door is 0.21 m above the ground with no step at all (under the 0.3 m threshold), a step up of a fifth of a metre. No flight runs into a lane, a wall or another building in these six. Rise per house is in steps/steps.json. |
| 2 | Climbing in at the doors | **Fail on speed, pass on jumps.** Largest frame step 4.0 cm (Wenna) and 4.4 cm (Brannoc), each in a 27-28 ms frame. Timed from the foot of the steps (y 12.96) to the floor (13.89): Wenna 0.93 m in 0.49 s = **1.9 m/s up** (1.8 m/s forward); Brannoc 0.93 m in 0.50 s = **1.85 m/s up** (1.5 m/s forward). Target about 0.5 m/s; the whole approach averages 0.5 m/s only because of the slow slope before the steps. Going out down the steps: 1.56 m over 5.9 s (0.26 m/s), peak 1.7 m/s. |
| 3 | Tongs laid down (16.8-17.2 s) | **Pass.** At 17.0 s the tongs lie flat on the face beside the hammer; no handles through the anvil's side (tools-laydown/ 17.0 s, tools-laydown-side/). |
| 4a | Blow | **Pass.** 33 blows, 0.97 s each, elbow 34 deg at impact, hammer at least 22 cm from the head bone. |
| 4b | Turns | **Pass.** 0.00-0.5 m/s in at most 4 frames of about 1,000 per stop. |
| 4c | Sitting down / meals | **Mixed.** While the hips go down, both feet still stand (pass). But just after Brannoc is seated on the stool (`?bodies` 38.0-38.3 s) his left foot slides 1.5 m/s for 0.27 s on the floor (about 25 cm; last check 0.35 m/s). Seated meal at noon: pass. |
| 4d | Rain under the roof | **Pass.** Rain only outside while Wenna mends. |
| 4e | Tools on the anvil | **Pass.** |
| 4f | Getting out of bed | **Pass, same one-frame blip** (3.0 m/s, 5 cm, at the first step, 69.9 s). |
| 4g | Mending | **Pass.** Wenna mends seated in rain for 100 s, no slide (3 of 13,920 frames over 0.15 m/s). |
| 4h | Frame time | Plain game, uncapped: median 10.5-10.8 ms, 95th percentile 27-28 ms, worst 54-69 ms. No console errors. |
