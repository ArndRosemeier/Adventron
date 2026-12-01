# 3a render check, fourth run: candles, room fill light, darker hearth stone

Commit f995882 (origin/main), run on the local GPU (SHOT_GPU=1, SHOT_WAIT=10000, sound muted), one shot command per view. No [page] errors.

What I saw:
- Settle: it now reads as wood, with planks and a reddish-brown grain, in both hearth shots and in door-noon. It is no longer a black slab.
- Tables and benches: in corner-evening the near long table reads clearly as plank wood with its bench and trestle legs, and a mug and a small light (a candle) stand on it. In the two door shots the middle tables are still mostly dark, with only their edges lit.
- Bar: the counter at the back (corner-evening, door-evening) reads as brown wood.
- Shelves: still not visible; the wall behind the bar stays in shadow.
- Hearth stone: still much lighter than the walls (pale cream). It no longer burns out at noon, but at 20:00 the surround and chimney breast are still close to white and stand out.
- Mugs: yes. One is on the table in corner-evening and one on a small table at bottom right in hearth-evening. There is a jug on the counter in the door shots.
- Notice board: still only the small dark plate left of the door in door-*; not readable.
- Flames: unchanged, three tongues on the grate under the pot.

## Console output

```
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a-candles/door-evening.png
review/3a-candles/door-evening.png: webgpu · seed adventron · 46.6 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 61 warm-up + 9 later · worst 18 ms · policy ok
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 61 built in warm-up, 9 after (0 drawn late), worst block 18 ms, 0 violations, 0 built again alike
== door-evening: shot command took 37 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=191.05,3.29,8584.25&look=128.1,-6.7 review/3a-candles/corner-evening.png
review/3a-candles/corner-evening.png: webgpu · seed adventron · 38.9 ms · 191, 3, 8584 · chunks 279 (+0) · grass 99+203 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 63 warm-up + 9 later · worst 20 ms · policy ok
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 63 built in warm-up, 9 after (0 drawn late), worst block 20 ms, 0 violations, 0 built again alike
== corner-evening: shot command took 39 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=13&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a-candles/door-noon.png
review/3a-candles/door-noon.png: webgpu · seed adventron · 28.4 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 57 warm-up + 14 later · worst 18 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Wenna: rest · sit · Brannoc: work · stoke · Ingrid: rest · idle · Jasper: work · idle · Drogo: work · idle · Aldith: rest · idle
sound: waiting for a click · mood storm
shaders: 57 built in warm-up, 14 after (3 drawn late), worst block 18 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== door-noon: shot command took 35 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=13&fly&pos=194.51,3.09,8585.73&look=95.7,-10.8 review/3a-candles/hearth-noon.png
review/3a-candles/hearth-noon.png: webgpu · seed adventron · 20.1 ms · 195, 3, 8586 · chunks 279 (+0) · grass 100+341 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 60 warm-up + 13 later · worst 20 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Wenna: rest · sit · Brannoc: work · stoke · Ingrid: rest · idle · Jasper: work · idle · Drogo: work · idle · Aldith: rest · idle
sound: waiting for a click · mood storm
shaders: 60 built in warm-up, 13 after (4 drawn late), worst block 20 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== hearth-noon: shot command took 36 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=194.51,3.09,8585.73&look=95.7,-10.8 review/3a-candles/hearth-evening.png
review/3a-candles/hearth-evening.png: webgpu · seed adventron · 45.9 ms · 195, 3, 8586 · chunks 279 (+0) · grass 100+341 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 60 warm-up + 12 later · worst 21 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 60 built in warm-up, 12 after (2 drawn late), worst block 21 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== hearth-evening: shot command took 37 s
```
