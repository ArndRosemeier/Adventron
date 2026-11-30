# 2f bodies, third GPU check (main @ 37c021b)

RTX 5070, ANGLE D3D11, Chromium **headless** on the real GPU (nothing on screen), 1600x900, scale 1, seed `adventron`, `?bodies&fly&title=0`.

- `strike-side/`: fixed camera on Brannoc's right at the anvil, a frame about every 0.3 s (7-12 s).
- `strike-front/`: fixed camera front three-quarter, same strokes.
- `bed-getup/`: fixed camera on the room side of the bed, 64.5-69 s: he sits up, then leaves the frame in one step (the 2.3 m jump, see report).
- `door/`: the hero's view from the street every 5 s for 85 s.
- `sheets/`: contact sheets.

Numbers from a per-frame bone log are in the report in the project thread.
