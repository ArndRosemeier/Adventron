# Checks: tests and duplication

## Test time limits

Tests are only useful if people run them all the time, so they must stay fast.

| Limit | Value | How it is kept |
|---|---|---|
| One test | **5 s** | `--test-timeout=5000` in `npm test` (and `testTimeout: 5000` once there is a Vitest config). A test that needs more is split, given a smaller fixture, or moved to a slow check. |
| The whole of `npm test` | **70 s** | CI fails past 70 s and warns past 55 s (raised from 60 s by Arnd, 2026-11-01: main ran at the edge, and about 0.4 s of each file is process start-up) (`tools/guards/budget.mjs`). Keep `npm test` free of browsers, network and big worlds. |
| A slow check (browser, screenshots, shader check, long simulation) | **5 min** each | Own script, never inside `npm test`. Run on demand and after changes to what it covers. |

The slow checks today: `npm run shot -- "?gl&hud" shots/x.png` (a headless screenshot of the built game in SwiftShader, with its HUD and shader report) and the other `npm run shot:*` scripts (spells, rest, fall, hits, auras, climb, origin, fly, stone: the portal stone marks home, opens a portal and the hero walks through; too slow for SwiftShader, run it with SHOT_GPU=1; rainRoof: in a storm no rain falls inside the open smithy, GPU too; held: someone walked through every act that holds a thing, photographed with it in hand from the front and the holding side, GPU too; `node tools/shot/well.mjs`: the market's well at three hours of the day from behind the hero and from above, GPU too; `node tools/shot/hands.mjs`: someone's hands up close, empty and then with a mug, from the front, side and back, GPU too; `node tools/shot/night.mjs`: the inn's taproom facing its door at 21:00 and 14:00 for each `NIGHT_SHELTER` (`?shelter=` off or the night sky's share seen from a lamplit room), the market at 3 a.m. in rain, and the noon market's crowd with its frame times and how many are drawn whole and as figures, GPU too; `npm run shot:crowd`: the noon market from the well, from 70 m and from 160 m, and the full taproom: frame times, how many are drawn whole (by Actors' detail level) and as Actors crowd figures, and fails when walking bodies past 15 m hold their pose over frames (a stutter) in more than 5 % of frames, GPU too; `npm run shot:firstlook`: a new game as a player starts it, the peoples card turned to `PEOPLE` (default dwarves) and pressed; fails unless the hero is born to that people; prints the page's held frames and long tasks while loading and the light (exposure, sun, sky fill, weather) with a picture every 2 s for the first 40 s in the world, GPU too; `npm run shot:freeze`: takes the free camera while playing, flies off from the smithy and closes the map, failing on a frozen view or any page or three error, GPU too; FREEZE_TRACE=1 names every object a render bundle still draws that something freed). Phase 1 adds the land's own checks: every direction ends at a barrier (test/basin.test.ts), the same seed gives the same land in a worker (`npm run check:land`), and `npm run check:units` warms every material kind on WebGL 2 in headless Chromium and fails when a fragment shader reads more than 16 textures (CI runs it after the build). Phase 2 adds `npm run check:bodies` (after `npm run packs`): the people's motion database built from the real clips and a smith, his daughter and a short one taken through a day at a smithy, printing how far planted feet slid, how far feet seen on the ground skated (turning on the spot apart), heels through the floor, how near the raised hammer came to the head, and the fastest joint turn against the motion capture's own (tools/bodies/day.ts, about two minutes). `npm run check:steps` (after `npm run packs` too) runs the town's people as the game does, its day at the sky's rate with uneven frames, each handed to a real body on the town's floors and steps, in three watches (from the street before the smithy; meeting the daughter at the end of her walk in, greeted so that the walk is cut short; and the game loaded at each of the day review's thirteen hours, beside the smith, in the game's own weather), and fails when a body climbs or drops a metre faster than 0.6 m/s (a stair's pace is about 0.5), a foot down slides along the floor (over 0.3 m/s), a body walks into a house other than through its door, or a body stays stuck more than 1.5 m short of where the day has it standing for over 15 s (tools/bodies/steps.ts, about 35 s). `npm run check:bodies` also fails when the smith at his forge stands still, lets go of the tongs or turns away from the hearth. `npm run check:crowd` (after `npm run packs`) loads the start town at six hours of the day with the hero by the market's well and watches the nearest 24 bodies as the game draws them: it fails when the lowest of a body (feet, knees, what it lies on) is over 12 cm above the floor for a second, or two people at their activities stand nearer than 0.45 m (tools/bodies/crowd.ts, about four minutes). `npm run check:inn` (after `npm run packs`) loads the start town at evening hours with the hero in the taproom and watches every body in the inn: it fails when a walking body goes through a table, bench or the stairs, stands pressed against one for a second while it means to go on, or sits down only after giving up getting to its seat (it prints how long each took from coming near its seat to sitting; tools/bodies/inn.ts, about four minutes; `HOURS=`, `WATCH=`, `WHY=1` explains each fault, `TRACE=<id>` follows one body). `npm run check:town` (review P10/P11) takes the whole start town (about 190 people, not the unit tests' handful): the follow test (a day and a half worked out in one go, in uneven frames, and saved half way and taken up again, byte for byte the same), the knowledge audit over everyone, a simulated day's CPU (fails past 30 s; 10 s in the cloud, Dec 2026, with the fields worked), the 95th percentile of a frame's Residents.update at the market's well by day and in the inn at night (fails past 2 ms), and the crowd weighed as PeopleBodies weighs it (render/people/tiers.ts): it fails when anyone out in the open within 40 m of the hero is drawn as nothing, neither whole nor a figure, for over a second (tools/people/town.ts, about two minutes). Phase 3 adds `npm run check:word`: every settlement of the default land with all its people and the travellers between them, as the game runs them; someone in the start town is taken on the first morning, and it prints when each settlement first heard of it, through how many mouths, and what they believe took them (the retelling may make goblins bandits). It fails when a settlement knew before anyone could have walked there from where it was known, any belief is not earned (the mind audit), or nobody beyond the town heard (tools/people/word.ts; `--days=n`, `--folk=n` for a quicker run). Phase 4 adds `npm run check:adventurers`: the start town and village:2 with all their people and the layout's camps over twelve days; it prints who took up adventuring, when and why, their days out at camps (won, driven off, hurt), who gave it up, who went out together and who left their party and why, and how many neighbours have heard, and fails when someone took it up who may not (a child, one a house depends on), a settlement has more adventurers than its room (one in fifty), the land more than nine, a belief is not earned, or nobody went out (tools/people/adventurers.ts; `--days=n`, `--towns=a,b`). Phase 5 adds `npm run shot:held` (GPU): a new game of the seed `adventron` at 9:00, who is held by raiders at the start, and the hero at their camp: them drawn there, their plea, "not yet" while the takers are about, freed once they are laid low, and on their way home; fails when nobody is held or drawn, they are not freed, or the page errs (tools/shot/held.mjs). The levelling journey adds `npm run check:ladder [seed ...]` (seeds adventron, 1, 2, 3 by default): every settlement of each land, the camps its people talk of (near ones, and word of the nearest of each strength further off) and what they make of each for a hero of each level (`campRisk`, the rule they speak by); it fails when a settlement has no houses or the start town fewer than 20 (a town on ground too steep for its lots), the start's settlement tells of no fight a level 1 hero can take on alone within 1 km, or at some level up to the land's highest camps no settlement tells of anything to go on with (tools/audit/ladder.ts, about 15 s a seed). The market adds `npm run check:stalls`: the start town's whole cast through a market day, printing which household and keeper each stall went to and, each hour, how many stalls are kept and how many people are buying; it fails when fewer than half the stalls are kept on average from 9 to 17, or fewer than a quarter in any of those hours (tools/people/stalls.ts, about a minute).


Tests use seeds, fake clocks and small fixtures, never wall-clock waits.

`npm test` is `node tools/test/run.mjs`: the test files run in one process per core, side by side, and each process
runs its files one after the other (`--test-isolation=none`), so the code is loaded and compiled once per process, not
once per file (MW: 47 s down to about 24 s on 4 cores). Every process gets the same list of the files, heaviest first, and
takes each file not yet taken when its turn comes (`tools/test/claim.mjs`: a wrapper test per file claims it with an
atomic `mkdir`, imports it and waits for its tests), so a process that is done early takes the next file and all end
within a second of each other, however far the times last measured are off. Those times are in `tools/test/times.json`
(`npm test -- --save-times` writes it anew; a file's time counts its setup at the top; a new file counts as 1 s until
then). The rivers' and brooks' tiles one process traces are put in a folder made for the run and taken from there by
the others (`tools/test/tileStore.mjs`, `useTileStore` in world/hydro.ts), so the same tile is traced once, not once per
process. `npm test -- test/terrain.test.ts` runs the files given, `TEST_PROCS=n npm test` with n processes.

Because files share a process, a test file never changes what another one sees, and module-level state in `src`
holds only caches. `--test-timeout` holds for each test; setup at a file's top is not timed, so keep it small. The
land's big rivers' grid costs about 2 s to build: a test that makes its own `Terrain` passes `SMALL` (test/small.ts)
unless it needs the game's own rivers. A fight test uses `campFight` (test/fightKit.ts): a goblin camp on flat land,
no terrain.

The test loader (tsx) keeps function names, so every closure made in a function wraps its name on (a
`defineProperty`): in the land's hot paths (heights, asked millions of times) a closure made per call cost a tenth of
all test time (and again in the rock field's `fieldAt` and the dungeon space's cells, 5 % of all of it). Write such
helpers out there, or make them methods of a class (the built game has no such cost, but tests run the land a lot).

## What CI runs

Adventron pushes straight to main, so every push runs everything (`.github/workflows/ci.yml`): the clean-cut guard
(`node tools/guards/cleanCut.mjs`), `npm test` with every guard in it, and the typecheck and build, side by side. A
pull request, when there is one, runs only the tests its change can reach (`tools/test/affected.mjs`, `npm test --
--changed=HEAD^1`). Each step runs under `node tools/guards/budget.mjs <warn s> <fail s> -- <command>`: past its
warning the run's page shows a "Slow step" warning; past its budget the step fails.

| Step | Time (phase 0, Nov 2026) | Warn | Fail |
|---|---|---|---|
| `npm test` | about 8 s locally on 4 cores (70 files, 320 tests) | 55 s | 70 s |
| `npm run build` | ~10-15 s | 30 s | 5 min |

## The guards

`npm test` runs the guards in `tools/guards`: banned patterns and layer boundaries (`rules.json`), the duplication
ratchet (`duplication-baseline.json`), the shader registry (`shaders.mjs`, docs/SHADER_REGISTRY.md) and the clean cut
(`cleanCut.mjs`: no MasterWorld people, town life, routines, talk, persona, rumour, VGM or folk code, by path, import,
tell-tale name and copied line).

## Duplication

The duplication finders come from [toolbox](https://github.com/ArndRosemeier/toolbox), copied as the whole `tools/` folder (see `tools/README.md`, do not copy single files):

| Command | What it finds |
|---|---|
| `npm run dup` | Functions sharing an exact, normalised or near-identical name across files |
| `npm run repeated` | Function bodies that are near-identical under different names, and inline idioms pasted into several files |

Both scan `src/`, write their report to `reports/` (git-ignored) and exit `0`. They point, they don't judge: open both places before folding anything.

How we use them:

1. **Before writing a helper, search for the one that exists.** A second way to do the same thing is a bug.
2. **Every commit message has a `COPIES:` line**: `COPIES: 1 — checked (grepped: ...)` or `COPIES: 3→1 — <where it now lives>`.
3. **Every ~10 commits, a sweep:** run both finders, read the top of each report, fold what is worth folding.
4. Updating the tools: copy the whole `tools/` folder from toolbox again and run `npm test`.
