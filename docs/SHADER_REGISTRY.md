# Shader registry

Every shader Adventron builds is listed here, with what it draws and the knobs it already has. **Before writing a new
shader, read this list.** If an existing one can draw the new thing through its attributes, uniforms or a new value of
a parameter it already reads, adapt or parametrize that one instead (Arnd, 2026-11-30: shaders built needlessly
slow everything down). A new shader is added only when no row here can be stretched to it, and its row says why.

The registry in code is `src/render/materials.ts` (`defineKind`): every mesh of a kind shares the kind's one material,
so one kind is one shader, compiled during warm-up (docs/SHADERS.md). Variation goes into vertex attributes and
uniforms, never into a new material.

`tools/guards/shaders.mjs` (run by `npm test`) keeps this file and the code in step: every `defineKind` and every
function that builds a material must have a row here, and every row must still exist in the code.

## Kinds (`defineKind`)

| Shader | File | What it draws | Its knobs (attributes, uniforms) |
| --- | --- | --- | --- |
| `terrain` | src/render/materials.ts | The land: biome ground textures (texgen layers), grass and forest floor, wet and snow cover, roads and town masks, the cliffs' rock | attributes `surface`, `level`, `canopy`, `ground`, vertex colour; uniforms `WOODS`, `GROUND_DIP`, weather, ground textures |
| `rocks` | src/render/materials.ts | Every rock on the land, instanced, with lichen and moss on what faces the sky | vertex colour (occlusion); instance matrices |
| `cave rock` | src/render/materials.ts | Cave walls, floors and roofs cut into the land's own rock (late) | attribute `tint` (silt, damp, darker stretches) |
| `sky` | src/render/materials.ts | The sky dome (@futuremagic/sky) | `skyUniforms` (sun, weather, time of day) |
| `building` | src/render/materials/building.ts | Buildings, structures, camp landmarks, dungeon masonry and props | attributes `mat` (which material: stone, plaster, wood, thatch, ...; glass is drawn as leaded diamond panes), `tint`, `uv`; `ROOM_LIGHT` (inside faces: daylight level, fill, the day's and the lamps' bounce), `WINDOWS` |
| `water` | src/render/materials/water.ts | Sea, rivers and lakes | water mask textures and uniforms (src/render/materials/waterInputs.ts); `basinAt`, `basinWaves`: the basin sea's waves rising far out (A10) |
| `flame` | src/render/materials/flame.ts | Torches, camp fires, braziers | `uv`, vertex colour (heat) |
| `critter` | src/render/materials/creatures.ts | Small life and stylised creature bodies | vertex colour, attribute `look` |
| `critter eye` | src/render/materials/creatures.ts | Their eyes | vertex colour |
| `rat coat` | src/render/materials/creatures.ts | Fur coats of small animals | `uv`, vertex colour |
| `animal eye` | src/render/materials/creatures.ts | Animals' eyes | `uv`, vertex colour |
| `teeth` | src/render/materials/creatures.ts | Teeth and claws | `uv`, vertex colour |
| `portal` | src/render/materials/portal.ts | A portal's opening: the view through it, drawn the frame before into a twin of the scene target, read at the same place on the screen | the twin target's texture; unlit, writes its own depth. New because no shader here reads the screen's own view back (the water reads a mask, not the scene) |
| `portal-rift` | src/render/materials/portal.ts | The shimmering rim of light round an opening as it opens and closes | `uv`, vertex colour; `RIFT_STATE` (each rift's opening). New because the spells' bits are camera-facing sprites, and the rim follows the opening's own outline in its plane |
| `portal-stone` | src/render/materials/portalStone.ts | The portal stone held up before the hero: dark stone, drifting veins of violet and sea green, its two glyphs glowing, dissolving in and out | vertex colour (red: the glyphs' strokes); `STONE_LOOK` (whole, pointed glyph), `GLYPHS`. New because the building shader has no light of its own nor a dissolving edge, and one held stone does not earn those in every building |
| `spell sprite` | src/render/materials/spellFx.ts | Every spell's glowing sprites and particles (late) | `uv`; per-instance spell look |
| `spell solid` | src/render/materials/spellFx.ts | Every spell's solid shapes: ice, stone, thorns (late) | per-instance stuff, seed, glow |

## Material builders outside `defineKind`

| Shader | File | What it draws | Its knobs |
| --- | --- | --- | --- |
| `createGrassMaterial()` | src/render/materials/grass.ts | Grass blades round the camera, instanced, in the wind | `GRASS` uniforms (mask, time, wind); attributes `gBlade`, `gPatch` |
| `createPrecipMaterial()` | src/render/materials/weather.ts | Rain and snow, one shader | `WEATHER` uniforms (snow share, wind); `SHELTER` map (the roofs' undersides round the camera: no drops under a roof); attribute `pDrop` |

## Outside three.js

| Shader | File | What it draws | Its knobs |
| --- | --- | --- | --- |
| `tunnelPrograms()` | src/app/tunnel/painter.ts | The loading tunnel (two passes): the raymarched rune-stone bore with mist, windows on the nebula, sparks and the land at its far end; then bloom from its mipmaps, chromatic aberration, vignette, grain and the burst's flash | uniforms `uTravel`, `uSpeed`, `uNear` (load progress), `uBurst`, `uFlash`, `uCalm`; textures rune, mist, nebula, the title's still. New because it runs before three.js and the game's code are loaded, in its own worker on its own WebGL 2 canvas, so the world's loading never stutters it; no kind here can draw without the game's renderer |

## From packages (not ours to add to)

Actors (people's and animals' bodies, garments, hair), @futuremagic/vegetation (trees and shrubs), @futuremagic/stage
(post processing, ambient occlusion), @futuremagic/sky. A change there is made in the package, and the same rule holds:
parametrize before adding.
