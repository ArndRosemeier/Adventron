# 3a render check: the inn taproom

Commit 8feb001 (claude/project-thread-6yrgyg), run on the local GPU (SHOT_GPU=1, SHOT_WAIT=10000, sound muted). No [page] errors.

What I saw: every view is very dark. In the evening shots the room is almost black and only the windows and door are visible; the hearth is unlit, so you cannot make out the bar, shelves, tables or mugs. At noon (in the rain) the stone walls, the hearth opening, a table edge and a bottle on the bar show faintly. The interior seems to have no fire light or indoor light.

## Console output

```

> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a/door-evening.png seed=adventron&hud&hour=20&fly&pos=191.05,3.29,8584.25&look=128.1,-6.7 review/3a/corner-evening.png seed=adventron&hud&hour=13&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a/door-noon.png seed=adventron&hud&hour=13&fly&pos=194.51,3.09,8585.73&look=95.7,-10.8 review/3a/hearth-noon.png

review/3a/door-evening.png: webgpu · seed adventron · 18.0 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 63 warm-up + 6 later · worst 16 ms · policy ok
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: inn (walking) · sit · Wenna: rest · sit · Euphemia: idle · idle · Elric: rest · sit · Cyril: rest · sit · Tristan: rest · sit
sound: waiting for a click · mood day
shaders: 63 built in warm-up, 6 after (0 drawn late), worst block 16 ms, 0 violations, 0 built again alike
review/3a/corner-evening.png: webgpu · seed adventron · 17.4 ms · 191, 3, 8584 · chunks 279 (+0) · grass 99+203 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 55 warm-up + 14 later · worst 26 ms · policy ok
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: inn (walking) · sit · Wenna: rest · sit · Euphemia: idle · idle · Elric: rest · sit · Cyril: rest · sit · Tristan: rest · sit
sound: waiting for a click · mood day
shaders: 55 built in warm-up, 14 after (5 drawn late), worst block 26 ms, 0 violations, 0 built again alike
review/3a/door-noon.png: webgpu · seed adventron · 17.3 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 54 warm-up + 9 later · worst 15 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: work · stoke · Wenna: rest · sit · Euphemia: rest · sit · Elric: rest · sit · Cyril: rest · sit · Tristan: rest · sit
sound: waiting for a click · mood storm
shaders: 54 built in warm-up, 9 after (2 drawn late), worst block 15 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 3 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
review/3a/hearth-noon.png: webgpu · seed adventron · 17.6 ms · 195, 3, 8586 · chunks 279 (+0) · grass 100+341 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 57 warm-up + 6 later · worst 14 ms · policy ok
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: work (walking) · stoke · Wenna: rest · sit · Euphemia: rest · sit · Elric: rest · sit · Cyril: rest · sit · Tristan: rest · sit
sound: waiting for a click · mood storm
shaders: 57 built in warm-up, 6 after (0 drawn late), worst block 14 ms, 0 violations, 0 built again alike
```
