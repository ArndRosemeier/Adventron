# 2f bodies, fourth GPU check (main @ 5f66d23)

RTX 5070, ANGLE D3D11, Chromium headless on the real GPU, 1600x900, scale 1, seed `adventron`.

- `strike-side/`: `?bodies`, fixed camera on Brannoc's right at the anvil, a frame about every 0.3 s (7-12 s).
- `bed-getup/`: fixed camera on the room side of the bed, 63-68 s: lying, getting up, sitting on the bed.
- `game-follow/`: plain `?gl&hud&seed=adventron&title=0&hour=11.8`, hero before the smithy, a camera 2.6 m from Brannoc every 10 s for 3 min (work, then eating at the table, then work). It is raining.
- `door/`: `?bodies` from the hero's place every 5 s for 90 s.
- `sheets/`: contact sheets.

`review/start.json` is `tools/packs/start.json` re-recorded with `npm run load -- --record` on this GPU (not committed to main).
