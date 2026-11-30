# 2f bodies, second GPU check (main @ 2896ef7)

Machine: RTX 5070, ANGLE D3D11, Playwright Chromium headed (`SHOT_GPU=1`), 1600x900, scale 1, seed `adventron`.

- `door/`: `?bodies` (Brannoc) every 5 s for 60 s and `?bodies=wenna` every 5 s for 30 s, from the hero's place in the street.
- `close/`: free camera 2-2.6 m from the body (v0 front three-quarter, v1 side, v2 low).
- `hammer/`: fixed camera on the right side at the anvil, a frame about every 0.3 s through the strokes (brannoc-*, wenna-*).
- `bed/`: Brannoc walking to the bed, lying down, lying (`lying-*` from six sides at 55 s), getting up and walking off (48-68 s).
- `game/`: plain `?gl&hud&seed=adventron&title=0`, hero in the street before the smithy. Brannoc is at the yard anvil and Wenna is at the market.
- `sheets/`: contact sheets of the above.

The numbers (from a per-frame bone log) are in the report in the project thread.
