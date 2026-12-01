# 2f bodies, thirteenth GPU check (main @ c91195d; live page deployed from c91195d)

RTX 5070, ANGLE D3D11, Chromium headless on the real GPU, 1600x900, scale 1, seed `adventron`. `npm run packs`: "forge clips: forge hammer in (2.0 s), forge hammer (30.7 s, 25 blows), forge hammer out (2.0 s), forge heat (36.0 s, 0 blows)". `public/packs` not committed.

**Repo checks:** `check:steps`: "0.6 m up or down at most 0.72 m/s (brannoc at 17:53: 0.62 m in 0.85 s; aim 0.8 at most); a foot down slid along the floor at most 0.00 m/s (brannoc at 17:49); into a house other than through its door: never; short of where the day has them standing at most 1 s (brannoc at 17:54, 1.6 m short); 85562 frames, 1885 s of the game; ok". `check:bodies`: ok (smith: feet held 0.0 cm; going into or out of an activity slid at most 1.29 m/s at tend/enter repair (kneeling), 18 frames over 0.15; at the forge tongs in hand 100 %, shoulders 30 deg from the hearth; tools taken up or laid down 6 times, a hand 0.2 cm from them at most).

| # | Point | Result |
|---|---|---|
| 1 | Wenna at 9:00 from the garden (hero standing at the smithy door, 53.3, 8405.6) | **Pass.** She kneels in the garden until 37 s, walks round the front of the smithy to the door steps (52.3, 8405.5 at 55 s), passes the hero on the steps, goes up (0.75 m from 56.1 to 58.5 s, about 0.3 m/s; largest frame step 4.9 cm), walks to the table, stands at it about 10 s, then sits (pelvis 0.67 -> 0.39 m at 75 s) and mends till the end (HUD "chores · mend"). No wall crossed. (wenna-9am/, sheets/sheet-f14-wenna.png) |
| 2 | Foot slide at the yard anvil 17:48 and the walk home 22:24 | **Pass.** 17:48: max planted slide 0.30 m/s in a single frame (foot_l, 6.6 s into the window, foot 13.7 cm up, root 0.09 m/s), 1 frame over 0.15 m/s (was 1.25 m/s). 22:24: 0.00 m/s (was 1.04). Elsewhere: 6:12 0.35 m/s (4 frames, stepping up to the forge); 21:24 0.66 m/s in one frame (root 0.29 m/s, slowing to sit at the inn). |
| 3 | Day pass, 13 moments 4:30-22:24, 20 s each | **Natural.** Asleep in bed; mending then breakfast; stoking with tongs and glowing iron; hammering with both tools (7:12, 15:00); noon meal; at 17:48 he walks out of the smithy door and down the steps with the tools, to the yard anvil; supper seated with Wenna; the walk to the harbour inn, sitting on its bench outside, and back. Largest root move in a frame 6.5 cm (walking), largest vertical step 4.9 cm (stairs). No console errors in any page. |
| 4 | Live page after the c91195d deploy (v0.041) | **Pass.** `packs/forge/index.json` lists forge hammer in, forge hammer, forge hammer out, forge heat. The game is ready in about 28 s, no console errors; one 503 for a pack file (`packs/human/targets/expression_african_nose-right-dilatation.bin`) that the loader retried ("try 2 of 6"), a GitHub Pages hiccup. At hour 9 Brannoc works the yard anvil with the captured blows (live/). |

## How `maxPlantedSlide` is computed (scripts/day.mjs)

Per animation frame (requestAnimationFrame) in the page, for the body group named `brannoc`: the group's world position (root: x, y, z) and the world positions of the bones `foot_l` and `foot_r` (`Bone.getWorldPosition`). Over each pair of consecutive frames a, b with dt = (b.t - a.t) / 1000 s, only where 0 < dt <= 0.05 s:

- root speed rs = hypot(b.x - a.x, b.z - a.z) / dt
- for each foot f: height h = b.f.y - b.root.y (foot bone over the root, i.e. over the floor the body stands on); vertical speed vs = |b.f.y - a.f.y| / dt
- the foot counts as **planted** when h <= 0.14 m and vs <= 0.1 m/s and rs <= 0.3 m/s (a foot that is down while the body is not walking)
- its slide v = hypot(b.f.x - a.f.x, b.f.z - a.f.z) / dt (horizontal speed of the foot bone)
- `maxPlantedSlide` = max v over all planted foot-frames in the 20 s window; `plantedFramesOver015` = how many planted foot-frames have v > 0.15 m/s; `slideAt` = time in the window, foot, h, root speed and dt of the maximum.

Frames are uncapped (`--disable-gpu-vsync --disable-frame-rate-limit`, about 11 ms median), so one frame is 5-30 ms. The foot bone (ankle) of these characters stands about 0.10-0.14 m over the floor when the foot is flat, so the 0.14 m threshold admits flat feet and a little heel lift; 0.13-0.137 m readings are at its edge.

## Scripts (scripts/)

`day.mjs` (the day pass and maxPlantedSlide), `follow.mjs` (follow one resident in the plain game, bone log and shots), `bodies.mjs` and `close.mjs` (`?bodies` scene: bone log, fixed/following cameras), `live.mjs` (the live page), `steps.mjs` (house steps), `trace.mjs` / `trace-an.mjs` (Chrome trace and its long tasks), `analyze.cjs`, `analyze2.cjs`, `strike.cjs`, `doors.cjs`, `sitwin.cjs`, `follow-an.cjs` (readers of the bone logs), `sheet.py` (contact sheets). They import `tools/shot/launch.mjs` by an absolute path on this PC (`file:///C:/Projekte/Adventron/...`); change that path to run them elsewhere. Run with `SHOT_GPU=1` (and `HEADLESS=1`) after `npm run packs` and `npm run build`; e.g. `SECS=20 node scripts/day.mjs out 4.5 5.6 6.2 7.2 9 12 13.2 15 17.8 18.6 20 21.4 22.4`.
