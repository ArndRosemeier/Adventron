# 3a render check, second run: taproom lit by its hearth

Commit 254aa14 (origin/main), run on the local GPU (SHOT_GPU=1, SHOT_WAIT=10000, sound muted), one shot command per view so each load is timed. No [page] errors.

Load time: each shot command took 35-37 s, including the fixed 10 s wait. The hour-20 runs took 36-37 s and the hour-13 runs 35-36 s, so playing the day from midnight adds only about 1 s.

What I saw:
- The room is now lit by the fire: warm, reddish light on the walls, floor and ceiling beams. Faces and clothes are easy to read.
- People: many townsfolk, at 20:00 a crowd at and between the tables (several of them standing in the aisle) and around the hearth. At 13:00 in the storm about 8 to 10 are inside. In hearth-noon, someone stands right in front of the camera.
- Tables and benches are visible as dark shapes. The bar/counter (the dark block in the middle of corner-evening) and the shelves behind it stay in shadow, and the bar reads as a black silhouette.
- Mugs and bottles: one jug/bottle shows on the bar in the door shots. I cannot make out mugs on the tables.
- Notice board: possibly the small dark plate left of the door in door-*; not readable.
- Hearth: a pot hangs over embers on the hearth floor. There are no visible flames.
- Frame time rose from ~17-18 ms (first run) to 20-50 ms with the lit room and the crowd.

## Console output

```
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a-lit/door-evening.png
review/3a-lit/door-evening.png: webgpu · seed adventron · 49.5 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 58 warm-up + 12 later · worst 21 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 58 built in warm-up, 12 after (3 drawn late), worst block 21 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== door-evening: shot command took 36 s (exit 0)
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=20&fly&pos=191.05,3.29,8584.25&look=128.1,-6.7 review/3a-lit/corner-evening.png
review/3a-lit/corner-evening.png: webgpu · seed adventron · 39.5 ms · 191, 3, 8584 · chunks 279 (+0) · grass 99+203 · 0.00 dense 0.00 m
weather cover 0.17 rain 0.00 storm 0.00 mist 0.00 wind 0.22 wet 0.00
shaders 58 warm-up + 12 later · worst 19 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Brannoc: rest · sit · Wenna: eat · eat · Jasper: rest · idle · Drogo: sleep · idle · Ellyn: sleep · idle · Emmeline: rest · idle
sound: waiting for a click · mood day
shaders: 58 built in warm-up, 12 after (2 drawn late), worst block 19 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 4 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== corner-evening: shot command took 37 s (exit 0)
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=13&fly&pos=197.01,3.14,8590.3&look=-35.2,-5.2 review/3a-lit/door-noon.png
review/3a-lit/door-noon.png: webgpu · seed adventron · 32.6 ms · 197, 3, 8590 · chunks 279 (+0) · grass 95+167 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 58 warm-up + 13 later · worst 19 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Wenna: rest · sit · Brannoc: work · stoke · Ingrid: rest · idle · Jasper: work · idle · Drogo: work · idle · Aldith: rest · idle
sound: waiting for a click · mood storm
shaders: 58 built in warm-up, 13 after (3 drawn late), worst block 19 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 3 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== door-noon: shot command took 35 s (exit 0)
> adventron@0.0.0 shot
> node tools/shot/shot.mjs seed=adventron&hud&hour=13&fly&pos=194.51,3.09,8585.73&look=95.7,-10.8 review/3a-lit/hearth-noon.png
review/3a-lit/hearth-noon.png: webgpu · seed adventron · 30.2 ms · 195, 3, 8586 · chunks 279 (+0) · grass 100+341 · 0.00 dense 0.00 m
weather cover 1.00 rain 1.00 storm 0.00 mist 0.12 wind 0.41 wet 1.00
shaders 58 warm-up + 13 later · worst 35 ms · policy ok · 1 built again alike (shaders.repeats())
camps - (0/420 built) · landmarks 0/421 · towns 3/7
Wenna: rest · sit · Brannoc: work · stoke · Ingrid: rest · idle · Jasper: work · idle · Drogo: work · idle · Aldith: rest · idle
sound: waiting for a click · mood storm
shaders: 58 built in warm-up, 13 after (5 drawn late), worst block 35 ms, 0 violations, 1 built again alike
built 2× alike (2 after warm-up, 3 ms): ShadowMaterial of Mesh flora<Shadow Map [ ID: 15 ]
== hearth-noon: shot command took 36 s (exit 0)
```
