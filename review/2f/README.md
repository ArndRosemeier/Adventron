# 2f bodies: GPU visual check (main @ a0c2e32)

Machine: NVIDIA GeForce RTX 5070, ANGLE Direct3D11, Playwright Chromium headed (`SHOT_GPU=1`, `--use-angle=d3d11`), 1600x900, deviceScaleFactor 1, seed `adventron`.

- `door/`: `?bodies` (Brannoc) every 5 s for 60 s from the hero's place in the street, plus `brannoc-stop1-*` (6 frames, 150 ms apart, as he stops and turns onto the anvil); `?bodies=wenna` every 5 s for 30 s.
- `close/`: the same pages with the free camera 2-2.6 m from the body (v0 front three-quarter, v1 side, v2 low at the feet). Anvil 0-17 s, forge about 20-29 s, table about 34-43 s.
- `bed/`: Brannoc lying down, seen from above (48-60 s).
- `turn/`: fixed camera, about 4 frames a second, 28.5-35 s: he leaves the forge (pivot) and stops at the table. `contact-sheet.png` puts them together.
- `game/`: plain `?gl&hud&seed=adventron&title=0`, hero put in the street before the smithy. Brannoc is working at an anvil in the yard; Wenna is at the market (156, 8529), talking.

The findings are in the report in the project thread.
