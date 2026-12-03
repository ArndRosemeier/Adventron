# Adventron: implementation plan

How [the plan](adventron-plan.md) gets built: phases in order, each split into steps with a done-check, each phase
closed by a gate where Arnd plays it and gives feedback (A15). Nothing of a later phase starts before its gate is
passed. Every commit names its step in a `PLAN:` line and its duplicate check in a `COPIES:` line
(docs/CHECKS.md, Duplication).

Step ids are the phase number and a letter (`0a`, `2c`). A step is done when its done-check holds and `npm test` is
green; a phase is done when its gate is passed.

## Phase 0: bootstrap

The foundation, with no people anywhere (A1).

| Step | What | Done when |
| --- | --- | --- |
| 0a | The plan and this implementation plan in `docs/design` | Both committed; the commit is the version `BASE` |
| 0b | Allowlisted modules brought over from MasterWorld (see below), hooks into its NPC, talk and VGM code cut, not adapted; files nothing reaches deleted | `tsc --noEmit` clean; every file under `src` is reached from the game's entries |
| 0c | The static layout replaces the VGM's decision log: `src/world/layout.ts` (what stands on the land), `src/world/land.ts` (`openLand`: the terrain, the start, the layout, the same on the main thread and in every worker) | One `openLand` used by the game and both workers |
| 0d | The first monster camp: a goblin den 110 to 260 m from the start on dry, gentle ground, facing it (`firstCamp`) | It stands in sight after a short walk; its foes hold their posts, fight and come back |
| 0e | A lean game entry (`src/main.ts`): the land, the hero, the camp and its fight, the UI shell; no towns, no saves, no creator yet | The game starts from the title into the land |
| 0f | The clean-cut guard (`tools/guards/cleanCut.mjs`): no MasterWorld NPC file, no import of one, no tell-tale name, no copied line | Its tests green; it caught `layout.ts` and `land.ts` while they still held VGM lines, and they were rewritten |
| 0g | The shader registry (`docs/SHADER_REGISTRY.md`, `tools/guards/shaders.mjs`): every shader listed with its knobs, checked before a new one is built | A shader the registry does not list fails `npm test` |
| 0h | Tests brought over where their imports survive; fights tested on `campFight` (test/fightKit.ts) | `npm test` green within its 70 s budget |
| 0i | CI (tests, guards, build) and GitHub Pages (`VITE_BASE=/Adventron/`, `PRIVATE_ASSETS_TOKEN` for the licensed animals) | Both workflows green on main |
| 0j | `CLAUDE.md`, README, versioning (`tools/release/release.ts` `BASE` at 0a) | The first commit after `BASE` builds as 0.001 |

**Brought over (the allowlist):** `src/world` (terrain, landforms, rivers, lakes, coast, caves, dungeons, town and
building layout, roads, weather), `src/render` (land, water, sky, trees, grass, rocks, buildings, creatures, wildlife,
floating origin, shader policy), `src/game` (character, levels, abilities, tab combat, items, rest), `src/sim`
(creatures, aggro, camps and respawn, factions, the wild, small life), `src/app` (the warded-brass UI shell, settings,
minimap, pack, item cards, sound, title, debug menu), `src/setting/classic` (the land, creatures, camps, items,
magic, dungeon lore), `tools/` (test runner, guards, budgets, duplicate finders, release, packs, headless shots), the
AssetGenerator submodule, Actors and Conversations as packages.

**Left behind:** `src/talk`, `src/vgm`, `src/render/folk`, people, routines, town life, town fights, ship folk,
township, visitors, the evening loop, standing, guilds, trade, shops, asks, events, festivities, situations, the talk,
trade, lessons, journal and VGM windows, and the simulations that played MasterWorld's loop. The setting contract
lost names, talk, routines, the director, standing, shops, guilds, travel, voyages, sights, situations, events,
festivities, asks, twists, regions and noticing.

**Gate 0:** Adventron 0.001 plays at arndrosemeier.github.io/Adventron/: the land, a goblin camp in sight of the start
to fight, no people anywhere; `npm test` and the guard are green.

## Phase 1: the bounded land

| Step | What | Done when |
| --- | --- | --- |
| 1a | The basin (A10): about 8 by 8 km, mountains on three sides and the sea on the fourth, made by shaping the existing terrain fields, not a new generator | Every straight walk from the start ends at sea or a cliff no walker climbs; a test walks 16 bearings |
| 1b | Sealed passes (two or three: a landslide, a fortified gate, snow) and a harbour, as places in the layout | Each is in the layout with its seal, and drawn |
| 1c | The sea pushes back: rising waves and a current far out | A swimmer heading out is carried back before the edge of the drawn sea |
| 1d | The whole layout laid out once from the seed: the start town by a river, two or three villages and farmsteads, roads between them, buildings from `@futuremagic/settlement` (houses locked) | The same seed gives the same layout, byte for byte, on the main thread and in a worker |
| 1e | Danger by distance and depth: camps placed across the basin, levels 1 to 20 rising towards the mountains and the far coast, roads as safer lanes | A test samples the basin: camp levels rise with distance; no camp's aggro reaches a road |
| 1f | Saves of the hero and the camps (what is dead, what was searched) | Leave and come back: the world is as it was |
| 1g | The WebGL 2 texture-unit check back in CI | Every material kind warmed on WebGL 2 in headless Chromium, none above 16 textures |

**Gate 1:** Arnd walks to the edges: every direction ends at a barrier that looks like land; the same seed gives the
same land.

## Phase 2: one person

The first NPC, the smith, built to the plan's highest standard (A11). The NPC core, the body and the tagged things
are written as engine-neutral `@futuremagic/*` packages in AssetGenerator, with Adventron as their first user; only
setting data (people, trades, words) stays here.

| Step | What | Done when |
| --- | --- | --- |
| 2a | `Controls`: one interface the player's input and an NPC's mind both write to | The hero walks and fights through it; nothing else moves the hero |
| 2b | Tagged things: every object in the ground truth carries tags (where it stands, who may use it and how, owner, words); the smithy dressed with them | The forge offers work to a smith and the bench a rest, read from tags alone |
| 2c | Perception and beliefs: an NPC knows only what it saw, heard or was told, with source and time (on Conversations' evidence and testimony) | Test: no NPC acts on what it could not know |
| 2d | Memory, relationships, traits and mood | A trait visibly changes something within about 30 s; memories fade on a seeded clock |
| 2e | Needs, goals (utility) and plans (HTN); a day at activity places; the reaction layer that interrupts it and resumes | The smith's day runs: work, meals, the inn, rest; rain or a fight nearby interrupts and he resumes |
| 2f | The body: motion matching (from Daniel Holden's open code, A14) with foot locking, gaze, prop handling; asking Actors early for the starts, stops, pivots and turns it lacks | Followed for a day, no foot slides and no pose snaps |
| 2g | Detail by distance: near, middle, far and outside tiers | The follow test: the smith watched all day ends in the same state as one simulated out of sight |

**Gate 2:** Arnd follows the smith through a whole day and nothing gives the machinery away.

## Phase 3: a town

| Step | What | Done when |
| --- | --- | --- |
| 3a | The inn as the first real interior, laid out by hand and dressed in layers of tagged things | Mugs stay where drinkers left them until someone clears them |
| 3b | The innkeeper and the notice board: word gathers at the inn, notices are real things with an author and a date | A notice is posted by an NPC, read by others, and taken down when the matter is settled |
| 3c | 40 to 60 hand-made people of the start town (A13), each with their own writing, barks and animations; everyone else in every settlement made from its houses, trades and the seed to the same standard (src/people/cast.ts) | Variety counts hold, for hand-made and made people alike: no two alike in look, day and voice |
| 3d | Talk: barks by rules (@futuremagic/barks), NPCs talking among themselves, guided talk with the player through Conversations, the local chat transcript (A8, A12; src/people/talk, src/app/voices.ts) | Every line in character; a test scans for game-mechanic words |
| 3e | Word spreading by who meets whom; travel to the villages and to and from the outside (A5) | News of an event reaches the far village late, and sometimes wrong |

**Gate 3:** the start town reads as lived in under Arnd's watching; a trouble of one of its people (someone dear taken, a debt, a feud) can grow into something they set out to do, by itself, from their needs, beliefs and nature. No such story is scripted; the smith's daughter was only an example.

## Phase 4: adventurers and parties

| Step | What | Done when |
| --- | --- | --- |
| 4a | Physics-driven bodies (XPBD, CPU first, a GPU backend tested to agree): hits, stumbles, falls | A struck NPC staggers and catches itself; a falling one shields the head |
| 4b | The adventurer occupation (fewer than 10, A3): taking it up and giving it up | Over a seeded month, people start and stop adventuring for reasons that show |
| 4c | Parties with the player and among NPCs, joining and leaving for their own reasons (A7) | An NPC leaves a party for a wound, a quarrel or word from home |
| 4d | NPCs acting on their own troubles; the combat log | Any NPC with a trouble of their own (seeded in a test: someone they love taken, a threat to their trade) weighs it under the player's rules: asks around, seeks help, may take up arms or join a party, and can be talked out of it; different natures choose differently, and none of it is a script |

**Gate 4:** an NPC asks Arnd for help in their own words, joins, fights alongside him, and leaves for a reason of
their own.

## Phase 5: monsters that act

| Step | What | Done when |
| --- | --- | --- |
| 5a | The active layer: raids, captives, stolen herds, ambushes on roads, new camps | Each is a real state of the world, made by the monsters' own rules |

Started 2026-12-02 for the first minutes of play: raids and captives (src/people/raids.ts: goblins and bandits carry someone off by night from the houses nearest their camp and hold them there until freed or, days later, they get away; raids of the days before the game are its past), what the town knows of the land (src/people/lore.ts: where foes keep), and the hero getting one held out and their house repaying it. Stolen herds, ambushes and new camps are still to come.
| 5b | NPCs seeing, reporting and reacting; permanent death and its aftermath (mourning, inheritance, an empty smithy) | A raid happens without the player, and the town hears of it, mourns, and someone sets out |

**Gate 5:** a raid happens without the player, and the town hears of it, mourns, and someone sets out.

## Open questions carried

- The player's own death: respawn as in MasterWorld (phase 0 keeps MasterWorld's wake at half health at the start), or something with more weight now that NPC death is permanent. To settle before phase 4.
- How NPCs judge and describe strength in words without naming mechanics. Settled 2026-12-03: telling of a camp, they size it up for the hero as they see them (camp level and size against the hero's), in three moments: a few they could see off (`foesFew`), too many for one (`foesMany`), keep away (`foesDeadly`).
- Actors clips for motion matching (starts, stops, pivots, turns in place): to ask for at the start of phase 2.
