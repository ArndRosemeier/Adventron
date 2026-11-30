# Adventron: plan and architecture

Nov 30, 2026 · @Arnd

Adventron is a single-player fantasy RPG set in a small, bounded land whose people live their own lives in it. The player is one adventurer among them and is treated like any other. Its standard is NPCs of the highest quality, built from scratch on MasterWorld's land, rules and monsters.

## The pitch

The land does not revolve around the player. It is a fixed place with one ground truth that everyone shares, full of people with homes, trades, families, worries and plans. A few of them are adventurers by occupation, and any of them could become one. When the smith's daughter is taken by goblins, he looks for someone to help. If nobody will, he may take his old axe and go himself. If the player agrees to help, he may insist on coming along, and he can be talked out of it.

Nobody ever steps out of the world. People speak only as people in that land: they ask for help with the goblin ruin and never mention levels, quests or game mechanics. There are no player-like bots, no logging off and no global chat.

|  | MasterWorld | Adventron |
| --- | --- | --- |
| Who the world is for | One hero; the VGM builds and paces the world for them | Nobody in particular; a static world laid out once, shared by all |
| The land | Grows without limit as the hero walks | Bounded by sea and mountains; linked to an unseen outside world |
| People | Townsfolk with day plans, plus foes | Full NPCs who decide for themselves; adventurer is an occupation |
| Where things to do come from | The VGM places them | The world: people's own troubles and monsters' own actions |
| Companions | None that talk (D33) | Parties with NPCs, who are people in their own right |

## Decisions

All fifteen were settled with Arnd on 30 Nov 2026. They are numbered A1 and on, like MasterWorld's D-numbers.

| # | Decision |
| --- | --- |
| A1 | **Clean cut.** Adventron starts empty, with no NPC code at all. Only modules on an allowlist come over from MasterWorld, and a guard keeps the old NPC, talk and VGM code out (section 3) |
| A2 | **No VGM.** The world is static, laid out once from the seed, with one ground truth that everyone shares. It is dense with opportunities that come from the world itself |
| A3 | **One kind of person.** Adventurer is an occupation any NPC can take up, not a separate class. Fewer than 10 are adventurers at a time; most NPCs are not |
| A4 | **In-world only.** Adventurers are people of the land, not imitations of human players: no sessions, no logging off. The player is treated the same way |
| A5 | **People travel.** NPCs travel between places and to and from the outside world. Adventurers and merchants are the most common travellers |
| A6 | **Factions, no PvP in 1.0.** At first all ordinary NPCs share one faction. Later an NPC can belong to several at once |
| A7 | **Parties with NPCs.** NPCs ask for help and join in their own words, never out of character and never naming game mechanics |
| A8 | **Talk is procedural.** Chat has a local channel that transcribes what is said within earshot, where the player can type too, and a combat log. There are no global channels for now |
| A9 | **Setting:** start from MasterWorld's world (the Fading, the Wardens, its peoples) |
| A10 | **The first land** is about 8 by 8 km: a basin ringed by mountains on three sides and the sea on the fourth, levels 1 to 20, sealed passes and a harbour as doors for later |
| A11 | **Every NPC is built from the ground up** to the highest standard, after research; quality over quantity. Monsters may be simpler (section 6) |
| A12 | **No language models for now.** NPCs talk among themselves on their own, but conversations with the player are guided (topic choices, plus typed lines through Conversations' bounded parser), which also suits game flow |
| A13 | **Few, hand-made townsfolk:** about 40 to 60 in the start town, each with their own writing, barks and animations |
| A14 | **Motion matching**, built ourselves from Daniel Holden's open code, if we can pull it off |
| A15 | **No recorded playtests.** Arnd watches and gives feedback, and we iterate |

Also settled: bandits and the like are monsters, not NPCs. **NPC death is permanent;** an expensive resurrection may come after 1.0.

## What we bring over from MasterWorld

Adventron starts as an empty repository. Modules come over one at a time from an allowlist; anything not on it stays behind, so no old NPC code exists to be repaired (A1). MasterWorld (main at 3ba325c, 18 Nov 2026) has about 74,000 lines in `src` and builds in 12 s.

| Area | Brought over | Left behind |
| --- | --- | --- |
| `src/world` | Terrain, landforms, rivers, lakes, coast, caves, dungeons, town and building layout, roads, weather, regions | The VGM's decision log and frontier opening |
| `src/render` | Land, water, sky, trees, grass, rocks, buildings, creatures, wildlife, floating origin, shader policy | `folk` (how people are drawn and animated); rebuilt with the NPCs |
| `src/game` | Character, levels, abilities, tab combat, items and rarity, death | Anything that assumes one hero is served: the evening loop, visitor, bot, tasks and standing tied to the VGM |
| `src/sim` | Monsters only: creatures, aggro, camps and respawn, factions, nav | People, day plans, town life, town fights, ship folk |
| `src/talk`, `src/vgm` | Nothing | All of it |
| `src/app` | UI shell (warded brass), settings, map, minimap, pack and item cards, sound director, title, debug menu | Talk window, hails, journal of leads, guide, owner visits |
| `tools/`, CI, Pages | Test runner, guards, time budgets, duplicate finders, release and "What's new", headless screenshots | Simulations that play the old loop |
| Packages | `@futuremagic/*` (AssetGenerator submodule), `@actors/*`, Conversations (`solarpolis-dialogue`) | Nothing |

**The guard:** a test in `tools/guards` fails the build on any import of, or file copied from, MasterWorld's people, town life, routines, talk, persona, rumour, VGM or folk modules, and on their tell-tale names (`TownLife`, `routines`, `Director`). Each module brought over is read once for hooks into those systems, and the hooks are cut, not adapted.

Shared fixes: when both games need the same fix in a module, that module moves into an AssetGenerator package rather than being fixed twice. The Pages build needs the same `PRIVATE_ASSETS_TOKEN` secret as MasterWorld for the licensed animals.

## The world

The first land is a basin of about 8 by 8 km (A10), laid out once from the seed and then left alone: no system builds things around the player (A2). The barriers are real land, not invisible walls.

- **The sea:** a coast with cliffs, beaches and a harbour. Swimming far out brings rising waves and a current that pushes back.
- **The mountains:** peaks too sheer to climb, with two or three passes closed by a landslide, a fortified gate or snow. Each closed pass is a door for an expansion.
- **The unseen outside:** the harbour and the passes lead to a world beyond the map. Merchants, pilgrims, messengers and adventurers arrive through them and leave through them (A5), so the cast changes over time without the land growing. A ship arriving or a caravan at the pass gate is shown, not announced.
- **Inside:** one start town by a river, two or three villages and farmsteads, roads as the safer lanes, camps of monsters built round memorable structures, caves and dungeons. Danger grows with distance from the town and with depth, towards the mountains and the far coast, across levels 1 to 20.
- **Dense with opportunities, all from the world itself:** people's own troubles (a debt, a lost heirloom, a sick child, a feud, a missing daughter, a shop short of ore) and what monsters do by their own rules (a raid on a farm, a captive taken, a herd stolen, an ambush on the road). Each is a real state of the world that NPCs know about, talk about and may act on, whether or not the player ever does.
- **One ground truth:** where everything is, who owns what and what has happened is held once. What each person believes about it is separate and can be wrong (section 5).

**Buildings and detail** (Arnd, 30 Nov):

- **Game scale, not real scale.** Rooms, doors, stairs and ceilings are about 1.3 to 1.5 times real size, so a third-person camera, a party of five and a fight fit indoors. People and furniture keep their real size, so rooms read as roomy rather than toy-like. Buildings grow outside to match, since they open in place.
- **Ordinary houses stay locked at first;** people go in and out, and their insides come later. The inn is the first interior done properly.
- **The inn feels lived in.** Its layout is designed by hand, then dressed in layers of tagged things: the furniture, then what use leaves behind (mugs, a spill, a coat on a peg, the keeper's ledger and keys, a cat by the fire, worn floorboards in front of the bar). The props are real things in the simulation: mugs stay where drinkers left them until someone clears them.
- **A higher level of detail overall:** more props per place, more variety, more wear, with the density budget spent near the player. Most props come from AssetGenerator's Blender pipeline.

## NPCs

Every NPC is one kind of person: a full character under the same rules as the player, with a body, a home, a trade, people they care about and a mind of their own. The research (report: `/mnt/project-files/adventron/reports/Believable NPC behaviour.md`) gives one guiding lesson: players rarely notice a simple mind, but they do notice a contradiction. So we spend on consistency and on what can be seen.

**Adventuring is an occupation.** An adventurer is a person whose work is going out for coin, fame or a cause; fewer than 10 hold it at a time (A3). People take it up and give it up: a farmhand's son leaves to try it, a veteran settles down to run the inn. Anyone may act like an adventurer when their own life demands it: the smith whose daughter is taken first asks around, then may go himself, may join the player's party for it, and can be persuaded to stay home. The player is simply one more adventurer, known by what they have done.

**The layers that make a person:**

| Layer | What it does | Learned from |
| --- | --- | --- |
| Beliefs, not truth | Each NPC knows only what they saw, heard or were told, with source and time; what others say is testimony, never truth. Word spreads by who meets whom, and can be wrong or late | Conversations (Arnd's), Talk of the Town; KCD2's "psychic" guards as the failure |
| Memory and relationships | Memories that fade; liking, trust and respect towards each person, the player included; shown in greetings, prices, favours and who they turn to | Prom Week, RDR2 |
| Personality and mood | A few traits weight every choice; mood rises and fades and shows in posture, voice and choices. A trait stays only if it visibly changes something within about 30 seconds | The Sims, OCC/PAD models |
| Needs, goals and plans | Needs (food, rest, company, money, safety of loved ones) and goals scored by utility; multi-step plans for bigger aims (fetch ore from the next village, rescue a daughter, go adventuring) | Utility AI (Dave Mark), HTN planning (Guerrilla) |
| Days and places | A day of their own (work, meals, errands, the inn, rest) carried out at places that offer activities: the forge, the well, the bench by the door. A reaction layer interrupts it (danger, a crime seen, a greeting, rain, news) and the day resumes | Ultima VII, Gothic, RDR2, The Sims |
| Talk | Barks chosen by rules from what they believe and feel; NPCs talk to each other on their own; talk with the player is guided by topics, typed lines go through Conversations' bounded parser; every line in character (A7, A12) | Conversations, Valve's dynamic dialogue |
| Body | Motion matching with foot locking, eyes and head that look at what matters, people standing in conversation circles, hands on the tools they use, no two idles in step. On top, a physics-driven body: joints with limits and motors that pull towards the animated pose, and a simple nervous system that keeps balance when hit, staggers, catches itself, and shields the head when falling | Holden's motion matching, Kendon's F-formations, Unreal's animation budget |
| Things with tags | Every object in the ground truth carries tags: where it may stand, on and near what, who may use it and how (the forge offers work to a smith, the bench a rest), who owns it, and the words people use for it. One description drives placement, NPC activities and talk, so beliefs point at real things | Rockstar's tag-driven world building (as read from its patents), The Sims' smart objects |
| State shown on bodies | What a person did shows on them as cheap texture layers driven by the simulation: soot on the smith, wet clothes after rain, mud from the road, sweat after a fight, blood, a limp from a wound | Rockstar's sweat simulated and painted onto the skin |

**Built to be reused.** The NPC core, the body (motion matching, gaze, physics-driven reactions) and the tagged things are written as engine-neutral packages in AssetGenerator (`@futuremagic/*`), with Adventron as their first user, so later games get them whole (Arnd, 30 Nov). Only Adventron's setting data (its people, trades, words) stays in the Adventron repo.

**The inn is where word gathers** (Arnd, 30 Nov). Opportunities must not sit unfound in single heads, so the inn is the town's information hub, for the player and the NPC adventurers alike:

- **The innkeeper** hears the most, because travellers, carters and adventurers pass through and talk. What they know is still belief: it can be late or wrong, and it comes with its source ("a carter told me goblins were seen at the old mill").
- **A matchmaker, not a quest giver.** People in trouble go to the inn to find help, and the innkeeper points whoever asks for work to them ("go see the smith, it's about his girl"). The bargain itself is made with that person.
- **A notice board** with notices posted by NPCs themselves (a reward for a stolen herd, guards wanted for a caravan, a lost ring). Each is a real thing with an author and a date, read by NPC adventurers as by the player, and taken down when the matter is settled or someone takes it on. Shared notices lead to rivalry or to parties.
- **Everyone's morning stop.** NPC adventurers start their day at the inn (breakfast, a word with the innkeeper, a look at the board), so it is also where the player meets them and parties form. It stays a living tavern: no markers and no job menus.
- **Smaller hubs** in the villages: the headman, the temple or the mill, with less reach.

**Parties.** An NPC joins for their own reasons and leaves for them too: a wound, a quarrel over loot, a promise kept, word from home. Party talk is in character, and the party moves and fights as people who know each other.

**Death is permanent** for NPCs. A death is a real event: others hear of it, mourn, inherit, and the smithy may stand empty until someone takes it on.

Checks that keep it honest: a *follow test* (an NPC watched all day ends in the same state as one simulated out of sight), a check that nothing appears or vanishes in view, a test that no NPC acts on what they could not know, and variety counts so sameness cannot creep in. The last check is Arnd watching and saying what gave the machinery away (A15).

## Monsters

Monsters are a simpler bucket that keeps MasterWorld's creature code: beasts, goblins, the undead, giants, and also bandits and other hostile people, since players do not want to talk with those (settled 30 Nov). Inside the bucket there are layers of activity:

| Layer | Who | What they do |
| --- | --- | --- |
| Wild | Wolves, boar, deer, giant beasts | Roam a territory, graze or hunt, flee or fight, notice by sight and sound |
| Camp | Goblins in a ruin, the undead in a crypt | Hold posts round a memorable structure, aggro within a short radius, pull linked neighbours, respawn after a time as a visible arrival |
| Active | Bandits, raiders, goblin war bands | All of the above, plus acts on the world: raid a farm, take a captive, steal a herd, lay an ambush on a road, put up a new camp |

The active layer is where many opportunities come from (section 4): a raid is a real event that NPCs see, report and react to. Monsters belong to factions with fixed hostilities (MasterWorld's D65) and their danger is set by where they live, not by who comes.

## Architecture

The player and every NPC drive the same game through the same controls; only where the decisions come from differs. A mind never reads the world directly: it gets what its person notices, and writes intents to the same controls the keyboard writes to.

```
            the world (one ground truth)
                 |            ^
           perceives        acts on
                 v            |
   player:  eyes and ears  ->  keyboard and mouse  --\
                                                      >--  Controls  -->  the same game rules
   NPC:     what it notices -> its mind (intents)  --/
```

New code keeps MasterWorld's rule that world, simulation and setting code is pure (no three.js), so it runs in workers and tests:

- `src/people/` (pure): `beliefs` (on top of Conversations' evidence and testimony), `memory`, `relations`, `traits` and `mood`, `needs` and `goals` (utility scoring), `plans` (HTN), `days` (a person's day at places that offer activities), `reactions`, `occupations` (adventurer among them), `travel` (to and from the outside), `party`.
- `src/people/body/` (render side): motion matching, foot locking, gaze, conversation circles, prop handling, the animation time budget.
- `src/game/controls.ts`: one `Controls` interface; the player's input is one implementation, each NPC's mind another.
- `src/monsters/`: MasterWorld's creature code brought over, plus the active layer (raids, ambushes, new camps).
- `src/app/` additions: the local chat transcript with typing, the combat log, party frames.

Detail by distance. With about 100 to 150 people in the land and quality first, the near tier is generous:

| Tier | Who | How they are run |
| --- | --- | --- |
| Near | Within about 150 m of the player | Every frame: full body, gaze, talk, fights blow by blow |
| Middle | Within about 1 km | A few times a second on the nav graph; not drawn or drawn cheaply |
| Far | The rest of the land | Coarse steps along their day and plans; fights and journeys resolved by tables calibrated against the detailed simulation in tests |
| Outside | Travellers beyond the map | Only their journey's timing; they arrive with what they set out with |

Within the near tier, detail follows attention as well as distance: whoever is in view, near the centre of the screen or being talked to gets the most (full gaze, fine animation, physics reactions). People are promoted well before they could be seen, so nobody pops in. Determinism stays: every random number comes from a seed, so a day in a test replays exactly.

**CPU and GPU.** Body physics is GPU-ready from day one: a position-based solver (XPBD) over flat arrays, one interface with a CPU backend in a worker and a GPU backend, tested to agree, like AssetGenerator's volume mesher. The CPU path comes first and stays authoritative: about 500 rigid bodies near the player are cheap on the CPU, the ground truth needs results without readback delay, GPU numbers differ across vendors, and tests and the WebGL 2 fallback have no GPU compute. The GPU takes over where elements are many: cloth, hair, capes, crowds of fallen monsters, and possibly the motion-matching search.

## Conventions carried over

Adventron takes MasterWorld's working rules unless a line here says otherwise; they go into its `CLAUDE.md` on day one.

- **Push straight to main.** The version rises by 0.001 per commit on main (`tools/release/release.ts`, with a new `BASE`), and "What's new" lists the commit subjects. CI runs after the push; a red main is fixed first.
- **GitHub Pages from main:** playable at `arndrosemeier.github.io/Adventron/` after every push.
- **Design first:** this plan as `docs/design/adventron-plan.md` and an implementation plan with steps, done-checks and phase gates. Each commit names its step (`PLAN:`) and its duplicate check (`COPIES:`).
- **No `Math.random`;** everything from a seed.
- **Tests:** at most 5 s each and 70 s for `npm test`; longer simulations and browser checks are separate scripts of at most 5 min.
- **Shaders** follow MasterWorld's SHADERS.md (compile budget, floating origin).
- **Shader registry first** (Arnd, 30 Nov): before building any shader, check `docs/SHADER_REGISTRY.md` and adapt or parametrize an existing one; a new one gets a row saying why none fit. A guard fails on a shader the registry does not list.
- **Shared code from packages**, never copied: `@futuremagic/*`, `@actors/*`, Conversations.
- **Show, don't tell:** what can be drawn is drawn, including what NPCs do when the player is near (a smith quenching a blade, a party resting by a fire).
- **No out-of-character text** from any NPC, in speech, chat or barks (A7).
- **Free and open source, MIT.**

## Milestones

Six phases, each closed by a gate where Arnd looks and gives feedback. Quality over quantity: one convincing person comes before many.

| Phase | What gets built | Done when |
| --- | --- | --- |
| 0. Bootstrap | Empty repo, allowlisted modules brought over, the guard, version base, CI and Pages, `CLAUDE.md`, this plan and an implementation plan | Adventron 0.001 plays at the Pages address: the land, combat with a monster camp, no people anywhere; `npm test` and the guard are green |
| 1. The bounded land | Barrier ring, sealed passes, harbour, the whole land laid out once, start town and villages as buildings, danger by distance | Every direction ends at a barrier; the same seed gives the same land |
| 2. One person | The NPC core (beliefs, memory, relationships, traits and mood, needs, goals, plans, a day at activity places, reactions) and the body (motion matching, gaze, prop handling) for one townsperson, the smith, and the tagged things of his smithy | You can follow the smith through a whole day and nothing gives the machinery away; tests: the follow test, nothing known that was not perceived |
| 3. A town | 40 to 60 hand-made townsfolk, the inn, its keeper and the notice board first; talk among themselves, guided talk with the player, the local chat transcript, word spreading, travel to the villages and the outside | The start town reads as lived in under your watching; the smith's-daughter story can happen by itself |
| 4. Adventurers and parties | Physics-driven bodies for hits, stumbles and falls; the adventurer occupation, people taking it up and leaving it, parties with the player, NPCs acting on their own troubles, the combat log | An NPC asks you for help in their own words, joins, fights alongside you, and leaves for a reason of their own |
| 5. Monsters that act | The active layer: raids, captives, ambushes, new camps, and NPCs reacting to them | A raid happens without the player, and the town hears of it, mourns, and someone sets out |

After 1.0: multiple factions per person, an expensive resurrection, the first expansion through a pass or by ship.

## Still open

- **The player's own death:** respawn as in MasterWorld, or something with more weight now that NPC death is permanent?
- **Numbers in the interface:** levels and health bars stay for the player, but how do NPCs judge and describe strength in words ("a seasoned fighter") without naming mechanics?
- **Actors clips for motion matching:** starts, stops, pivots and turns in place are probably missing and need to be asked for early (A14).
- **Gaps in the research:** the key GDC talks (KCD, AC Unity, Hitman, Watch Dogs: Legion, motion matching) were found but not read, and there are no browser benchmarks for motion matching or for this kind of AI. Phase 2 measures them.
