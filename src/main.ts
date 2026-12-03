/**
 * Adventron's game, phase 0 (docs/design/implementation-plan.md): the land of MasterWorld laid out once from the seed,
 * the hero on it, and the layout's first monster camp to fight. No people live here yet: every person in Adventron is
 * built new (plan A1, A11), from phase 2 on.
 *
 * Started by boot.ts once the title shows; the world is built once the title's choice fixes its seed. The land is laid
 * out in the world worker and settled here and in the other workers alike (world/land.ts), drawn round the camera,
 * and the frame loop runs the hero, the camp and the sky.
 */
// First: every three.js matrix made from here on keeps its numbers unboxed (render/typedMatrices.ts).
import { fetchFrom } from './world/fetchFrom';
import { wildsNear } from './world/wilds';
import './render/typedMatrices';
import type { Object3D } from 'three/webgpu';
import { GraphicsUnavailable } from '@futuremagic/stage';
import { deriveSeed, parseSeed } from '@futuremagic/core';
import type { LoadingScreen } from './app/loading';
import { params } from './app/params';
import { DebugMenu } from './app/debugMenu';
import { HITCHES, watchHitches } from './app/hitchLog';
import { Menu, type MenuHost } from './app/menu';
import { Player } from './app/player';
import type { SettingsStore } from './app/settings';
import { yawTowards, type WalkWorld } from './game/walker';
import { Trunks } from './world/trunks';
import { UNDER_LENS, updateVeil } from './render/underwater';
import { Rocks } from './world/rocks';
import { RockView } from './render/rocks/RockView';
import { HeroView } from './render/hero/HeroView';
import { routePackImages } from './render/packImages';
import { createView } from './render/view';
import { ORIGIN } from './render/origin';
import { TerrainView } from './render/terrain/TerrainView';
import { BUNDLES } from './render/bundles';
import { ROOT_LEVEL, chunkSize } from './render/terrain/lod';
import { VolumeView } from './render/terrain/VolumeView';
import { TerrainJobs, WorldJobs, createTerrainPool, createTexturePool, layLand } from './workers/pool';
import { WaterView } from './render/water/WaterView';
import { FloraView } from './render/flora/FloraView';
import { GrassView } from './render/grass/GrassView';
import { useWaterEnvironment } from './render/materials/water';
import { loadGroundTextures, loadTownTextures } from './render/terrain/groundTextures';
import { useTownTextures } from './render/materials/townGround';
import { ROAD } from './render/materials/roads';
import { FollowedMask } from './render/followedMask';
import { Settlements } from './app/settlements';
import { Portals } from './app/portals';
import { PortalView } from './render/portal/PortalView';
import { PortalStoneUse } from './app/portalStoneUse';
import { CrossingFx } from './app/spellFx/crossingFx';
import { cleanStoneSave, imprintSpawn } from './game/portalStone';
import { PeopleNear } from './app/peopleNear';
import { Companions } from './app/companions';
import { FarmAnimals } from './app/farmAnimals';
import { StockView } from './render/livestock/StockView';
import { PoultryView } from './render/livestock/PoultryView';
import { PeopleBodies } from './render/people/PeopleBodies';
import { roomCeiling, roomClearance, roomFloor, stallsOf, type Furnished } from './world/furnish';
import { WINDOWS } from './render/materials/building';
import { ThingsView } from './render/things/ThingsView';
import { WaresView, type WaresShown } from './render/things/WaresView';
import { dayOf, leftShare, wareOf, waresOut } from './people/stalls';
import { bodiesScene } from './app/bodiesScene';
import { SAVE_SLOT, newGameId, saveLabel, savedGame, writeSave } from './app/gameSave';
import { PeopleKeeper, readPeople } from './app/peopleSave';

/** Living foes this near one held at a camp (m) keep the hero from getting them out. */
const GUARDED = 16;
/** How clear of tables, benches and walls a `room=` start stands (m). */
const ROOM_START_CLEAR = 0.45;
/** Seconds of play between saves. */
const SAVE_EVERY = 20;
/** The wares on a stall are drawn while the camera is this near it (m). */
const WARES_SEEN = 70;
/** Real seconds between writes of the people's minds (packing a big town's takes a few hundred ms; also on leaving). */
const PEOPLE_EVERY = 300;
/** A fall that takes this share of the hero's health or more is said ("You land hard."). */
const HARD_FALL = 0.15;
import { useGroundTextures } from './render/materials';
import { settingById } from './setting/index';
import { abilityOf, validateSetting } from './setting/contract';
import { WEATHER_KINDS, Weather, type WeatherKind } from './world/weather';
import { WeatherView } from './render/weather/WeatherView';
import { onKeyDown } from './input/keys';
import { openLand } from './world/land';
import type { CampSite, PassSite } from './world/layout';
import { adoptTiles, tracedTiles } from './world/hydro';
import { DrawnGround, drawnSource } from './world/drawnGround';
import { Notes } from './app/notes';
import { CON_CSS, FightHud } from './app/fightHud';
import { stepEncounters, type FightCue, type FightHost } from './app/encounter';
import { Fallen } from './app/fallen';
import { combatLine } from './app/combatLog';
import { Camps } from './app/camps';
import { CampSites } from './app/campSites';
import { CaptiveProps } from './render/captives';
import type { Land } from './sim/wild';
import { Character, CLIMB_COST, fallHurt } from './game/character';
import { coinText, findDef, uniqueItem, type Item } from './game/items';
import { mendAll, takeRoom } from './game/upkeep';
import { inLava, lavaBurn } from './game/heat';
import { Breath } from './game/breath';
import { BreathHud } from './app/breathHud';
import { ActionBarUi } from './app/actionBarUi';
import { AbilityBook } from './app/abilityBook';
import { PackUi } from './app/packUi';
import { POTION, REST } from './game/actionBar';
import { Rest, type RestWatch } from './game/rest';
import { Alone, blowOf, Recipes, type RecipeEvent } from './game/recipe';
import { SpellView } from './app/spellView';
import { CHEER, DRINK, LevelWatch } from './app/levelUp';
import { Minimap, type SkyGlyph } from './app/minimap';
import { MapUi } from './app/mapUi';
import { townPlaces } from './world/places';
import { heroStart } from './world/town';
import { woodsOf } from './world/flora';
import { SoundDirector } from './app/soundDirector';
import { Speech } from './app/speech';
import { cap, fill, listOf } from './game/words';
import { NameTags } from './app/nameTags';
import { overHead } from './people/overHead';
import { LocalChat } from './app/chat';
import { Voices } from './app/voices';
import { StallWindow } from './app/stallWindow';
import type { Sound } from './app/sound';
import type { Title } from './app/title/title';
import { PEOPLES } from './app/title/lines';
import { ROOM_DAY } from './render/sky';
import { mover } from './render/moverShadow';
import { Journal, campLabel } from './game/journal';
import { JournalBook } from './app/journalBook';
import { KeyStrip } from './app/keyStrip';
import { foundNear } from './app/nearby';
import { searchLine, noticeText } from './game/lookAround';
import { clickLine } from './app/clickLook';
import { onClick } from './input/keys';
import { keyLabel } from './input/controls';

declare global {
  interface Window {
    /** Set when the first frame after loading is drawn (the screenshot tool waits for it). */
    __mwReady?: boolean;
  }
}

/** Metres past the start's land (3 × 3 root chunks) whose river and brook tiles are traced for every worker at once. */
const TILE_PAD = 1000;

/** What the first, small script (boot.ts) made before the game's code arrived. */
export interface Boot {
  readonly settings: SettingsStore;
  readonly sound: Sound;
  readonly title: Title | null;
  readonly loading: LoadingScreen | Title;
  /** Filled in here once the menu exists (the title's Settings and What's new open it). */
  readonly menus: { menu: Menu | null };
}

/** The weather a new game without the title opens in (the title draws its own). */
const START_WEATHER: WeatherKind = 'fair';
/** How far the third-person camera keeps from a wall (m). */
const CAMERA_CLEAR = 0.35;

export async function start(b: Boot): Promise<void> {
  const { settings, sound, title, loading } = b;
  const boot = settings.start;
  routePackImages();
  const canvas = document.createElement('canvas');
  document.body.prepend(canvas);
  // The world's seed, named in a failure (set once known).
  let failSeed = '';
  try {
    // The world is built once, for the game chosen on the title (New game or Continue): never one first and the
    // saved one after. Both lands are laid out meanwhile, each in its own worker, so the choice finds its land ready.
    // (Without the title, a new game.)
    const saved = title ? savedGame() : null;
    const fresh = { seed: params.seed, setting: params.setting };
    const laying = new Map<string, ReturnType<typeof layLand>>();
    const layingFor = (w: { seed: string; setting: string }) => {
      const key = `${w.setting} ${w.seed}`;
      if (!laying.has(key)) laying.set(key, layLand(parseSeed(w.seed), w.setting));
      return laying.get(key)!;
    };
    if (saved) layingFor(saved);
    layingFor(fresh);
    if (title) {
      if (saved) title.offerContinue(saveLabel(saved));
      loading.done();
    }
    // What needs no world (the renderer, the ground's textures, the materials' shaders) starts at once, while the title
    // shows; the shaders build from the moment their parts exist, spread out like in play on the title (its menu stays
    // smooth) and at full speed once a game is chosen (docs/SHADERS.md rule 5: full speed behind the loading screen).
    BUNDLES.on = params.bundles;
    const view = await createView(canvas, { forceWebGL: boot.webgl, hour: title && !params.hourSet ? title.draw.hour : params.hour, dayMinutes: boot.dayMinutes, tone: params.tone, post: params.post, postSamples: params.postSamples, postFloatDepth: params.postFloatDepth, ao: params.ao, bloom: params.bloom, envGround: params.envGround });
    const painted = (async () => {
      const texPool = createTexturePool();
      useGroundTextures(await loadGroundTextures(texPool));
      // The buildings' and streets' layers (materials/townGround.ts), before the warm-up builds their shaders.
      useTownTextures(await loadTownTextures(texPool));
      texPool.dispose();
      console.info(`[load] ${(performance.now() / 1000).toFixed(1)} s: ground textures made`);
    })();
    const capShare = view.stage.cap.share;
    let building = false;
    const fullSpeed = () => { view.stage.cap.share = 1; view.stage.monitor.phase = 'warmup'; };
    // The kinds' shaders read the world too (the start town's masks, the sky's environment for the water): they build
    // once the world's first part is set (`worldSet`, below), and the ground's textures are made.
    let worldSet: () => void = () => {};
    const worldSetUp = new Promise<void>((r) => { worldSet = r; });
    const kindsWarm = Promise.all([painted, worldSetUp]).then(() => view.stage.warmUp()).then(() => { if (building) fullSpeed(); });
    // The menu (Settings, What's new) from the first, for the title too; it steers the world once that is built.
    const menuHost: MenuHost = { paused: () => {}, hour: 0 };
    const menu = new Menu(settings, menuHost);
    b.menus.menu = menu;
    const chosen = title ? await title.choice() : null;
    // The saved game this start loads (Continue): its world and where it was left (step 1f).
    const resume = chosen?.kind === 'continue' ? saved : null;
    const laid = layingFor(resume ?? fresh);
    for (const other of laying.values()) if (other !== laid) other.pool.dispose();
    // This game's id (the people saved beside it carry it), and those people as they were left (by settlement).
    const game = resume?.game ?? newGameId();
    const keptPeople = resume?.game ? await readPeople(SAVE_SLOT, resume.game) : null;
    // Where in the days the game was left: the save's clock, or later if a town's people were written after it.
    if (keptPeople) console.info(`[load] people as left: ${Object.entries(keptPeople).map(([id, t]) => `${id} at minute ${Math.round(t.t)}`).join(', ')}`);
    const keptClock = resume?.clock === undefined ? null : Math.max(resume.clock, ...Object.values(keptPeople ?? {}).map((t) => t.t));
    const setting = settingById(resume?.setting ?? params.setting);
    const errors = validateSetting(setting);
    if (errors.length) throw new Error(errors.join('; '));
    const seedText = resume?.seed ?? params.seed;
    const seed = parseSeed(seedText);
    // Every start opens a fresh world (params.seed): this line names it, so a problem world can be played again.
    console.info(`[seed] ${seedText} (again: ?seed=${encodeURIComponent(seedText)})`);
    failSeed = seedText;
    loading.set('Finding the start');
    // The land and its layout (A2): laid out once from the seed, in the world worker; settled here from that layout,
    // as every other worker settles it.
    // (With the river and lake tiles the worker traced on the way: taken here instead of traced again, seconds each.)
    const { given, tiles } = await laid.laid;
    adoptTiles(tiles);
    const { terrain, layout, home, basin, plans } = openLand(seed, setting, undefined, given);
    // The worker that laid the land out serves its jobs (it holds that land already).
    const worldPool = laid.pool;
    const camps = layout.filter((d): d is CampSite => d.kind === 'camp');
    const weather = new Weather(seed, setting.world.weather, (x, z) => terrain.skeleton.sample(x, z));
    const hour = keptClock !== null && !params.hourSet ? (keptClock % 1440) / 60 : title && !params.hourSet ? title.draw.hour : params.hour;
    if (params.weather) {
      if (!WEATHER_KINDS.includes(params.weather as WeatherKind)) throw new Error(`?weather=${params.weather}: one of ${WEATHER_KINDS.join(', ')}`);
      weather.order({ kind: params.weather as WeatherKind, from: -1e6, to: 1e6 });
    } else if (keptClock === null && (title || !resume)) {
      // A new game opens in the title's weather, or without a title in fair weather, into the first hour of play:
      // the same start whether the title was shown or not (P12).
      weather.order({ kind: title ? title.draw.weather : START_WEATHER, from: -1e6, to: hour + 1 });
    }

    building = true;
    fullSpeed();
    view.sky.hour = hour;
    if (params.shelter !== null && params.shelter >= 0) view.sky.shelterNight = params.shelter;
    if (params.roomDay) [ROOM_DAY.sun, ROOM_DAY.sky, ROOM_DAY.fill] = [params.roomDay[0] ?? ROOM_DAY.sun, params.roomDay[1] ?? ROOM_DAY.sky, params.roomDay[2] ?? ROOM_DAY.fill];
    view.sky.look = setting.look?.grade ?? [];
    if (keptClock !== null && !params.hourSet) view.sky.day = Math.floor(keptClock / 1440);
    let water: WaterView | null = null;
    // Tree trunks and rocks one walks round, asked ahead from the world workers around the hero.
    const trunks = new Trunks(terrain, (x0, z0, size, spacing) => jobs.flora(x0, z0, size, spacing));
    const rocks = new Rocks(terrain, (x0, z0, size) => jobs.rocks(x0, z0, size));
    // The ground as drawn near the camera: the hero and everything with feet stand on it.
    const drawn = new DrawnGround(drawnSource(terrain));
    // The camps' landmarks (set once the terrain workers run).
    let campSites: CampSites | null = null;
    // The settlements' buildings, drawn near the camera (set once the terrain workers run).
    let settlements: Settlements | null = null;
    // The living bodies of the camps: walked round, never through (set once they stand).
    let bodiesBlock: NonNullable<WalkWorld['bodies']> = () => false;
    const flow = { x: 0, z: 0 };
    let cameraSight = (x: number, y: number, z: number): number | null => terrain.rockSurface(x, y, z);
    let cameraRoom = (_x: number, _y: number, _z: number): { floor: number; ceiling: number } | null => null;
    const world: WalkWorld = {
      height: (x, z) => drawn.footing(x, z),
      floor: (x, z, y) => settlements?.floorAt(x, z, y) ?? null,
      rockSurface: (x, y, z) => terrain.rockSurface(x, y, z),
      // What the camera keeps clear of: rock, and the town's walls (it ended in the inn's wall, or out in the street).
      sightSurface: (x, y, z) => cameraSight(x, y, z),
      roomAt: (x, y, z) => cameraRoom(x, y, z),
      // The surface as drawn, waves and all: a swimmer rides the swell.
      waterLevel: (x, _y, z) => water?.surfaceAt(x, z) ?? null,
      // The sea far out carries a swimmer back to the land (A10).
      ...(basin ? { current: (x: number, z: number) => basin.current(x, z, flow) } : {}),
      // Rock faces with holds (D56).
      climbable: (x, z) => terrain.climbable(x, z),
      wall: (x, z, r, y) => trunks.blocks(x, z, r) || rocks.blocks(x, z, r, y) || !!campSites?.standsIn(x, z, r) || !!settlements?.standsAgainst(x, z, r, y, (fx, fz) => terrain.height(fx, fz)),
      bodies: (x, z, r, y, ax, az, bigger) => bodiesBlock(x, z, r, y, ax, az, bigger),
    };
    const player = new Player(view.camera, canvas, world, params.fly);
    // The places the map names (the inhabitants' homes first). A new hero starts on the market looking towards the first.
    const places = townPlaces(terrain.towns.map((t) => ({ id: t.decision.id, plan: t.plan })), setting.inhabitants ?? []);
    // A new hero stands a few steps out on the road from the market that leads towards the first home, looking down it.
    const firstHome = places.find((p) => p.kind === 'home') ?? null;
    const startTown = terrain.towns.find((t) => Math.hypot(t.plan.centre[0] - home.x, t.plan.centre[1] - home.z) < t.plan.radius);
    const begin = startTown ? heroStart(startTown.plan, firstHome) : { x: home.x, z: home.z, look: null };
    const startLook = begin.look ? [(-yawTowards(begin.look[0], begin.look[1]) * 180) / Math.PI, -6] : null;
    // `room=`: just inside a building of the start town (by kind or number), facing in from its door, 4 m in.
    const room = (() => {
      const plan = params.room ? plans.get(setting.inhabitants?.[0]?.home.town ?? '') : undefined;
      // (By kind: the start town's, else the nearest town's that has one, a village's inn in a world whose start town has none.)
      const near = params.room && !/^\d+$/.test(params.room) ? terrain.towns.map((t) => t.plan).filter((p) => p.buildings.some((x) => x.kind === params.room)).sort((p, q) => Math.hypot(p.centre[0] - home.x, p.centre[1] - home.z) - Math.hypot(q.centre[0] - home.x, q.centre[1] - home.z))[0] : undefined;
      const b = plan && (/^\d+$/.test(params.room!) ? plan.buildings[Number(params.room)] : (plan.buildings.find((x) => x.kind === params.room) ?? near?.buildings.find((x) => x.kind === params.room)));
      if (!b) return null;
      const dx = b.cx - b.door[0], dz = b.cz - b.door[1], d = Math.hypot(dx, dz) || 1;
      // (4 m in if the floor is clear there, else the nearest clear spot nearer the door or to the side: never in a
      // table, a bench or the hearth.)
      const town = terrain.towns.find((t) => t.near(b.cx, b.cz, 0));
      const spots = [4, 3.5, 3, 2.5, 2, 1.5, 1].flatMap((k) => [0, 0.8, -0.8, 1.6, -1.6].map((s) => [b.door[0] + (dx / d) * k - (dz / d) * s, b.door[1] + (dz / d) * k + (dx / d) * s] as [number, number]));
      const at = spots.find(([x, z]) => !town?.solid(x, z, ROOM_START_CLEAR)) ?? spots[0];
      return { at, look: [(-yawTowards(dx, dz) * 180) / Math.PI, -5] as [number, number] };
    })();
    player.goTo(params.pos ?? room?.at ?? (resume ? [resume.at[0], resume.at[1]] : [begin.x, begin.z]), params.look ?? room?.look ?? (resume ? [(-resume.at[2] * 180) / Math.PI, -10] : startLook));
    if (params.origin) ORIGIN.moveTo(view.camera.position.x, view.camera.position.z);
    let followOrigin = params.origin;
    // Dialogs (and the title) hold the game's keys and mouse while open.
    let open = 0;
    let sounds: SoundDirector | null = null;
    const paused = (on: boolean) => {
      const was = open;
      open = Math.max(0, open + (on ? 1 : -1));
      player.pause(open > 0);
      document.documentElement.classList.toggle('calm', settings.current.calm);
      if ((was > 0) !== (open > 0)) sounds?.dialogSound(open > 0, 'ui/open');
    };
    // The hero is in play (the title is behind them).
    let playing = !title;
    // The title (and its tunnel) holds the keys and the mouse until the game begins.
    if (title) paused(true);


    const wx = new WeatherView(weather, (x, z) => terrain.height(x, z), (x, z) => terrain.roofOver(x, z));
    const hours = () => view.sky.day * 24 + view.sky.hour;
    wx.apply(0, view.camera.position, hours(), view.sky);
    view.sky.update(0, view.camera);
    const compiling: Promise<unknown>[] = [kindsWarm];
    const compileEarly = (objs: readonly Object3D[]) => {
      for (const o of objs) compiling.push(view.stage.prepare(o).catch((e: unknown) => console.error('[load] an early compile failed', e)));
    };
    compileEarly([wx.precip]);
    loading.set('Filling the seas');
    useWaterEnvironment(view.sky.envTexture);
    const jobs = new WorldJobs(worldPool, seed, setting.id);
    const terrainPool = createTerrainPool(params.workers);
    // The rivers' and brooks' tiles this thread traced: each worker opens the land on them instead of tracing them again.
    void terrainPool.broadcast({ kind: 'land', given, seed, setting: setting.id }).catch(() => {});
    void terrainPool.broadcast({ kind: 'tiles', tiles: tracedTiles(terrain.skeleton), seed, setting: setting.id }).catch(() => {});
    const terrainJobs = new TerrainJobs(terrainPool, seed, setting.id);
    // The settlements (step 1d): their masks before the warm-up builds the terrain shader, which samples them.
    settlements = new Settlements(view.stage, terrain, terrainJobs);
    settlements.useMasks();
    // The people of every settlement (plan 2e, 3c): their day kept to the sky's clock, the same whether anyone watches or not.
    const peopleTown = setting.inhabitants?.length ? terrain.town(setting.inhabitants[0].home.town) : undefined;
    /** The settlement whose ground (x, z) is on, if any. */
    const townAt = (x: number, z: number) => terrain.towns.find((t) => t.near(x, z, 0));
    // (Their feet on the town's floors and steps where there are any, else on the ground; never through a house's wall,
    // only in at its door.)
    const people = new PeopleBodies(view.stage, view.renderer, seed, (x, z) => townAt(x, z)?.stand(x, z) ?? terrain.ground.deck(x, z) ?? terrain.height(x, z), (x, z, r) => !!townAt(x, z)?.solid(x, z, r));
    // Everyone who lives in each: the hand-made people and those made from the other houses, worked out only near the
    // hero (app/peopleNear.ts).
    const residents = setting.cast || setting.inhabitants?.length ? new PeopleNear(seed, terrain.towns, setting, {
      rain: (x, z, t) => weather.state(x, z, t / 60).rain,
      light: (t) => Math.max(0, Math.sin(((t / 60) % 24 - 6) / 12 * Math.PI)),
      height: (x, z) => terrain.height(x, z),
      whereFrom: fetchFrom(terrain),
      camps: wildsNear(layout, setting.camps, setting.growth),
    }, params.bodies ? null : people, () => performance.now(), keptPeople, layout) : null;
    const captiveProps = new CaptiveProps(view.stage, (x, z) => terrain.height(x, z));
    let sinceHeld = Infinity;
    // The day so far of those near the hero laid out while loading, not over the first frames.
    await residents?.settleSoon(player.walker.pos.x, player.walker.pos.z, hours() * 60);
    // The inn's taproom (plan 3a): each of its things drawn by its own model, as the people's day leaves them.
    const things = setting.inn ? new ThingsView(view.stage, setting.inn) : null;
    void things?.load().catch((e: unknown) => console.error('[load] the props failed', e));
    /** The open building of a town near whose walls (x, z) is inside, if any. */
    const houseAt = (x: number, z: number): Furnished | null => {
      for (const town of terrain.towns) {
        if (Math.hypot(town.plan.centre[0] - x, town.plan.centre[1] - z) > 500) continue;
        const h = town.openHouseAt(x, z);
        if (h) return h;
      }
      return null;
    };
    const inRoom = (x: number, z: number): boolean => houseAt(x, z) !== null;
    // In a room the camera stays inside its walls (its doorway shut too), under its ceiling and out of its chimney
    // breast, short of them by CAMERA_CLEAR; out of doors it keeps out of the houses' walls below their eaves.
    /** The room the hero stands in (not on its threshold, in the thickness of its doorway): the camera keeps to it. */
    const heroRoom = (): Furnished | null => {
      const p = player.walker.pos, h = houseAt(p.x, p.z);
      return h && roomClearance(h, p.x, p.y + 1, p.z, p.y) > 0.05 ? h : null;
    };
    cameraSight = (x, y, z) => {
      const p = player.walker.pos, h = heroRoom();
      if (h) {
        const m = roomClearance(h, x, y, z, p.y);
        if (m < CAMERA_CLEAR) return m;
      } else if (y < terrain.roofOver(x, z) + CAMERA_CLEAR && settlements?.standsAgainst(x, z, 0.05)) return 0;
      return terrain.rockSurface(x, y, z);
    };
    cameraRoom = (x, y, z) => {
      const h = heroRoom();
      return h ? { floor: roomFloor(h, y), ceiling: roomCeiling(h, y, x, z) } : null;
    };
    // The wares on the market's stalls, as each stall has them now (render/things/WaresView.ts).
    const waresView = setting.market ? new WaresView(view.stage) : null;
    const drawWaresNear = (x: number, z: number) => {
      if (!waresView || !setting.market) return;
      const list: WaresShown[] = [];
      for (const town of terrain.towns) {
        const soc = Math.hypot(town.plan.centre[0] - x, town.plan.centre[1] - z) > 500 ? null : residents?.societyOf(town);
        if (!soc) continue;
        const out = waresOut(soc.now);
        for (const st of soc.things.find({ area: stallsOf(town.decision.id) })) {
          const ware = wareOf(setting.market, st), fixture = town.plan.fixtures.find((f) => f.id === st.state.fixture);
          if (!ware || !fixture || Math.hypot(st.x - x, st.z - z) > WARES_SEEN) continue;
          list.push({ id: st.id, fixture, look: ware.look, left: out ? leftShare(st, ware, dayOf(soc.now)) : 0, stallFloor: (fx, fz) => town.fixtureGround(fx, fz, (hx, hz) => terrain.height(hx, hz)) });
        }
      }
      waresView.lay(list);
    };
    const drawThings = (x: number, z: number, dt: number, hero: { x: number; y: number; z: number }) => {
      drawWaresNear(x, z);
      if (!things) return;
      const fires: { x: number; y: number; z: number }[] = [];
      for (const town of terrain.towns) {
        const [tx, tz] = town.plan.centre;
        if (Math.hypot(tx - x, tz - z) > 500) continue;
        const f = town.furnished(), held = residents?.societyOf(town)?.things ?? f.things;
        things.dressRooms(held, f.open.values(), x, z);
        fires.push(...things.firesNear(held, f.open.values(), x, z));
      }
      // The fires light their rooms (and the lit doorways the night); in a room, one light is a soft fill from the eye's side.
      view.warm.lightFires(fires, WINDOWS.glow.value);
      view.warm.shine(view.camera.position, WINDOWS.glow.value, WINDOWS.share.value, dt, inRoom(x, z) ? hero : null);
      // What someone dropped in the streets, where it lies.
      const s = residents?.societyNow;
      if (s) things.dressStreets(s.things, s.lying, x, z);
    };
    // The roads' mask round the camera (world/roads.ts roadMask, baked in the world worker): the terrain shader draws them from it.
    const roadMask = new FollowedMask(ROAD.mask, (x0, z0, side, res) => jobs.roadMask(x0, z0, side, res), ROAD.mask.side / 2 - 300, 16);
    const ground = new TerrainView(view.stage, terrainJobs, (x, z) => terrain.height(x, z));
    const rootSide = chunkSize(ROOT_LEVEL), cam = view.camera.position;
    const rx = Math.floor(cam.x / rootSide), rz = Math.floor(cam.z / rootSide);
    const tilesShared = terrainJobs.shareTiles(terrain.hydro, (rx - 1) * rootSide - TILE_PAD, (rz - 1) * rootSide - TILE_PAD, (rx + 2) * rootSide + TILE_PAD, (rz + 2) * rootSide + TILE_PAD)
      .catch((e: unknown) => console.error('[load] tracing the tiles failed', e));
    void Promise.all([painted, tilesShared]).then(() => ground.prefetch(view.camera));
    campSites = new CampSites(view.stage, terrain, camps, (j) => terrainJobs.site(j), layout.filter((p): p is PassSite => p.kind === 'pass'));
    const sea = new WaterView(seed, (x0, z0, side, res) => terrainJobs.water(x0, z0, side, res));
    if (basin) sea.useBasin(basin);
    water = sea;
    compileEarly([sea.mesh]);
    const seas = sea.prime(view.camera.position, 1);
    loading.set('Dressing the hero');
    worldSet();
    // Born to the people picked on the title's card (or to the save's people); otherwise one drawn from the seed.
    const race = resume ? resume.race : PEOPLES.find((p) => chosen?.kind === 'new' && p.id === chosen.people)?.race;
    const hero = await HeroView.load(view.stage, view.renderer, setting.hero, null, seed, race);
    await seas;
    await painted;
    const wideSeas = sea.prime(view.camera.position);
    player.resettle();
    title?.beat(0);
    player.walker.height = hero.height;
    hero.onLook(() => { player.walker.height = hero.height; });
    player.hero = hero;
    // The hero's sheet (level, abilities, health, gear, purse) and what they hold.
    const character = new Character(setting, resume?.hero);
    player.walker.tire = (dt, effort) => {
      character.stamina = Math.max(0, character.stamina - dt * (CLIMB_COST.hang + (CLIMB_COST.move - CLIMB_COST.hang) * effort));
      return character.stamina > 0;
    };
    const armHero = () => hero.arm(character.worn.main?.def ?? null, character.worn.off?.def ?? null);
    armHero();
    compileEarly([hero.object]);
    // The farms' animals (app/farmAnimals.ts): cattle in every settlement's paddocks, hens in its yards; bodies for the nearest.
    loading.set('Turning out the herds');
    const animalGround = (x: number, z: number) => terrain.height(x, z);
    const stock = params.stock > 0 ? await StockView.pool(view.renderer, setting.world.livestock, params.stock, animalGround).catch((e: unknown) => { console.error('[load] the herds failed', e); return null; }) : null;
    const henView = params.hens > 0 && setting.world.poultry ? await PoultryView.pool(params.hens, Math.max(1, Math.round(params.hens / 5)), animalGround).catch((e: unknown) => { console.error('[load] the hens failed', e); return null; }) : null;
    if (stock) compileEarly(stock.toWarm());
    if (henView) compileEarly(henView.toWarm());
    const farmAnimals = new FarmAnimals(seed, terrain.towns, setting.world.poultry, stock, henView);

    loading.set('Growing the woods');
    const flora = new FloraView(view.stage, jobs, view.sun, { leafDepth: params.leafDepth, shadows: params.treeShadows });
    if (boot.trees) await flora.placeStart(view.camera.position);
    const rockView = new RockView(view.stage, jobs, view.sun);
    await rockView.placeStart(view.camera.position);
    const grass = boot.grass ? new GrassView(jobs) : null;
    await grass?.sow(view.camera.position);
    sea.update(0, view.camera.position, view.sky.light, view.sky.gain);
    const rock = Promise.all([new VolumeView(view.stage, terrainJobs).raise(), rockView.raise()]);
    const landReady = ground.ready(view.camera);
    const roadsReady = roadMask.start(view.camera.position);
    loading.set('Preparing shaders');
    compileEarly(grass ? [grass.group] : []);
    await Promise.all(compiling);
    await Promise.all([...(grass ? [grass.group] : []), hero.object, wx.precip].map((o) => view.stage.prepare(o)));
    const shown = () => { view.stage.cap.share = capShare; view.stage.monitor.phase = 'run'; };
    loading.set('Raising the land');
    await Promise.all([wideSeas, landReady, rock, roadsReady]);
    await view.stage.add(view.sky.dome);
    await view.stage.add(sea.mesh);
    if (grass) await view.stage.add(grass.group);
    await view.stage.add(mover(hero.object));
    await view.stage.add(wx.precip);
    await stock?.turnOut(view.stage);
    await henView?.letOut(view.stage);
    if (params.bodies && peopleTown) bodiesScene(peopleTown, people, params.bodies, seed, (x, z) => terrain.height(x, z), (x, z, yaw) => player.goTo([x, z], [(-yaw * 180) / Math.PI, -8]), params.round);
    // Spells are built once the game is playable, within the shader budget: until then a spell is reckoned but not drawn.
    const spellView = new SpellView(setting);
    // Portals (app/portals.ts): openings joining two places, walked through and looked through; the land is the one realm.
    const portalView = new PortalView(view);
    await view.stage.add(portalView.group);
    // The light on the hero passing through an opening (drawn with the spells' bits).
    const crossingFx = new CrossingFx(seed);
    const portals = new Portals({
      player, view: portalView, hero: hero.object, lamp: view.lantern,
      realm: () => 'land',
      crossed: () => {},
      passed: (n, at) => { crossingFx.flare(n); sounds?.crossing(n, [at.x, at.y + 1, at.z]); },
      showRealm: () => () => {},
      world: (realm) => (realm === 'land' ? world : null),
    });
    view.slot = () => portals.hooks(view.camera.position);
    // The hero's hands raised (a spell gathering, the portal stone held up), thrown out (let go) or lowered, for `dur` s.
    const castHands = (what: 'charge' | 'release' | 'stop', dur: number): void => {
      const h = player.hero;
      if (h) player.stance = { ...player.stance, action: what === 'stop' ? undefined : { id: what === 'charge' ? 'spell_charge' : 'spell_release', t0: h.clock, dur } };
    };
    // The spot the game began on: the portal stone's first home (a way back when lost).
    const spawn = { x: begin.x, y: player.walker.support(begin.x, begin.z, 1e5), z: begin.z, yaw: player.walker.yaw };
    let saveSoon = (): void => {};
    // The portal stone (game/portalStone.ts): held up from the pack, its glyphs mark home and open a portal back to it.
    const stoneUse = new PortalStoneUse({
      stage: view.stage, camera: view.camera, canvas, player, portals,
      probe: {
        standFloor: (x, z, near) => player.walker.support(x, z, near),
        blocksAt: (x, z, r, y) => world.wall!(x, z, r, y),
        rockGapAt: (x, y, z) => world.rockSurface(x, y, z),
        wetAt: (x, y, z) => world.waterLevel(x, y, z),
      },
      realm: () => 'land',
      ready: async (realm) => realm === 'land',
      playing: () => open === 0 && playing,
      sound: (what, at) => {
        if (what === 'raise') sounds?.spell('gather', 'shade', at);
        else if (what === 'beam') sounds?.spell('loose', 'radiance', at);
        else if (what === 'open') sounds?.spell('hit', 'shade', at);
        else if (what === 'close') sounds?.spell('loose', 'shade', at);
        else sounds?.spell('hit', 'flame', at);
      },
      gesture: (what) => castHands(what === 'raise' ? 'charge' : 'release', what === 'raise' ? 0.9 : 0.8),
      changed: () => saveSoon(),
    }, imprintSpawn(cleanStoneSave(resume?.stone), spawn));
    await stoneUse.addToStage();
    spellView.also = (b, dt) => {
      stoneUse.stoneLight(b, dt);
      const f = player.walker.pos;
      crossingFx.glow(b, dt, [f.x, f.y, f.z]);
    };
    if (params.portal) {
      // `portal`: an opening 6 m ahead, joined to one 30 m to the right, turned a quarter.
      const w = player.walker.pos, yaw = player.walker.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const ax = w.x + fx * 6, az = w.z + fz * 6, bx = w.x - fz * 30, bz = w.z + fx * 30;
      portals.openPortal({ id: 'test', shape: { halfWidth: 1.3, height: 2.8 }, a: { realm: 'land', frame: { x: ax, y: terrain.height(ax, az), z: az, yaw } }, b: { realm: 'land', frame: { x: bx, y: terrain.height(bx, bz), z: bz, yaw: yaw + Math.PI / 2 } } });
    }

    const notes = new Notes();
    const fightHud = new FightHud(setting, () => settings.current.bindings);
    const speech = new Speech(view.camera);
    // A speaker behind a house's wall, a rock or a trunk is not seen, nor are their words (what only stops the feet, a
    // fence, a camp's low wall, a stall or a table, is seen over).
    speech.solid = (x, y, z, r) => trunks.blocks(x, z, r) || rocks.blocks(x, z, r, y) || !!settlements?.wallsAt(x, z, r, y);
    // The local chat (A8) and the town heard in it (plan 3d): barks, people's talk, the hero's talks.
    let voices: Voices | null = null;
    const chat = new LocalChat({ paused: (on) => paused(on), typed: (text) => voices?.typed(text) });
    voices = residents && setting.talk ? new Voices(residents, setting.talk, seed, speech, chat, () => player.walker.pos, (on, at, others, who) => {
      player.frameTalk(on, at?.x, at?.z, others);
      people.talkWith = on && at && who ? { id: who, x: at.x, z: at.z } : null;
    }, {
      // One held at a camp is got out only once its takers there are dealt with (plan 5a).
      guarded: (x, z) => campLand.foesNear(x, z, GUARDED),
      // A house repaying the hero with coin: into the purse, with the coins' sound and a note of how much.
      given: (coins, from) => { character.coins += coins; fightCue({ kind: 'paid', coins }); notes.say(`${from} gave you ${coinText(coins)}.`, 4); },
      heroLevel: () => character.level,
    }) : null;
    // The journal (J): what the hero comes to know, kept with the game.
    const journal = new Journal(resume?.journal);
    const nameOfPerson = (id: string) => residents?.societyNow?.residents.get(id)?.def ?? null;
    const noteDown = (e: Parameters<Journal['write']>[0]) => {
      if (!journal.write(e)) return;
      sounds?.noted();
      saveSoon();
    };
    /** Where the hero meets someone, for the journal: by the nearest house everyone knows. */
    const metWhere = () => {
      const w = player.walker.pos;
      let best: { label: string; d: number } | null = null;
      for (const p of places) { const d = Math.hypot(p.x - w.x, p.z - w.z); if (d < 35 && (!best || d < best.d)) best = { label: p.label, d }; }
      return best ? `Met by ${best.label}` : 'Met in the street';
    };
    // One got free by the hero: a deed, counted once for each one freed (D58).
    if (voices) voices.freed = (who) => {
      if (character.earned.has(`freed:${who}`)) return;
      character.earn(`freed:${who}`, 'help');
      chat.fought({ text: `${nameOfPerson(who)?.name ?? who} is free (${setting.growth.deeds.help} experience).`, kind: 'end' });
    };
    if (voices) voices.noted = (n) => {
      const def = nameOfPerson(n.who), who = def?.name ?? n.who, t = Math.round(hours() * 60);
      if (n.kind === 'met') {
        noteDown({ kind: 'met', who, ...(def?.known ? { about: cap(def.known) } : {}), text: metWhere(), t });
        // A talk begun: no foe fighting the hero, the weapon goes down for it.
        leading()?.standDown();
      }
      else if (n.kind === 'heard') noteDown({ kind: 'heard', who, text: n.text, ...(n.asked ? { about: n.asked } : {}), ...(n.marks ? { marks: n.marks.map((m) => ({ x: m.x, z: m.z, label: campLabel(m) })) } : {}), t });
      else noteDown({ kind: 'promised', who, about: n.said, text: n.text, t });
    };
    // The talk's view sees both talkers past what hides one from sight, as the words do.
    player.heroCam.solid = speech.solid;
    // `talk=brannoc&topics=1,3`: start in a talk with that person (for screenshots).
    let staging = params.talk;
    // What the fights ask of the game.
    // Every cue of a fight: heard (the sounds), and written down in the combat log beside the chat.
    const fightCue = (c: FightCue): void => {
      sounds?.cue(c);
      if (c.kind === 'battle') chat.battle(c.on);
      // Struck in the middle of a talk: the talk is over (the number keys are the belt's again).
      if (c.kind === 'hurt' || (c.kind === 'battle' && c.on)) voices?.breakOff();
      const line = combatLine(c, (id) => setting.abilities.find((a) => a.id === id)?.name);
      if (line) chat.fought(line);
    };
    const fightHost: FightHost = {
      get bindings() { return settings.current.bindings; },
      get blocked() { return open > 0; },
      // Fallen (Arnd, 1 Dec: found and nursed back): someone out with the hero, else someone of the nearest settlement,
      // finds them and brings them in; they come to hours later in that house, the finder by them. Nobody: where the road began.
      wake: () => {
        character.health = Math.max(1, Math.round(character.maxHealth * 0.5));
        // Whoever fought them gives them up: they are carried off, hours pass.
        for (const e of encounters()) e.heroGone();
        const n = residents?.nurseHero(player.walker.pos.x, player.walker.pos.z, hours() * 60) ?? null;
        if (!n) {
          player.teleport(begin.x, undefined, begin.z, player.walker.yaw);
          return 'You come to where your road began, aching.';
        }
        view.sky.day = Math.floor(n.t / 1440);
        view.sky.hour = (n.t % 1440) / 60;
        // (Facing back to the doorway, where the one who brought them in stands by.)
        player.teleport(n.x, n.y, n.z, yawTowards(-Math.sin(n.yaw), -Math.cos(n.yaw)));
        return `You come to under a roof, aching and bound up. ${n.who} is by you.`;
      },
      // Fallen: the hero goes down where they stand, arms up by the head; woken elsewhere, they are up at once.
      still: (on) => { paused(on); player.hero?.lieDown(on); },
      armed: armHero,
      slain: () => {},
      say: (text, at) => speech.say(text, at),
    };
    const fallen = new Fallen(fightHost, fightHud, notes, fightCue);
    // A room at an inn, mending at the smith's (game/upkeep.ts): had of their keepers in a talk, typed or picked.
    if (voices) {
      const up = setting.upkeep, price = (n: number) => coinText(n);
      const worth = (it: Item) => findDef(setting.items, it.def)?.value ?? 0;
      voices.deals = {
        roomTopic: fill(up.words.roomTopic, { price: price(up.room) }),
        mendTopic: up.words.repairTopic,
        supper: () => fill(up.words.supper, { price: price(up.room) }),
        room: (town, building) => {
          if (character.coins < up.room) return { text: fill(up.words.roomTooDear, { price: price(up.room) }) };
          return {
            text: fill(up.words.roomGiven, { price: price(up.room) }),
            then: () => {
              const night = takeRoom(character, hours(), { town, building }, up);
              if (!night) return;
              sounds?.coins();
              // Lying down a while, then the morning: the town's people go on through the night to it.
              fightHost.still(true);
              setTimeout(() => {
                view.sky.day = Math.floor(night.wake / 24);
                view.sky.hour = night.wake - view.sky.day * 24;
                fightHost.still(false);
                notes.say(up.words.slept, 6);
              }, 1800);
            },
          };
        },
        mend: () => {
          const done = mendAll(character, worth, up);
          if (!done.mended.length && !done.left.length) return up.words.nothingToMend;
          if (done.mended.length) { sounds?.rang(); armHero(); }
          const said = done.mended.length ? fill(up.words.mended, { items: listOf(done.mended.map((i) => i.name)), price: price(done.spent) }) : '';
          return [said, done.left.length ? fill(up.words.mendTooDear, { left: listOf(done.left.map((i) => i.name.toLowerCase())) }) : ''].filter(Boolean).join(' ');
        },
      };
    }
    // The land the camps' foes stand on.
    const footing = drawn.footing.bind(drawn), campFooting = (x: number, z: number) => terrain.ground.standOn(x, z, footing);
    const campGround: Land = {
      height: campFooting,
      underfoot: (x, z) => terrain.ground.underfoot(x, z),
      surface: (x, z) => sea.surfaceAt(x, z),
      // Trunks only near the hero (farther off they would be placed on the spot, a cell at a time).
      blocked: (x, z, r) => !!campSites?.standsIn(x, z, r) || !!settlements?.standsAgainst(x, z, r) || (Math.hypot(x - player.walker.pos.x, z - player.walker.pos.z) < 60 && trunks.blocks(x, z, r)),
    };
    const campLand = new Camps({
      stage: view.stage, renderer: view.renderer, camera: view.camera, canvas, player, notes, setting, character, seed, hud: fightHud, fight: fightHost,
      cue: fightCue,
      out: () => !player.offFoot,
      // Seen far off by day, near by night.
      light: () => (view.sky.hour > 6 && view.sky.hour < 19.5 ? 40 : 14),
    }, campGround, camps, resume?.camps);
    // Those out with the hero fight beside them (sim/allies.ts), drawn as themselves.
    const companions = residents ? new Companions(campGround, setting, seed, residents, params.bodies ? null : people, () => ({ x: player.walker.pos.x, y: player.walker.pos.y, z: player.walker.pos.z, alive: character.alive }), () => hours() * 60, fightCue) : undefined;
    // The game is saved now and then while it is played, and when the page is left (step 1f).
    const saveNow = () => {
      if (!playing || !character.alive) return;
      const w = player.walker;
      writeSave({ seed: seedText, setting: setting.id, game, clock: hours() * 60, at: [w.pos.x, w.pos.z, w.yaw], hero: character.save(), race: hero.look.race, camps: campLand.toSave(), stone: stoneUse.stoneSave(), journal: journal.asSaved() });
    };
    // The people's minds and days (app/peopleSave.ts): less often, and when the page is left.
    const keeper = new PeopleKeeper(SAVE_SLOT, game);
    const savePeople = (): Promise<boolean> => {
      if (!playing || !character.alive || !residents) return Promise.resolve(false);
      return keeper.keepTowns(residents.keptTowns()).catch((e: unknown) => { console.error('[save] the people were not kept', e); return false; });
    };
    saveSoon = saveNow;
    let sinceSave = 0;
    let sincePeople = 0;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveNow(); void savePeople(); } });
    window.addEventListener('pagehide', () => { saveNow(); void savePeople(); });
    const encounters = () => campLand.encounters;
    // (Foes and wardens in a fight; the people drawn whole: the hero walks round them, not through them.)
    bodiesBlock = (x, z, r, y, ax, az, bigger) => encounters().some((e) => e.pressedBy(x, z, r, y, ax, az, bigger)) || (!bigger && !params.bodies && people.pressesInto(x, z, r, y, ax, az));
    const leading = () => encounters().find((e) => e.leading) ?? null;
    // Names over everyone near (people by name, and what they do when the hero has dealings with it; creatures in their con).
    const nameTags = new NameTags(view.camera, speech);
    nameTags.solid = speech.solid;
    // (The storey the eye is on is the hero's: a camera up under the taproom's beams is not upstairs. Flying, the camera's own.)
    player.heroCam.floors = nameTags.floors = speech.floors = (ax, ay, az, bx, by, bz) => {
      const h = player.walker.pos;
      return !!settlements?.floorBetween(...(player.flying ? [ax, ay, az] as const : [h.x, h.y + 1, h.z] as const), bx, by, bz);
    };
    if (residents) nameTags.add((x, z, r, out) => residents.drawnAround(x, z, r, (of, def, adventures) => {
      const o = overHead(def, adventures, setting.cast?.overHead);
      out.push({ key: `p:${def.id}`, text: o.name, ...(o.what ? { what: o.what } : {}), kind: 'person', where: () => of.drawnAt(def.id), top: 1.75 });
    }));
    nameTags.add((x, z, r, out) => { for (const e of encounters()) e.creaturesNear(x, z, r, (c, top, con, where) => out.push({ key: `c:${c.def.id}:${c.id}:${e.arena.id ?? ''}`, text: cap(c.def.name), kind: 'creature', colour: CON_CSS[con], where, top })); });
    settings.watch((st) => { nameTags.on = st.names; });
    const inFight = () => encounters().some((e) => e.pressure.fighting > 0);

    // Out of a fight the hero's own spells still work (healing, wards): the recipe runner with nobody else about.
    const alone = new Recipes(character, new Alone(character, () => player.walker.pos), setting.effects ?? [], deriveSeed(seed, 'alone'));
    const aloneCues: RecipeEvent[] = [];
    spellView.handOf = (out) => player.hero?.handAt('l', out) ?? null;
    spellView.listener = {
      hands: castHands,
      sound: (what, motif, at) => sounds?.spell(what, motif, at),
    };
    const rest = new Rest(character);
    const restWatch = (): RestWatch => ({
      moving: player.walker.gait !== 'idle',
      fighting: inFight(),
      afoot: !player.riding && !player.offFoot && !player.hideHero && player.walker.mode === 'ground',
    });
    /** An ability from the action bar: resting, the fight's, the hero's own out of a fight, the potion. A line why not, or null. */
    const useAbility = (id: string): string | null => {
      if (id === REST) return rest.toggle(restWatch());
      if (id !== POTION) rest.stand();
      const e = leading();
      const a = abilityOf(setting, id), spell = !!a && !blowOf(a);
      if (e) return e.use(id);
      if (a && spell) return alone.begin(a, null, player.walker.pos);
      if (id !== POTION) return 'There is nothing here to fight.';
      const r = character.remedy;
      if (r && character.consume(r) > 0) fightHud.healed();
      return r ? null : 'You have nothing to drink.';
    };
    const actionBar = new ActionBarUi(character, setting, {
      get bindings() { return settings.current.bindings; },
      get blocked() { return open > 0; },
      trigger: (id) => player.controls.ask({ kind: 'ability', id }),
      state: (id) => {
        const f = leading()?.fighting ?? null;
        if (id === POTION) { const n = character.remedies.length; return { left: 0, total: 0, dim: n === 0, on: false, count: n }; }
        if (id === REST) return { left: 0, total: 0, dim: false, on: rest.sitting };
        const a = abilityOf(setting, id);
        if (!a) return { left: 0, total: 0, dim: true, on: false };
        if (!f) return { left: alone.cooling(id), total: a.cooldown, dim: !!blowOf(a) || character.mana < (a.cost?.mana ?? 0), on: alone.casting?.def === a };
        return { left: f.recipes.cooling(id), total: a.cooldown, dim: character.stamina < (a.cost?.stamina ?? 0) || character.mana < (a.cost?.mana ?? 0), on: (!!blowOf(a)?.again && f.attacking) || f.recipes.casting?.def === a };
      },
      arranged: () => { book.redraw(); },
    });
    const levelWatch = new LevelWatch(character.level);
    const book = new AbilityBook(character, setting, actionBar, { paused, get bindings() { return settings.current.bindings; } });
    new PackUi(character, setting, {
      paused,
      get bindings() { return settings.current.bindings; },
      changed: () => { armHero(); actionBar.draw(); book.redraw(); },
      drank: (n) => { if (n > 0) fightHud.healed(); },
      raised: () => stoneUse.holdUp(),
      learnt: () => {
        const h = player.hero;
        if (h && !player.stance.action) player.stance = { ...player.stance, action: { ...DRINK, t0: h.clock } };
        spellView.learnt(DRINK.dur * 0.6);
        sounds?.learnt();
        book.redraw();
      },
      readOut: (why, id) => {
        const a = abilityOf(setting, id);
        notes.say(why ?? `You read it through, and ${a?.name ?? id} is yours. The page crumbles to dust.`, 7);
        if (!why) { actionBar.draw(); book.redraw(); }
      },
    });
    // A market stall's counter (app/stallWindow.ts), opened from a talk with one keeping their stall.
    if (setting.market && voices) {
      const market = setting.market;
      const counter = new StallWindow(character, setting, market, {
        paused,
        get bindings() { return settings.current.bindings; },
        say: (keeper, text) => voices?.keeperSays(keeper, text),
        coins: () => sounds?.coins(),
        changed: () => { actionBar.draw(); saveSoon(); },
      });
      voices.dealing = {
        ask: market.words.ask,
        open: (person, s) => {
          const stall = s.stallOf(person), ware = s.dealsIn(person);
          if (stall && ware) counter.serve({ keeper: person, name: s.residents.get(person)?.def.name ?? person, ware, things: s.things, stall, day: () => s.day });
        },
      };
    }
    // The map (M): the whole land, its roads and towns, the places in them and the hero.
    const map = new MapUi(() => terrain.towns.map((t) => t.plan), {
      paused,
      get bindings() { return settings.current.bindings; },
      height: (x, z) => terrain.height(x, z),
      // The land's own water (rivers, lakes, brooks, the sea), everywhere.
      water: (x, z) => terrain.ground.swimDepth(x, z),
      woods: woodsOf(terrain),
      heroAt: () => ({ x: player.walker.pos.x, z: player.walker.pos.z, yaw: player.walker.yaw }),
      // The houses everyone knows, and the camps the hero was told of.
      signs: () => [...places, ...journal.places.map((m, i) => ({ id: `heard:${i}`, x: m.x, z: m.z, label: m.label, kind: 'heard' as const }))],
      roadLines: () => terrain.roads.roads,
      bridges: () => terrain.bridges.list,
    });
    const journalBook = new JournalBook(journal, { paused, get bindings() { return settings.current.bindings; } });
    // The keys taught for the first minutes, and whom the talk key would greet.
    const keyStrip = new KeyStrip(canvas, () => settings.current.bindings);
    // A click on the world out of a fight: who or what it was.
    onClick(canvas, (x, y) => {
      if (open > 0 || !playing || inFight() || player.flying) return;
      const r = canvas.getBoundingClientRect(), b = settings.current.bindings;
      const line = clickLine({
        camera: view.camera, towns: terrain.towns, talkNear: 4, talkKey: keyLabel(b.talk[0] || b.talk[1]),
        ground: (gx, gz) => terrain.height(gx, gz),
        heroAt: () => player.walker.pos,
        people: (hx, hz, rr) => {
          const out: { name: string; what?: string; at: { x: number; y: number; z: number } }[] = [];
          residents?.drawnAround(hx, hz, rr, (of, def, adventures) => {
            const at = of.drawnAt(def.id), o = overHead(def, adventures, setting.cast?.overHead);
            if (at) out.push({ name: o.name, ...(o.what ? { what: o.what } : {}), at });
          });
          return out;
        },
      }, x - r.left, y - r.top, r.width, r.height);
      if (line) notes.say(line, 3.5);
    });
    // The minimap: the land round the hero on the map's own parchment, turning with the camera; the homes of the
    // people one can meet, and the camps the hero was told of, ride its rim as studs while they lie beyond it.
    const minimap = new Minimap((c, x, z, across) => map.paintAround(c, x, z, across));
    const homes = places.filter((p) => p.kind === 'home');
    let studs: { id: string; x: number; z: number }[] = homes, studsFor = -1;
    const skyGlyph = (): SkyGlyph => {
      const w = wx.shown;
      return w.rain > 0.1 ? (w.snow > 0.5 ? 'snow' : 'rain') : w.cover > 0.6 ? 'cloud' : 'clear';
    };
    const breath = new Breath(), breathHud = new BreathHud();
    let drownClock = 0, burnClock = 0;

    // The trees' shaders are built in the Stage's frame slots, so the loop must run meanwhile; loading ends once they stand.
    loading.set('Planting the trees');
    let planted = false;
    const trees = boot.trees ? flora.plant() : Promise.resolve();
    const planting = trees.catch((e: unknown) => console.error('[load] trees failed', e)).then(() => { planted = true; });
    const hud = document.getElementById('hud');
    let showHud = params.hud;
    const pixels = view.renderer.getPixelRatio();
    let scale = 1;
    settings.watch((s) => {
      const c = player.heroCam;
      c.keys.bindings = s.bindings;
      c.mouseSpeed = s.mouseSpeed;
      c.invertMouse = s.invertMouse;
      if (view.camera.fov !== s.fov) { view.camera.fov = s.fov; view.camera.updateProjectionMatrix(); }
      if (scale !== s.renderScale) { scale = s.renderScale; view.renderer.setPixelRatio(pixels * scale); }
      if (params.dayMinutes === null) view.sky.dayMinutes = s.dayLength;
      showHud = params.hud || s.hud;
      if (hud) hud.style.display = showHud ? '' : 'none';
    });
    sounds = new SoundDirector({
      engine: sound.engine, seed, camera: view.camera, walker: player.walker, terrain, town: () => null,
      water: (x, z) => sea.waterAt(x, z),
      waterLevel: (x, y, z) => world.waterLevel(x, y, z),
      weather: () => wx.shown,
      hour: () => view.sky.hour,
      flash: () => ({ light: view.sky.flash, bearing: view.sky.flashBearing }),
      cave: () => null,
      where: () => ({ place: 'land', room: null }),
      inFlight: () => player.offFoot,
      aboard: () => false,
      horses: () => [],
      riding: () => null,
      threat: () => (inFight() ? 'fight' : null),
      // Silent until the world is playable.
      titleHolds: () => !!title?.holding || !window.__mwReady,
    });
    new DebugMenu({
      paused,
      get freeCamera() { return player.flying; },
      set freeCamera(on) { flyKey = true; player.flying = on; },
      goTo: (pos, look) => player.goTo(pos, look),
      get hour() { return view.sky.hour; },
      set hour(h) { view.sky.hour = h; },
      get dayMinutes() { return view.sky.dayMinutes; },
      set dayMinutes(m) { view.sky.dayMinutes = m; },
      get hud() { return showHud; },
      set hud(on) { settings.set({ hud: on }); showHud = on; if (hud) hud.style.display = on ? '' : 'none'; },
      weatherKinds: WEATHER_KINDS,
      weather: (kind) => {
        weather.cancel(hours());
        if (kind) weather.order({ kind: kind as WeatherKind, from: hours(), to: hours() + 6, ramp: 0.05 });
        return kind ? `${kind} for 6 game hours` : 'natural weather';
      },
      get viewParams() { return player.viewParams; },
      taught: setting.abilities.filter((a) => a.taught).map((a) => ({ id: a.id, name: a.name })),
      known: (id) => character.knows(id),
      learn: (id, on) => {
        const did = on ? character.learnToUse(id) : character.forget(id);
        actionBar.draw();
        book.redraw();
        return did ? (on ? 'learned: on the action bar' : 'forgotten') : (on ? 'known already' : 'not known');
      },
      legends: setting.items.uniques.map((u) => ({ id: u.id, name: u.name })),
      wearLegend: (id) => {
        const u = setting.items.uniques.find((x) => x.id === id);
        if (!u) return `no legend ${id}`;
        const it = uniqueItem(u);
        character.pack.push(it);
        character.equip(it);
        armHero();
        actionBar.draw();
        return `wearing ${u.name}`;
      },
      gainLevel: () => { const next = setting.growth.xp[character.level]; if (next === undefined) return 'at the top level'; character.gain(next - character.xp); return `level ${character.level}`; },
      places: [
        { label: 'Where the game begins', pos: [begin.x, begin.z] },
        ...camps.map((c) => ({ label: `The camp (${c.camp})`, pos: [c.x + 30, c.z + 30], look: [Math.atan2(30, 30) * 180 / Math.PI, -10] })),
      ],
      seed: seedText,
      game: {
        peopleNear: residents, saveNow: () => saveSoon(), keepPeople: () => savePeople(),
        player, view, hitches: HITCHES, origin: ORIGIN, notes, terrain, layout, home, sea, flora, grass, ground, settings, params, weather, wx, title, sound, character, fightHud, actionBar, alone, spellView, useAbility, trunks, rocks, rockView, setting, minimap, stone: stoneUse, portals, people, farmAnimals, stock, henView, nameTags,
        journal, companions, get camps() { return campLand; }, get campSites() { return campSites; }, get sounds() { return sounds; }, get voices() { return voices; },
        get followOrigin() { return followOrigin; }, set followOrigin(on) { followOrigin = on; },
        /** What near the hero is not drawn as itself yet (empty: everything is), for screenshots. */
        get undrawn() { return campLand.warming ? [`${campLand.warming} camps`] : []; },
      },
    });
    // The menu (made before the title's choice, so the title's Settings work at once) now steers this world.
    menuHost.paused = paused;
    Object.defineProperty(menuHost, 'hour', { get: () => view.sky.hour, set: (h: number) => { view.sky.hour = h; } });
    menu.nameWorld(seedText);
    // The free camera is a debug tool: its key (F) works only with `?fly` or once the debug menu has flown.
    let flyKey = params.fly;
    // F flies, X sits down to rest on the ground (the keys are in the settings).
    onKeyDown((e) => {
      if (e.repeat || open > 0) return;
      const keys = settings.current.bindings;
      if (keys.fly.includes(e.code) && (flyKey || player.flying)) player.flying = !player.flying;
      else if (keys.dive.includes(e.code) && playing && player.walker.mode === 'ground' && !player.flying) player.controls.ask({ kind: 'ability', id: REST });
      else if (keys.target.includes(e.code)) { e.preventDefault(); player.controls.ask({ kind: 'target' }); }
      else if (keys.search.includes(e.code)) player.controls.ask({ kind: 'search' });
      else if (keys.talk.includes(e.code) && playing) voices?.toggleTalk();
    });
    /** The search key where no fight has anything: what is within reach; a notice board's notices go into the journal. */
    const searchHere = (): string => {
      const w = player.walker.pos;
      const found = foundNear({ towns: terrain.towns, societyOf: (t) => residents?.societyOf(t) ?? null, notice: setting.inn?.notices?.notice ?? null }, w.x, w.y, w.z);
      if (found?.kind === 'board') for (const n of found.notices) noteDown({ kind: 'read', text: noticeText(n), t: Math.round(hours() * 60) });
      return searchLine(found);
    };
    /** The deeds the hero's controls asked for since the last frame (game/controls.ts), done; a line to say for each that cannot be. */
    const doDeeds = (): void => {
      for (const d of player.controls.take()) {
        const lead = leading();
        let said = d.kind === 'ability' ? useAbility(d.id) : (lead?.doDeed(d) ?? null);
        // A search with nothing of a fight's to search: what is within reach, said (never a dead key).
        if (d.kind === 'search' && !said && !lead?.kneeling) said = searchHere();
        if (said) notes.say(said, d.kind === 'search' ? 6 : 2.5);
      }
    };
    // `wild=camp`: standing a little off the first camp, looking at one of its foes.
    let lookCamp = params.wildAt === 'camp' && camps.length > 0;
    // `hens` or `cows` without a value: standing beside the nearest farmyard hen, or the nearest grazing beast.
    let lookFarm = params.henShot || params.cowShot;

    let last = performance.now();
    watchHitches(view.stage.monitor);
    const part = (label: string) => HITCHES.part(label);
    view.renderer.setAnimationLoop(() => {
      HITCHES.startFrame();
      part('title');
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000) / params.slow;
      title?.beat(dt);
      part('player');
      if (title?.holding) { player.standBy(dt); player.behindHero(); }
      else player.update(dt);
      // Through an opening: on out of the other; the camera stands on whichever side it trails on.
      if (!title?.holding) {
        const was = portals.passed;
        portals.walkThrough();
        if (portals.passed !== was) player.heroCam.trail(player.headPoint, 0);
        portals.placeCamera(view.camera, player.headPoint);
      }
      doDeeds();
      part('camps');
      const w = player.walker;
      campLand.near(w.pos.x, w.pos.z);
      campLand.keep(dt, w.pos);
      sinceSave += dt;
      if (sinceSave > SAVE_EVERY) { sinceSave = 0; saveNow(); }
      sincePeople += dt;
      if (sincePeople > PEOPLE_EVERY) { sincePeople = 0; void savePeople(); }
      campSites?.around(w.pos.x, w.pos.z);
      settlements.drawNear(view.camera.position);
      part('people');
      // (The crowd thinned to the nearest, seen from the eye: the hero's camera, or wherever one flies.)
      if (residents && !params.bodies) { people.heroStands(w.pos.x, w.pos.y, w.pos.z); people.seenFrom(dt, view.camera.position.x, view.camera.position.z, view.camera); }
      // (Flying, the settlements under the camera live, as the hero's do on foot.)
      residents?.update(dt, hours() * 60, view.sky.dayMinutes > 0 ? 24 / view.sky.dayMinutes : 0, { x: w.pos.x, y: w.pos.y, z: w.pos.z }, player.flying ? view.camera.position : w.pos);
      voices?.overhear(dt, hours() * 60, { x: w.pos.x, y: w.pos.y, z: w.pos.z }, w.yaw);
      // Those held at raiders' camps: their stake and their takers' fire, while near (plan 5a).
      if (residents && (sinceHeld += dt) > 0.5) { sinceHeld = 0; captiveProps.show(residents.held, w.pos.x, w.pos.z); }
      if (staging && voices?.stage(staging, params.topics, (x, y, z, yaw) => player.teleport(x, y, z, yaw))) staging = null;
      drawThings(view.camera.position.x, view.camera.position.z, dt, w.pos);
      part('farm animals');
      {
        // The cattle and the hens near the camera graze and peck whether drawn or not (hens are heard); they keep clear of
        // the hero on foot out of doors.
        const onFoot = !player.offFoot && !inRoom(w.pos.x, w.pos.z) ? { x: w.pos.x, z: w.pos.z } : null;
        farmAnimals.live(dt, hours(), view.camera.position, onFoot, true, sounds ? (e) => sounds?.hen(e) : undefined);
        if (lookFarm) {
          const a = farmAnimals.nearest(w.pos.x, w.pos.z, params.henShot);
          if (a) {
            // Standing a few metres off it, facing it.
            const back = params.henShot ? 3.2 : 7, ang = Math.atan2(w.pos.z - a.z, w.pos.x - a.x), x = a.x + Math.cos(ang) * back, z = a.z + Math.sin(ang) * back;
            player.teleport(x, undefined, z, Math.atan2(-(a.x - x), -(a.z - z)));
            lookFarm = false;
          }
        }
      }
      roadMask.follow(view.camera.position);
      if (lookCamp) {
        const seen = campLand.sight();
        if (seen) {
          lookCamp = false;
          const a = Math.atan2(w.pos.z - seen.z, w.pos.x - seen.x), x = seen.x + Math.cos(a) * 14, z = seen.z + Math.sin(a) * 14;
          player.teleport(x, undefined, z, Math.atan2(-(seen.x - x), -(seen.z - z)));
        }
      }
      part('encounters+spells');
      speech.hover(dt);
      nameTags.overHeads(dt);
      character.climbing = w.mode === 'climb';
      if (w.fell > 0) {
        const hurt = fallHurt(w.fell);
        w.fell = 0;
        if (hurt > 0 && character.alive) {
          character.health = Math.max(1, character.health - hurt);
          fightHud.hurt();
          // (Felt, not only seen as the vial drops: a fall that took much is said.)
          if (hurt >= character.maxHealth * HARD_FALL) notes.say(hurt >= character.maxHealth * 0.6 ? 'You land hard, and badly. Every bone aches.' : 'You land hard.', 3);
        }
      }
      const under = w.headUnder && !player.offFoot;
      const lost = breath.breathe(dt, under, character.gills, character.maxHealth, 1);
      w.surfacing = breath.gasping;
      if (lost > 0 && character.alive) {
        character.health = Math.max(1, character.health - lost);
        if ((drownClock -= dt) <= 0) { drownClock = 1; fightHud.hurt(); }
      }
      if (!player.offFoot && character.alive && inLava(w.pos.y, terrain.lavaAt(w.pos.x, w.pos.z))) {
        character.health = Math.max(1, character.health - lavaBurn(dt, true, character.maxHealth));
        if ((burnClock -= dt) <= 0) { burnClock = 0.5; fightHud.hurt(); }
      }
      breathHud.showBreath(breath.share, under, character.gills);
      stepEncounters(dt, encounters(), { allies: companions, hero: character, player, hud: fightHud, alone, notes, cues: aloneCues, fallen });
      const lead = leading();
      const h = player.hero, act = player.stance.action, acting = !!act && !!h && h.clock - act.t0 < act.dur;
      const cheer = levelWatch.see(character.level, !inFight() && w.mode === 'ground' && !acting);
      if (cheer) {
        spellView.levelUp();
        sounds?.chime();
        if (cheer.gesture && h) player.stance = { ...player.stance, action: { ...CHEER, t0: h.clock } };
      }
      stoneUse.stoneFrame(dt);
      spellView.bodyHeight = w.height;
      spellView.show(dt, lead ? lead.spellFrame() : { recipes: alone, offset: { x: 0, y: 0, z: 0 }, me: w.pos, yaw: w.yaw, cues: aloneCues.splice(0) });
      part('minimap');
      if (minimap.showWhile(!title?.holding && !!window.__mwReady)) {
        const look = player.flying ? player.fly.yaw : player.heroCam.yaw;
        if (studsFor !== journal.entries.length) { studsFor = journal.entries.length; studs = [...homes, ...journal.places.map((m) => ({ id: `heard:${Math.round(m.x)},${Math.round(m.z)}`, x: m.x, z: m.z }))]; }
        minimap.read({ x: w.pos.x, z: w.pos.z, look, yaw: w.yaw, hour: view.sky.hour, sky: skyGlyph(), marks: studs });
      }
      part('notes+rest+bar');
      sounds?.hearTick(dt);
      notes.update(dt);
      {
        const live = playing && open === 0 && !title?.holding && !!window.__mwReady && character.alive;
        // (In a fight, no offer to talk: the key would only be broken off by the next blow.)
        const who = live && !encounters().some((e) => e.delve.den.fighting.length > 0) ? voices?.talkable() : null;
        keyStrip.showFor(dt, live, who ? (residents?.societyNow?.residents.get(who)?.def.name ?? null) : null);
      }
      rest.watch(restWatch());
      player.resting = rest.sitting;
      actionBar.inPlay = playing && !title?.holding;
      actionBar.dark = !character.alive;
      actionBar.readSlots();
      part('origin+weather');
      if (followOrigin) ORIGIN.follow(view.camera.position.x, view.camera.position.z);
      const camAt = view.camera.position, surf = sea.surfaceAt(camAt.x, camAt.z), overSea = surf === null ? 10 : camAt.y - surf;
      view.sky.underwater = overSea < -UNDER_LENS;
      // In an open house's room (the inn, the smithy): the eye adapts to it, and at night to its lamps.
      view.sky.sheltered = params.shelter !== -1 && !player.flying && inRoom(camAt.x, camAt.z);
      updateVeil(view.camera, overSea, view.sky.underwater, view.sky.murk, dt);
      wx.apply(dt, view.camera.position, hours(), view.sky);
      if (player.hero) player.hero.rain = wx.shown.rain;
      part('sky');
      view.sky.update(dt, view.camera);
      part('sea');
      sea.update(dt, view.camera.position, view.sky.light, view.sky.gain);
      part('ground');
      ground.update(view.camera);
      view.sky.horizon.track(view.camera.position, view.sky.lightDirection, params.horizon ? terrainJobs : null);
      part('flora');
      if (boot.trees) flora.update(dt, view.camera);
      part('trunks+grass');
      trunks.around(w.pos.x, w.pos.z);
      rocks.around(w.pos.x, w.pos.z);
      rockView.tend(view.camera);
      grass?.tend(dt, view.camera);
      part('render');
      view.stage.frame();
      view.draw();
      part('hud+ready');
      if (hud && showHud) {
        const p = view.camera.position, t = ground.stats;
        hud.textContent = `${view.backend} · seed ${seedText} · ${(now - last).toFixed(1)} ms · ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)} · chunks ${t.shown} (+${t.building})${grass ? ` · ${grass.stats}` : ''}\n${wx.summary}\n${view.stage.hudLine()}\n${campLand.hudText} · ${campSites?.status ?? ''} · ${settlements.townsDrawn} · ${farmAnimals.tally}${residents ? `\n${residents.doings(player.walker.pos)}` : ''}${sounds ? `\n${sounds.summary}` : ''}`;
      }
      last = now;
      if (planted && !window.__mwReady) {
        window.__mwReady = true;
        shown();
        void spellView.enter(view.stage).catch((e: unknown) => console.error('[load] warming the spells failed', e));
        // Out of the tunnel's light into the game.
        if (title) title.worldReady(() => { playing = true; paused(false); });
        else loading.done();
        // `open=journal` or `open=map`: that window open at the start (for screenshots).
        if (params.open === 'journal') journalBook.setOpen(true);
        else if (params.open === 'map') map.setOpen(true);
      }
      HITCHES.endFrame();
    });
    await planting;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    loading.fail(err instanceof GraphicsUnavailable ? 'No graphics' : 'Could not start', failSeed ? `${detail} (seed ${failSeed})` : detail);
    throw err;
  }
}
