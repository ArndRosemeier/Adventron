/**
 * The terrain surface: the skeleton's elevation plus local detail (the height field layer of 5.6). Pure,
 * deterministic, evaluated in workers for meshes and on the main thread for walking.
 */
import { Noise, deriveSeed, lerp, smin, smoothstep } from '@futuremagic/core';
import { SHORE, Skeleton, emptySample } from './skeleton';
import { BROOKS, HYDRO, Hydrology, emptyWater, inChannel, shapeByWater, type HydroOptions, type WaterHere } from './hydro';
import { campDefOf, type SettingModule } from '../setting/contract';
import { ArchField, BLEND } from './volumes';
import { type CampSite, type Placed, type Layout, type HoldSite, type RoadSite, type TownSite } from './layout';
import { holdBare, holdGround } from './hold';
import { clearingOf, type Clearing } from './dungeon/site';
import { campPiece } from './sites';
import { RUIN_OPEN, campRuin, onRuins, ruinReach, type CampRuin } from './campRuin';
import { RoadNet } from './roads';
import { Bridges, brookCuts, landBridges } from './bridges';
import { Ground } from './ground';
import type { Field, TownPlan } from '@futuremagic/settlement';
import { Town, TownGround } from './town';
import { Landforms, type Landform } from './landforms';
import type { Lake } from './lakes';
import type { Basin } from './basin';
import { Volcanoes, lavaIn, lowestCrest, nearVent, scorched, type Volcano } from './volcano';

/**
 * How far out from a town's middle the landforms are eased away (its farms and outlying houses stand on calm
 * ground; the planner places them before it knows of any landform), metres.
 */
/** How far (m) from a brook a dell keeps above its water (`Hydrology.brookFloor`). */
const DELL_REACH = 120;
/** Rings (times its half length) on which a dell's rim is looked at; how far (m) its pond keeps below it; least depth (m) it keeps. */
const POND_RIM = [1, 1.15, 1.4] as const;
const POND_FREEBOARD = 0.3;
const POND_MIN_DEPTH = 0.8;
/** From how far past a brook's edge (m) to how far the land's small shapes ease in beside it. */
const BROOK_CLEAR = [4, 40] as const;
const formsOut = (radius: number): number => radius * 2.5 + 130;
/** How far in from the basin's ring (m) a mesa wall stops offering holds: the ring's cliff and the rock near it are sheer. */
const RING_HOLDLESS = 400;

export class Terrain {
  readonly skeleton: Skeleton;
  private readonly detail: Noise;
  readonly hydro: Hydrology;
  /** The setting's biomes (skeleton samples index them). */
  readonly biomes: SettingModule['world']['biomes'];
  private readonly here: WaterHere = emptyWater();
  private readonly brook: WaterHere = emptyWater();
  private readonly wetProbe: WaterHere = emptyWater();
  /** The small shapes of the land (D55): knolls, dells, gullies … and the middle band of relief. */
  readonly landforms: Landforms;
  /** The active volcanoes of volcanic country (K7d). */
  readonly volcanoes: Volcanoes;

  /** `hydro`, `brooks`: tile sizes for drainage (tests use small tiles; null: no brooks). `basin`: the bounded land (plan A10; world/land.ts). */
  constructor(readonly seed: number, readonly setting: SettingModule, hydro: HydroOptions = HYDRO, brooks: HydroOptions | null = BROOKS, basin: Basin | null = null) {
    this.skeleton = new Skeleton(seed, setting.world, basin);
    this.detail = new Noise(deriveSeed(seed, 'terrain', 'detail'));
    this.hydro = new Hydrology(this.skeleton, hydro, brooks);
    this.biomes = setting.world.biomes;
    this.landforms = new Landforms(
      seed, setting.world, this.skeleton,
      (x, z) => this.hydro.riverAt(x, z, this.wetProbe).river || this.hydro.brookFloor(x, z, DELL_REACH) < Infinity,
      (x, z) => this.erodedLand(x, z),
    );
    this.volcanoes = new Volcanoes(seed, this.skeleton, (x, z) => this.hydro.riverAt(x, z, this.wetProbe).river || this.hydro.brookFloor(x, z, DELL_REACH) < Infinity);
  }

  /** The level a volcano's lava lake stands at (m; null: it holds none): under its rim's lowest crest, which a spilling lake brims. */
  private readonly lakeLevels = new WeakMap<Volcano, number | null>();
  lakeLevel(v: Volcano): number | null {
    if (v.state === 'steaming') return null;
    let y = this.lakeLevels.get(v);
    if (y === undefined) {
      const low = lowestCrest(v, (x, z) => this.height(x, z));
      y = low - (v.state === 'erupting' ? 0.35 : v.drop);
      if (y - this.height(v.x, v.z) < 3) y = null;
      this.lakeLevels.set(v, y);
    }
    return y;
  }

  /**
   * The height of the lava's surface at (x, z) when lava lies there (a volcano's lake, or a flow in its channel), else null
   * (the hero burns in it).
   */
  lavaAt(x: number, z: number): number | null {
    const v = this.volcanoes.holding(x, z);
    if (!v || v.state === 'steaming') return null;
    const ground = this.height(x, z), lake = this.lakeLevel(v), kind = lavaIn(v, x, z, ground, lake);
    return kind === 'lake' ? lake : kind === 'flow' ? ground + 0.3 : null;
  }

  /** Each pond's level as the land drawn round it holds it (NaN: it holds none), by dell. */
  private readonly pondLevels = new WeakMap<Landform, number>();

  /**
   * A dell pond's water level at (x, z), NaN where there is none. The pond was set on the land before towns, roads and
   * the water's banks shaped it; checked here against the land as drawn: where that rim lies lower, the pond sinks
   * below it, or holds no water at all (else it floats over the land with its edge hanging down to the ground).
   */
  pondAt(x: number, z: number): number {
    const f = this.landforms.pondOf(x, z);
    if (!f) return NaN;
    let level = this.pondLevels.get(f);
    if (level === undefined) {
      let rim = Infinity;
      for (const r of POND_RIM) for (let a = 0; a < 24; a++) rim = Math.min(rim, this.height(f.x + Math.cos((a * Math.PI) / 12) * f.L * r, f.z + Math.sin((a * Math.PI) / 12) * f.L * r));
      level = Math.min(f.pond, rim - POND_FREEBOARD);
      if (level - this.height(f.x, f.z) < POND_MIN_DEPTH) level = NaN;
      this.pondLevels.set(f, level);
    }
    return level;
  }

  /** The towns' grounds hold no landforms (a town levels its ground). */
  private freeTowns(): void {
    this.landforms.setFree(this.townSpots.map((s) => ({ x: s.d.x, z: s.d.z, r: formsOut(s.d.radius) * 0.7, calm: formsOut(s.d.radius) })));
    this.volcanoes.keepFree(this.townSpots.map((s) => ({ x: s.d.x, z: s.d.z, r: formsOut(s.d.radius) })));
  }

  private fields: ArchField[] = [];
  private townSpots: { d: TownSite; level: number }[] = [];
  private townList: Town[] | null = null;
  /** Town plans made elsewhere for the towns of the last `settle` (by town id): taken instead of planning them again. */
  private givenPlans: ReadonlyMap<string, TownPlan> | null = null;
  private holdList: HoldSite[] = [];
  /** The camps in the log (D69, Z2): roads keep out of their reach (Z5). */
  private readonly campMap = new Map<string, CampSite>();
  /** The camps' great ruins (D69, Z4 in play): they shape the ground they stand on. */
  private readonly ruinMap = new Map<string, CampRuin>();
  private ruinList: CampRuin[] = [];
  private readonly probe = emptySample();
  private readonly wet = { river: 0, lake: 0 };
  private roadNet = new RoadNet();
  private readonly clearingMap = new Map<string, Clearing>();
  /** Counts up whenever the land's heights may change (a road laid, a town founded): caches of them start over (world/drawnGround.ts). */
  version = 0;

  /**
   * Build what the layout says stands on the land (plan A2): rock volumes, towns, roads, holds and camps. The land
   * under a town calms down (less small relief, a level market), so call this before anything is built
   * from the heights.
   */
  settle(log: Layout, plans?: ReadonlyMap<string, TownPlan>): void {
    this.givenPlans = plans ?? null;
    this.version++;
    this.fields = [];
    this.townSpots = [];
    this.townList = null;
    this.roadNet = new RoadNet();
    this.holdList = [];
    for (const d of log) {
      if (d.kind === 'town') this.townSpots.push({ d, level: this.erodedLand(d.x, d.z) });
      else if (d.kind === 'hold') this.holdList.push(d);
    }
    this.freeTowns();
    // Volumes read the ground as the towns have shaped it.
    for (const d of log) if (d.kind === 'volume') this.fields.push(new ArchField(this, d.site));
    this.clearingMap.clear();
    this.campMap.clear();
    this.ruinMap.clear();
    this.ruinList = [];
    // Roads and clearings.
    this.settleMore(log);
  }

  /**
   * Lay a road decided while the game runs (plan 7): the ground under it is levelled from now on. Whatever
   * was built from the old heights near it (meshes, plants) is for the caller to build again.
   */
  addRoad(d: RoadSite): void {
    this.version++;
    this.roadNet.insert(d);
  }

  /** The layout's roads, and the clearings round places out on the land (dungeons, camps); the rest leaves the land as it is. */
  settleMore(ds: readonly Placed[]): void {
    for (const d of ds) {
      if (d.kind === 'road') this.addRoad(d);
      else if (d.kind === 'dungeon' && d.site) {
        const c = clearingOf(this.setting.dungeons[d.template]?.form.clearing, d.site);
        if (c) this.clearingMap.set(d.id, c);
      } else if (d.kind === 'camp') {
        // A camp (D69): its landmark piece stands in a clearing of its own; roads keep out of its reach.
        this.campMap.set(d.id, d);
        const ruin = this.ruinFor(d);
        if (ruin) this.clearingMap.set(d.id, { x: d.x, z: d.z, r: ruinReach(ruin) + RUIN_OPEN });
        // (Its whole ground is open: the camp reads as a place from its edge, not a few stones in the trees.)
        else if (campPiece(d)) this.clearingMap.set(d.id, { x: d.x, z: d.z, r: d.r + 6 });
      }
    }
  }

  /**
   * A town founded while the game runs (a region's hamlet or village): its ground calms from now on.
   * `plan`: its plan, if a worker planned it (planning takes too long for a frame); else planned when asked.
   * Settling it twice changes nothing.
   */
  addTown(d: TownSite, plan?: TownPlan): void {
    if (this.townSpots.some((s) => s.d.id === d.id)) return;
    this.version++;
    this.townSpots.push({ d, level: this.erodedLand(d.x, d.z) });
    this.freeTowns();
    if (this.townList) this.townList.push(new Town(d, this, plan));
  }

  /** The town of this id (the start's or a settlement founded since), if it stands on this land. */
  town(id: string): Town | undefined {
    const i = this.townSpots.findIndex((s) => s.d.id === id);
    return i < 0 ? undefined : this.towns[i];
  }

  /** Ground kept free of trees round the places out on the land (by the place's id). */
  /** The camps settled so far (D69). */
  get camps(): Iterable<CampSite> { return this.campMap.values(); }

  /** A camp's great ruin (D69, Z4), if it stands in one. */
  ruinOf(id: string): CampRuin | null { return this.ruinMap.get(id) ?? null; }

  /** A camp's great ruin planned on the land as it lies (the ground before any ruin), once; null if its landmark is no ruin. */
  private ruinFor(d: CampSite): CampRuin | null {
    const known = this.ruinMap.get(d.id);
    if (known) return known;
    const defs = this.setting.structures;
    if (d.landmark !== 'great-ruin' || !defs?.kinds.find((k) => k.id === d.landmark)?.play) return null;
    const holder = campDefOf(this.setting.camps, d.camp)?.holder;
    const r = campRuin(d, defs, (x, z) => this.beforeRuins(x, z), holder);
    this.ruinMap.set(d.id, r);
    this.ruinList.push(r);
    return r;
  }

  get clearings(): ReadonlyMap<string, Clearing> {
    return this.clearingMap;
  }

  /** How far (x, z) lies outside the nearest clearing, metres (negative inside; Infinity with none). */
  fromClearing(x: number, z: number): number {
    let best = Infinity;
    for (const c of this.clearingMap.values()) best = Math.min(best, Math.hypot(x - c.x, z - c.z) - c.r);
    return best;
  }

  /** The roads on this land. */
  get roads(): RoadNet {
    return this.roadNet;
  }

  private bridgeSet: { version: number; bridges: Bridges } | null = null;

  /** The bridges where the land's ways cross its brooks and rivers (world/bridges.ts), laid out when first asked. */
  get bridges(): Bridges {
    if (this.bridgeSet?.version !== this.version) {
      this.bridgeSet = { version: this.version, bridges: new Bridges(landBridges(this.roadNet, this.hydro, this.towns, (x, z) => this.height(x, z))) };
    }
    return this.bridgeSet.bridges;
  }

  /** The ground under a body: where one can walk, wade, stand on a deck (world/ground.ts). Every mover asks this, never the water itself. */
  readonly ground = new Ground(this);

  /** The biome at a point (an index into `biomes`; -1 under the sea). */
  biomeAt(x: number, z: number): number {
    return this.skeleton.sample(x, z, this.probe).biome;
  }

  /** The id of the biome at a point (null under the sea). */
  biomeIdAt(x: number, z: number): string | null {
    const b = this.biomeAt(x, z);
    return b < 0 ? null : this.biomes[b].id;
  }

  /** The rock volumes standing on this land. */
  get volumes(): readonly ArchField[] {
    return this.fields;
  }

  /** The peoples' holds on this land (plan 11.6): their gates and courts. */
  get holds(): readonly HoldSite[] {
    return this.holdList;
  }

  /** The towns standing on this land (planned when first asked for). */
  get towns(): readonly Town[] {
    if (!this.townList) this.townList = this.townSpots.map(({ d }) => new Town(d, this, this.givenPlans?.get(d.id)));
    return this.townList;
  }

  /** What a town has made of the ground here (TownGround.None outside every town). */
  townGround(x: number, z: number): TownGround {
    for (let i = 0; i < this.townSpots.length; i++) {
      const town = this.towns[i];
      if (!town.near(x, z, 0)) continue;
      const g = town.groundAt(x, z);
      if (g !== TownGround.None) return g;
    }
    return TownGround.None;
  }

  /** The underside of the roof over (x, z), world y (Town.roofOver); -Infinity under the open sky. */
  roofOver(x: number, z: number): number {
    let top = -Infinity;
    for (const town of this.towns) if (town.near(x, z, 1)) top = Math.max(top, town.roofOver(x, z));
    return top;
  }

  /** Whether (x, z) is within a town's wall (Town.walled). */
  townWalled(x: number, z: number): boolean {
    for (const town of this.towns) if (town.near(x, z, 0) && town.walled(x, z)) return true;
    return false;
  }

  /** The field at a point (its crop and rows), or null. */
  fieldAt(x: number, z: number): Field | null {
    for (const town of this.towns) if (town.near(x, z, 0)) { const f = town.fieldAt(x, z); if (f) return f; }
    return null;
  }

  /** Depth of open water at a point (> 0: sea, lake or river), roughly: for keeping things out of it. `h`: its height, when known. */
  waterDepth(x: number, z: number, h = this.height(x, z)): number {
    if (h < 0.3) return 0.3 - h;
    const w = this.clearOfWater(x, z, h, this.wet);
    return Math.max(-w.river, 0.3 - w.lake, 0);
  }

  /**
   * A mesa wall with holds at (x, z) (D56: a stretch of broken rock, cracks and ledges): the way into it, as a
   * unit vector (reused: read it before the next call); null where the rock is sheer or there is no wall.
   */
  climbable(x: number, z: number): { readonly nx: number; readonly nz: number } | null {
    const sk = this.skeleton;
    if (sk.mesaWeight(x, z) < 0.5) return null;
    // The basin's ring offers no holds (A10: no walker leaves the land over the mountains).
    if (sk.basin && !sk.basin.inside(x, z, RING_HOLDLESS)) return null;
    sk.mesaRise(x, z);
    const m = sk.lastMesa;
    if (m.climb < 0.5 || m.u < -5) return null;
    this.grip.nx = m.nx;
    this.grip.nz = m.nz;
    return this.grip;
  }

  private readonly grip = { nx: 0, nz: 0 };

  /**
   * The solid ground near a volume as a signed distance (positive in air): its rock blended into the
   * height field, as it is meshed. Null away from every volume (the height field alone holds there).
   */
  rockSurface(x: number, y: number, z: number): number | null {
    for (const f of this.volumes) if (f.inBounds(x, y, z)) return smin(y - this.height(x, z), f.at(x, y, z), BLEND);
    return null;
  }

  /** Whether rock of a volume, or a hold's gate and court, stands on the ground here (`h` the ground height): nothing grows there. */
  rockAt(x: number, z: number, h: number): boolean {
    for (const f of this.volumes) if (f.inBounds(x, h + 0.3, z) && f.at(x, h + 0.3, z) < 0.8) return true;
    for (const d of this.holdList) if (holdBare(d, x, z)) return true;
    // Lava, the sulphur crusts round a volcano's vents, its crater and the ground beside its flows: nothing grows there.
    const v = this.volcanoes.holding(x, z);
    if (v && (this.lavaAt(x, z) !== null || nearVent(v, x, z) || scorched(v, x, z))) return true;
    return false;
  }

  /**
   * How far a spot of ground `h` high is from open water: metres beyond the nearest river's edge, and
   * metres above the lake it lies by (Infinity where there is none). For what grows near the water.
   */
  clearOfWater(x: number, z: number, h: number, out: { river: number; lake: number }): { river: number; lake: number } {
    const w = this.hydro.query(x, z, this.here);
    out.river = w.river ? w.dist - w.half : Infinity;
    out.lake = Number.isNaN(w.lake) ? Infinity : h - w.lake;
    const pond = this.pondAt(x, z);
    if (!Number.isNaN(pond)) out.lake = Math.min(out.lake, h - pond);
    return out;
  }

  /** How steep the ground is at (x, z), roughly: the larger rise per metre over `d` metres east or south (`h`: its height, when known). */
  steepness(x: number, z: number, d: number, h = this.height(x, z)): number {
    return Math.max(Math.abs(this.height(x + d, z) - h), Math.abs(this.height(x, z + d) - h)) / d;
  }

  /** Ground height above the sea surface, metres: the land's own, as the holds and the camps' great ruins shape it. */
  height(x: number, z: number): number {
    return onRuins(this.ruinList, x, z, this.beforeRuins(x, z));
  }

  /** The land as the holds shape it, before the camps' ruins stand on it (what a ruin is planned on). */
  private beforeRuins(x: number, z: number): number {
    let h = this.landHeight(x, z);
    for (let i = 0; i < this.holdList.length; i++) h = holdGround(this.holdList[i], x, z, h);
    return h;
  }

  /**
   * The land before rivers and brooks dig their beds: `r`, `bk` the river and brook here (null: as if there were no
   * water, `dryLand`), which ease the landforms away from their banks.
   */
  /**
   * The land's big shape as erosion left it, before its small shapes: the skeleton, with the hollows' sediment floors
   * (W2) and the brooks' valleys carved into it (W4b).
   */
  private erodedLand(x: number, z: number, big = this.skeleton.elevation(x, z)): number {
    if (big <= 0) return big;
    const worn = Math.min(this.hydro.onFloors(x, z, big), this.hydro.valeAt(x, z));
    // The basin's seals hold: no brook wears its way through them, nor fills the valley behind them (A10).
    const hold = this.skeleton.basin?.rockHold(x, z) ?? 0;
    return hold > 0 ? lerp(worn, big, hold) : worn;
  }

  private landShape(x: number, z: number, r: WaterHere | null, bk: WaterHere | null, lake: Lake | null = null): number {
    const big = this.skeleton.elevation(x, z), shore = this.skeleton.lastShore, base = this.erodedLand(x, z, big);
    // The swash: low swells along the waterline (beach cusps), so the water's edge curves gently instead of
    // running dead straight; they die out on dry sand and in deeper water.
    const swash = Math.abs(base) < 2.5 ? (1 - smoothstep(0.6, 2.5, Math.abs(base))) * this.detail.fbm2(x / 22 - 40.1, z / 22 + 8.8, 2) * 0.15 : 0;
    const e = base + swash;
    if (e <= 0) return e;
    // Small undulations everywhere, rougher where the land is high; none on the beach, so it runs smoothly
    // into the water instead of the waterline wandering over bumps.
    let calm = Math.max(smoothstep(SHORE.berm + 0.6, SHORE.berm + 5, e), smoothstep(350, 700, shore));
    // Landforms keep further from the beach, and out of towns altogether.
    let forms = Math.max(smoothstep(SHORE.berm + 3, SHORE.berm + 10, e), smoothstep(350, 700, shore));
    // A basin's pass is a way up: its floor is calm; its ring and seals are bare rock, faces kept whole (A10).
    const b = this.skeleton.basin;
    const way = b ? Math.max(b.passFloor(x, z), b.rockHold(x, z)) : 0;
    if (way > 0) { calm *= 1 - 0.85 * way; forms *= 1 - way; }
    let level = e;
    for (const s of this.townSpots) {
      // A town calms its ground: most of the small relief goes, and the market is level.
      const d = Math.hypot(x - s.d.x, z - s.d.z), R = s.d.radius;
      if (d > Math.max(R * 1.8, formsOut(R))) continue;
      const market = smoothstep(40, 22, d);
      calm *= (1 - 0.75 * smoothstep(R * 1.8, R * 1.1, d)) * (1 - market);
      forms *= smoothstep(R * 1.1, formsOut(R), d);
      level = lerp(level, s.level, market);
    }
    // The water was traced over the land without them: by a river or brook they give way to its banks, and by a
    // lake to its shore (its rim holds it as the land's big shape has it, W3).
    if (forms > 0 && r?.river) forms *= smoothstep(r.half + 10, r.half + 80, r.dist);
    // By a brook what they raise gives way closer in: its bed lies on its valley's floor, not under a knoll or a swell
    // of the detail (a trench dug through them). What they lower stays (dells keep above its water, below): faded
    // too, the land by the brook stood up as a strip with a bare drop where the dells came back.
    const clear = bk?.river ? smoothstep(bk.half + BROOK_CLEAR[0], bk.half + BROOK_CLEAR[1], bk.dist) : 1;
    if (lake) { const keep = 1 - lake.calm(x, z); forms *= keep; calm *= keep; }
    if (forms > 0) {
      const off = this.landforms.offset(x, z) * (1 - this.volcanoes.shield(x, z)) + this.volcanoes.lift(x, z);
      let shaped = Math.max(Math.min(level, 1), level + off * forms * (off > 0 ? clear : 1));
      // By a brook they dig no lower than its water (a gully runs down into it, a dell beside it stays dry).
      if (bk?.river && bk.dist < bk.valley && shaped < level) shaped = Math.max(shaped, Math.min(level, bk.level + 0.6 + (bk.dist - bk.half) * 0.04));
      // Nor, past its valley, a dell beside it lower than its water (it left the brook on a bank above the dell).
      else if (bk && shaped < level) shaped = Math.max(shaped, Math.min(level, this.hydro.brookFloor(x, z, DELL_REACH, -Infinity)));
      level = shaped;
    }
    if (calm > 0) {
      const rough = 1 + Math.min(4, e / 600);
      const d = this.detail.fbm2(x / 70, z / 70, 3) * 2.2 + this.detail.fbm2(x / 9 + 71.3, z / 9 - 12.9, 2) * 0.25;
      level = Math.max(Math.min(level, 0.5), level + d * rough * calm * (d > 0 ? clear : 1));
    }
    return level;
  }

  /**
   * The land as it is before any water shapes it (phase W, layer 1): skeleton, landforms and detail, as the towns
   * calm it. Water reads this; nothing in it reads water.
   */
  dryLand(x: number, z: number): number {
    return this.landShape(x, z, null, null);
  }

  /**
   * The land the water folds into (phase W): as `dryLand`, but with the landforms giving way to the rivers' and
   * brooks' banks, before the water shapes its channels and banks into it.
   */
  landBeforeBanks(x: number, z: number): number {
    return this.landShape(x, z, this.hydro.riverAt(x, z, this.here), this.hydro.brookAt(x, z, this.brook), this.hydro.lakeNear(x, z));
  }

  private landHeight(x: number, z: number): number {
    const r = this.hydro.riverAt(x, z, this.here), bk = this.hydro.brookAt(x, z, this.brook);
    const lake = this.hydro.lakeNear(x, z);
    let level = this.landShape(x, z, r, bk, lake);
    if (level <= 0) return level;
    if (lake) level = lake.rim(x, z, level);
    const land = level;
    // Rivers shape their valleys, then brooks theirs in the land the rivers left (their levels come from it, D50),
    // each blending out to the edge of its own valley, so where two meet the land stays whole.
    let byRiver = shapeByWater(r, level);
    level = shapeByWater(bk, byRiver);
    // A basin's seal holds: the water comes out from under it, it does not cut through it (A10).
    const hold = this.skeleton.basin?.rockHold(x, z) ?? 0;
    if (hold > 0) { byRiver = lerp(byRiver, land, hold); level = lerp(level, land, hold); }
    // A brook coming down into a river's gorge never banks the land up in the river's bed: from the river's edge it
    // may raise it at most as steeply as it rises away from it (else it dams the river).
    if (r.river && level > byRiver) level = Math.min(level, byRiver + Math.max(0, r.dist - r.half - 1));
    // In a lake the water banks nothing up: a river's or brook's levee there would dam the lake off from it (W3).
    if (lake && level > land && lake.holds(x, z)) level = Math.max(land, Math.min(level, lake.level - 0.5));
    // A road levels its bed and shoulders; a river still cuts its ford, and a brook its channel through the
    // shoulders and, under the road's bridge, its bed (world/bridges.ts).
    if (!this.roadNet.empty) {
      const land = level;
      level = this.roadNet.level(x, z, level);
      if (inChannel(r)) level = Math.min(level, shapeByWater(r, level));
      // (Eased back to the road over a metre and a half: a step there fell between the ground mesh's vertices.)
      else if (inChannel(this.brook, 2) && brookCuts(this.roadNet, this.hydro, x, z)) {
        level = Math.min(level, lerp(land, level, smoothstep(this.brook.half + 0.5, this.brook.half + 2, this.brook.dist)));
      }
    }
    return level;
  }
}
