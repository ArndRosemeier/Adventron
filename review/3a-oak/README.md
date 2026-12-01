# 3a render check, third run: oak props and hearth flames

Commit faa027f (origin/main), run on the local GPU (SHOT_GPU=1, SHOT_WAIT=10000, sound muted), one shot command per view. No [page] errors.

What I saw:
- Oak: the tables and benches in door-noon now show as dark reddish-brown wood, with lit edges on the bench tops. The back counter with a jug on it reads as brown. In the evening shots the tables and the bar (the block in the middle of corner-evening) are still nearly black, and the high-backed settle in front of the hearth is a black slab in every view. The shelves behind the bar stay in shadow.
- Flames: in hearth-noon three separate flame tongues stand in a row on the grate under the hanging pot, at log height. The logs themselves are hard to see under them, so the flames look like they sit on the grate. In hearth-evening a man stands in front of the fire stoking it, and a flame shows behind his legs. At night the whole hearth surround and the stone above the mantel burn out to near white, which looks overexposed.
- Mugs: I cannot make out any on the tables. There is one jug on the counter.
- Notice board: possibly the small dark plate left of the door in door-*; not readable.
- People: the room is full at 20:00. In both hearth shots someone stands right in front of the camera.

## Console output

```
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a-oak/door-evening.png
review/3a-oak/door-evening.png: webgpu · seed adventron · 50.2 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 58 warm-up + 12 later · worst 22 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 58 built in warm-up, 12 after (2 drawn late), worst block 22 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 5 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== door-evening: shot command took 38 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=191.05,3.29,8584.25&look=128.1,-6.7 review/3a-oak/corner-evening.png
review/3a-oak/corner-evening.png: webgpu · seed adventron · 38.3 ms · 191, 3, 8584 · chunks 279 (+0) · grass 99+203 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 60 warm-up + 12 later · worst 18 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 60 built in warm-up, 12 after (2 drawn late), worst block 18 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== corner-evening: shot command took 37 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=13&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a-oak/door-noon.png
review/3a-oak/door-noon.png: webgpu · seed adventron · 32.7 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 58 warm-up + 13 later · worst 19 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Wenna: rest · sit · Brannoc: work · stoke · Ingrid: rest · idle · Jasper: work · idle · Drogo: work · idle · Aldith: rest · idle
sound: waiting for a click · mood storm
shaders: 58 built in warm-up, 13 after (4 drawn late), worst block 19 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== door-noon: shot command took 35 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=13&fly&pos=194.51,3.09,8585.73&look=95.7,-10.8 review/3a-oak/hearth-noon.png
review/3a-oak/hearth-noon.png: webgpu · seed adventron · 19.5 ms · 195, 3, 8586 · chunks 279 (+0) · grass 100+341 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 60 warm-up + 13 later · worst 16 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Wenna: rest · sit · Brannoc: work · stoke · Ingrid: rest · idle · Jasper: work · idle · Drogo: work · idle · Aldith: rest · idle
sound: waiting for a click · mood storm
shaders: 60 built in warm-up, 13 after (3 drawn late), worst block 16 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== hearth-noon: shot command took 35 s
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=194.51,3.09,8585.73&look=95.7,-10.8 review/3a-oak/hearth-evening.png
review/3a-oak/hearth-evening.png: webgpu · seed adventron · 33.2 ms · 195, 3, 8586 · chunks 279 (+0) · grass 100+341 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 63 warm-up + 9 later · worst 19 ms · policy ok
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 63 built in warm-up, 9 after (0 drawn late), worst block 19 ms, 0 violations, 0 built again alike
== hearth-evening: shot command took 36 s
```
