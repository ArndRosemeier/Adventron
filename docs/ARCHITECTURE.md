# Architecture: the canonical seams

One idea, one place (toolbox WAY-OF-WORKING rule 4). When a rule ("where can one walk", "what is random", "how is a
material made") is needed in more than one place, it lives in ONE seam and every caller goes through it. The seam is
enforced by construction where it can be (the primitives stay inside the module that owns them) and by a guard where it
cannot: a banned pattern in [tools/guards/rules.json](../tools/guards/rules.json) (`only` lists the owners) or a test.
Data that only one handler may change carries a one-line pointer to it ("Mutate only via ...").

When you touch a rule that is already spread over several places, folding it into its seam is part of the change,
unless that costs more than the defect it prevents; then say so here, in the row's last column.

## Canonical spine

| If you need to ... | use the ONE seam | guarded by | not yet folded |
| --- | --- | --- | --- |
| know where a body can walk: water one would wade in (`wading`, `underfoot`), a bridge's deck and parapets (`deck`, `side`, `standOn`), water's depth for what swims (`swimDepth`) | `Ground` ([src/world/ground.ts](../src/world/ground.ts)), `terrain.ground`, `town.ground`; the wild's `Land` (src/sim/wild.ts) is a slice of it | rules.json `water outside ground`, `deck outside ground`, `open water outside ground`; [test/ground.test.ts](../test/ground.test.ts) | the land's layout (settle, danger, rocks, hold, the town planner) places things by `Terrain.waterDepth` itself: placing, not walking. `SmallLife` (src/sim/smallLife.ts) is not in the game yet; its `LifeLand.waterDepth` goes onto Ground when it is |
| find a way on foot round what is in the way (the water, a cliff) | `routeRound` ([src/world/routes.ts](../src/world/routes.ts)): a town's ways round the water (`TownWays`, [src/world/townWays.ts](../src/world/townWays.ts)) and the way out over the open land (`Ground.way`: people of a town out to a camp, adventurers among them) | [test/ground.test.ts](../test/ground.test.ts), [test/townWays.test.ts](../test/townWays.test.ts) | the wild and the camps' foes do not go far: they steer straight within their ground (`OpenGround.slide`, a seen leap over a brook: src/sim/wild.ts) on `Ground`, and never route |
| weigh how strong foes are against a hero of some level (a camp people talk of, several fighting the hero at once, the land's levelling journey) | the one scale of danger: `evenDanger`, `SOLO`, `levelAlone` ([src/setting/danger.ts](../src/setting/danger.ts)); a camp: `campRisk` ([src/world/wilds.ts](../src/world/wilds.ts), from its posts' foes as `wildsNear` reads them); the camps a settlement knows: `campsTalkedOf` ([src/people/lore.ts](../src/people/lore.ts)) | [test/danger.test.ts](../test/danger.test.ts), [test/talk/lore.test.ts](../test/talk/lore.test.ts); `npm run check:ladder` | `Fight.threat` (src/game/fight.ts) reads one foe against an even fight (its card's level), several together by `levelAlone` as a camp is read; `campRisk` keeps the old level-and-size guess only for camps given without their band (tests) |
| stand on something (a floor, a deck, a quay, steps) in the game | `Settlements.floorAt` ([src/app/settlements.ts](../src/app/settlements.ts)) over each town's `stand` and `Ground.deck` / `Ground.side` (a deck's parapets) | rules.json `deck outside ground`; test/bridges.test.ts | |
| lay something out in the world | once, from the seed: [src/world/land.ts](../src/world/land.ts), [src/world/layout.ts](../src/world/layout.ts) (A2: nothing placed for the player while the game runs) | `npm run check:land` (tools/land/same.ts) | |
| draw a random number | `Rng`, `deriveSeed` (`@futuremagic/core`) | rules.json `Math.random` | |
| make a material or a shader | a kind in [src/render/materials.ts](../src/render/materials.ts), listed in [docs/SHADER_REGISTRY.md](SHADER_REGISTRY.md) | rules.json `new Material`; tools/guards/shaders.mjs | |
| place a pattern, noise or mask in the world | `WORLD` / `ORIGIN` from [src/render/origin.ts](../src/render/origin.ts) (floating origin) | rules.json `positionWorld` | |
| run work off the main thread | the worker pool ([src/workers/pool.ts](../src/workers/pool.ts)) | rules.json `new Worker` | |
| keep something between sessions | [src/persist/](../src/persist/) | rules.json `localStorage` | |
| let those out with the hero fight beside them (join a fight near the hero, take blows, go down and home hurt) | `Allies` ([src/sim/allies.ts](../src/sim/allies.ts)): a den per companion beside the foes' dens; the game's `Companions` ([src/app/companions.ts](../src/app/companions.ts)) feeds it the followers and turns its events into cues, body blows and `Society.woundedWithHero`; the body follows it through `Residents.fray` | [test/allies.test.ts](../test/allies.test.ts) | |
| build people (minds, talk, routines) | `@futuremagic/*` packages and Adventron's own src/people, never MasterWorld's | tools/guards/cleanCut.mjs | |
