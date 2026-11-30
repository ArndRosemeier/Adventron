# 2f bodies, fifth GPU check (main @ 6be972a)

RTX 5070, ANGLE D3D11, Chromium headless on the real GPU, 1600x900, scale 1, seed `adventron`.

- `bed-exit/`: `?bodies`, fixed camera on the room side of the bed, about 64.5-69 s: getting up.
- `meal/`: `?bodies`, the meal at the table (34-48 s), every third frame.
- `hammer-down/`: `?bodies`, leaving the anvil (16-20 s): the hammer and tongs going.
- `rain-roof/`: the repo's own check `tools/shot/rainRoof.mjs` (hard rain; street, door, inside looking out).
- `game-rain/`: plain game `&weather=rain&hour=12.3`, a camera 2.6 m from Brannoc every 10 s.
- `sheets/`: contact sheets (also of a second plain-game run at hour 11.8 in rain).
