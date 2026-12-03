/**
 * Towns on the land (plan 7): a town site planned into streets, plots, buildings and fixtures
 * (@futuremagic/settlement), and what the ground is at a point of it (street, building, yard) for
 * the terrain, the plants and later the ground's look. Pure, runs in workers.
 */
import { deriveSeed } from '@futuremagic/core';
import { buildingEntrance, houseShape, interiorBlocked, planInterior, distToPoly, pierDist, fixtureBlocks, fixtureSight, wallBlocks, type Fixture, planTown, pointInPoly, polyBounds, polyCentroid, resample, type Entrance, type Field, type TownBuilding, type TownPlan, type HarbourPlan } from '@futuremagic/settlement';
import type { TownSite } from './layout';
import type { Terrain } from './terrain';
import type { Ground } from './ground';
import { BRIDGE_REACH, crossedWater, quayGaps, quayPieces, quayRings } from './bridges';
import type { RoadNet } from './roads';
import { emptyWater, type Hydrology } from './hydro';
import { Things } from '@futuremagic/things';
import { floorIn, furnish, homeCatalogue, layDoorway, laySquare, layStalls, layYard, stairBlocks, storeyOf, toLocalOf, type Furnished } from './furnish';
import type { HomesDef, InnDef, MarketDef } from '../setting/contract';
import { furnishInn } from './inn';
import { paddockFences } from './townWays';

/** The kinds of building that stand open (plan 2b): a smithy's front is open to the street, its forge in sight. */
const OPEN_KINDS: ReadonlySet<TownBuilding['kind']> = new Set(['smithy', 'inn']);

/**
 * The buildings one walks into stand bigger than the house their plot gave them (Arnd: the inn felt crammed): the inn's
 * taproom takes a crowd of an evening, the smithy its forge and the smith's work, and in both the camera has room to
 * stand behind the hero. Plain houses in their way give way to them (settlement's growBuilding).
 */
const GROW: Partial<Record<TownBuilding['kind'], number>> = { inn: 2, smithy: 1.4 };
/** But no wider or deeper than this (m): a big plot's inn stays an inn. */
const GROW_MOST: Partial<Record<TownBuilding['kind'], number>> = { inn: 20, smithy: 16 };
/** The inn's taproom is a hall: a higher ceiling than a cottage's (m). */
const GROW_HEIGHT: Partial<Record<TownBuilding['kind'], number>> = { inn: 3.4 };

/** Ground of a town, per square metre of its raster. */
export const TownGround = {
  /** Outside the town. */
  None: 0,
  /** Plots, yards and gardens. */
  Yard: 1,
  /** Roads, lanes and the edge track. */
  Street: 2,
  /** The market place. */
  Market: 3,
  /** Under a building. */
  Building: 4,
  /** Open farm ground: the grass between the strips, round the farmsteads (no trees). */
  Farmland: 5,
  /** A field under crop, or a paddock's pasture (fieldAt says which). */
  Field: 6,
  /** A farm track, or a road out in the fields (trodden earth). */
  Path: 7,
} as const;
export type TownGround = (typeof TownGround)[keyof typeof TownGround];

/** How far out from a door the ground before it is trodden bare (m). */
const DOORSTEP = 3.5;
/** Raster cell size, metres. */
export const TOWN_RASTER = 1;
const WET = emptyWater();
/** How far beyond a body's reach a building's ground cell is looked for (m, `againstBuilding`). */
const BUILDING_CELL_SLACK = 0.8;
/** The cell (m) by which `walled` tells what lies within a town wall (its line is a few metres thick anyway). */
const WALLED_CELL = 4;
/** A fixture blocks feet from this far below its ground (a step down) to this far above it (its top, a crane's beam aside), metres. */
const FIXTURE_BELOW = 1;
const FIXTURE_TALL = 2.4;
/** How far a flight's top step is taken to reach on, onto the floor it leads up to (the steps stop 6 cm short of it), metres. */
const STEP_JOIN = 0.08;
/** `stand` looks for the buildings near a point in a grid of this, m. */
const STAND_CELL = 8;
const NO_BUILDINGS: readonly TownBuilding[] = [];

export class Town {
  readonly plan: TownPlan;
  /** The ground raster over the town's bounds (TownGround per TOWN_RASTER). */
  private readonly cells: Uint8Array;
  /** The field per cell (its id + 1; 0 none). */
  private readonly fieldIds: Uint16Array;
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;

  /**
   * `t`: the land, already settled (its heights calmed for this town). `plan`: the town's plan if it was
   * planned elsewhere (a worker plans a settlement founded while playing: it takes too long for a frame).
   */
  /** The setting's homes (what stands in them), and the land's height (where yards stand). */
  private readonly homes: HomesDef | undefined;
  /** The setting's inn (its taproom laid out and dressed); none: the inn stays shut. */
  readonly inn: InnDef | undefined;
  /** The market's wares (who keeps its stalls and what they sell: people/stalls.ts); none: its stalls stand empty. */
  readonly market: MarketDef | undefined;
  private readonly landHeight: (x: number, z: number) => number;
  /** The land's water (where it comes out under the quay). */
  private readonly hydro: Hydrology;
  /** The land's ground (world/ground.ts): where in and about the town one can walk. */
  readonly ground: Ground;
  /** The land's roads (the tracks over the water from here among them). */
  private readonly net: () => RoadNet;

  constructor(readonly decision: TownSite, t: Terrain, plan?: TownPlan) {
    this.plan = offBrooks(offDroppedQuay(plan ?? townPlanOf(decision, t), t.hydro), t.hydro, t.height.bind(t));
    this.homes = t.setting.homes;
    this.inn = t.setting.inn;
    this.market = t.setting.market;
    this.landHeight = t.height.bind(t);
    this.ground = t.ground;
    this.hydro = t.hydro;
    this.net = () => t.roads;
    let [x0, z0, x1, z1] = polyBounds(this.plan.farmEdge);
    for (const s of this.plan.streets) {
      const b = polyBounds(s.pts);
      x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]);
    }
    this.x0 = Math.floor(x0 - 4); this.z0 = Math.floor(z0 - 4);
    this.nx = Math.ceil((x1 + 4 - this.x0) / TOWN_RASTER); this.nz = Math.ceil((z1 + 4 - this.z0) / TOWN_RASTER);
    this.cells = new Uint8Array(this.nx * this.nz);
    this.fieldIds = new Uint16Array(this.nx * this.nz);
    this.rasterise();
  }

  /** What the ground is at a point. */
  groundAt(x: number, z: number): TownGround {
    const i = Math.floor((x - this.x0) / TOWN_RASTER), j = Math.floor((z - this.z0) / TOWN_RASTER);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return TownGround.None;
    return this.cells[i + j * this.nx] as TownGround;
  }

  /** Inside the town wall, by WALLED_CELL square (made when first asked; null: not yet). */
  private walledCells: Uint8Array | null = null;

  /** Whether (x, z) is within the town's wall (a city's streets and yards, trodden and swept); false for a town without one. */
  walled(x: number, z: number): boolean {
    const w = this.plan.wall;
    if (!w) return false;
    const C = WALLED_CELL, nx = Math.ceil((this.nx * TOWN_RASTER) / C), nz = Math.ceil((this.nz * TOWN_RASTER) / C);
    const i = Math.floor((x - this.x0) / C), j = Math.floor((z - this.z0) / C);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
    if (!this.walledCells) {
      const cells = new Uint8Array(nx * nz);
      for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) if (pointInPoly(w.ring, this.x0 + (a + 0.5) * C, this.z0 + (b + 0.5) * C)) cells[a + b * nx] = 1;
      this.walledCells = cells;
    }
    return this.walledCells[i + j * nx] === 1;
  }

  /** The field at a point (crop and rows), or null. */
  fieldAt(x: number, z: number): Field | null {
    const i = Math.floor((x - this.x0) / TOWN_RASTER), j = Math.floor((z - this.z0) / TOWN_RASTER);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return null;
    const f = this.fieldIds[i + j * this.nx];
    return f ? this.plan.fields[f - 1] : null;
  }

  /** The paddocks' fences as segments (ax, az, bx, bz), with each paddock's bounds. */
  private fences: { box: [number, number, number, number]; seg: number[] }[] | null = null;

  /** Does a body of radius `r` at (x, z) touch a paddock's fence (the gate is open)? */
  fenced(x: number, z: number, r: number): boolean {
    this.fences ??= this.plan.props.flatMap((p) => {
      if (p.kind !== 'fence') return [];
      const seg = paddockFences({ ...this.plan, props: [p] });
      const xs = seg.filter((_, i) => i % 2 === 0), zs = seg.filter((_, i) => i % 2 === 1);
      return [{ box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as [number, number, number, number], seg }];
    });
    const d = r + 0.08;
    for (const f of this.fences) {
      if (x < f.box[0] - d || z < f.box[1] - d || x > f.box[2] + d || z > f.box[3] + d) continue;
      for (let k = 0; k < f.seg.length; k += 4) {
        const ax = f.seg[k], az = f.seg[k + 1], dx = f.seg[k + 2] - ax, dz = f.seg[k + 3] - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < d * d) return true;
      }
    }
    return false;
  }

  /** The fixtures out of doors by 8 m square (for `fixtureAt`). */
  private fixtureGrid: Map<string, Fixture[]> | null = null;

  /**
   * Does a body of radius `r` at (x, z) run into a fixture out of doors (a well, a stall, a woodpile ...)? The hero's;
   * walkers use them. With its feet at `y` and the land's `height`, only a fixture standing near that level blocks.
   */
  fixtureAt(x: number, z: number, r: number, y?: number, height?: (x: number, z: number) => number): boolean {
    if (!this.near(x, z, r)) return false;
    for (const f of this.fixturesNear(x, z)) {
      if (!fixtureBlocks(f, x, z, r)) continue;
      if (y === undefined || !height) return true;
      const g = this.fixtureGround(f.x, f.z, height);
      if (y > g - FIXTURE_BELOW && y < g + FIXTURE_TALL) return true;
    }
    return false;
  }

  /** The ground a fixture at (x, z) stands on: a harbour's quay or pier where there is one (its cargo, its crane), else the land. */
  fixtureGround(x: number, z: number, height: (x: number, z: number) => number): number {
    return this.harbourFloor(x, z) ?? height(x, z);
  }

  /**
   * How far (x, y, z) is from what of a fixture out of doors stands in the eye's way (a stall's awning, a well's roof:
   * fixtureSight), each standing on the ground at its middle (`height`); null with none near.
   */
  fixtureSightAt(x: number, y: number, z: number, height: (x: number, z: number) => number): number | null {
    if (!this.near(x, z, 0)) return null;
    let d: number | null = null;
    for (const f of this.fixturesNear(x, z)) {
      const s = fixtureSight(f, this.fixtureGround(f.x, f.z, height), x, y, z);
      if (s !== Infinity && (d === null || s < d)) d = s;
    }
    return d;
  }

  /** The fixtures out of doors in the 8 m squares round (x, z). */
  private *fixturesNear(x: number, z: number): Generator<Fixture> {
    if (!this.fixtureGrid) {
      this.fixtureGrid = new Map();
      for (const f of this.plan.fixtures) {
        const k = `${Math.floor(f.x / 8)},${Math.floor(f.z / 8)}`;
        (this.fixtureGrid.get(k) ?? this.fixtureGrid.set(k, []).get(k)!).push(f);
      }
    }
    const i = Math.floor(x / 8), j = Math.floor(z / 8);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) yield* this.fixtureGrid.get(`${i + di},${j + dj}`) ?? [];
  }

  /**
   * Is a body of radius `r` at (x, z) against a building (its walls; an open one's doorway and floor inside are walked
   * through and on)? Looked for only where a building's ground is near: its cells are those whose middle is in it, so
   * at the corner of a house set slantwise the nearest is up to a cell and a half off (else the hero walks into the
   * wall there). With its feet at `y` (world), inside an open building the walls of the storey it is on.
   */
  againstBuilding(x: number, z: number, r: number, y?: number): boolean {
    return this.byBuilding(x, z, r) && this.solid(x, z, r, -1, y);
  }

  /** Whether a building's ground lies within `r` (and a cell's slack) of (x, z). */
  private byBuilding(x: number, z: number, r: number): boolean {
    const k = r + BUILDING_CELL_SLACK;
    for (const a of [-k, 0, k]) for (const c of [-k, 0, k]) if (this.groundAt(x + a, z + c) === TownGround.Building) return true;
    return false;
  }

  /**
   * Does a body of radius `r` standing at (x, z) touch a building's walls (or the temple's sanctuary, a fence, or the town
   * wall away from its gates)? With its feet at `y` (world), inside an open building the walls of the storey it is on.
   */
  solid(x: number, z: number, r: number, skip = -1, y?: number): boolean {
    if (!this.near(x, z, r)) return false;
    if (this.fenced(x, z, r)) return true;
    if (this.plan.wall && wallBlocks(this.plan.wall, x, z, r)) return true;
    return this.buildingsAt(x, z, r, skip, y, true);
  }

  /**
   * Does a building's walls stand within `r` of (x, z), at the storey of `y`: what hides one from the eye. A fence, the
   * furniture of an open building and a porch's columns are seen past (`solid` stops the feet at them).
   */
  hidesFromSight(x: number, z: number, r: number, y?: number): boolean {
    return this.byBuilding(x, z, r) && this.buildingsAt(x, z, r, -1, y, false);
  }

  /** The storey of an open building (x, z) at height `y` (world) is on, as `building:storey`; null out of doors (or in a closed house). */
  storeyIn(x: number, z: number, y: number): string | null {
    const h = this.openHouseAt(x, z);
    return h ? `${h.building.id}:${storeyOf(h.plan, y - h.building.floorY)}` : null;
  }

  /** The open building (x, z) lies inside the walls of, if any. */
  openHouseAt(x: number, z: number): Furnished | null {
    if (!this.near(x, z, 0)) return null;
    for (const h of this.furnished().open.values()) {
      const [u, v] = toLocalOf(h.building, x, z);
      if (Math.abs(u) < h.building.hu && Math.abs(v) < h.building.hv) return h;
    }
    return null;
  }

  /** Whether a building (but `skip`) stands within `r` of (x, z): with `things`, what stands inside an open one, and porch columns. */
  private buildingsAt(x: number, z: number, r: number, skip: number, y: number | undefined, things: boolean): boolean {
    for (const b of this.plan.buildings) {
      if (b.id === skip) continue;
      const s = b.sanctuary;
      if (s && Math.hypot(x - s.cx, z - s.cz) < s.r + r) return true;
      const reach = Math.max(b.hu, b.hv) * 1.5 + 3 + r; // the porch stands out before the door
      if (Math.abs(x - b.cx) > reach || Math.abs(z - b.cz) > reach) continue;
      if (pointInPoly(b.poly, x, z) || distToPoly(b.poly, x, z) < r) {
        const open = this.openHouse(b.id);
        if (!open || this.openBlocks(open, x, z, r, y, things)) return true;
      }
      // The temple porch's columns.
      const posts = things ? this.entrance(b).posts : [];
      if (posts.length) {
        const [u, v] = toLocalOf(b, x, z);
        for (const p of posts) if (Math.hypot(Math.max(p.u0 - u, 0, u - p.u1), Math.max(p.v0 - v, 0, v - p.v1)) < r) return true;
      }
    }
    return false;
  }

  /** What stands before each building's door (steps, the temple's porch), by building. */
  private entrances: Entrance[] | null = null;


  private entrance(b: TownBuilding): Entrance {
    this.entrances ??= this.plan.buildings.map(buildingEntrance);
    return this.entrances[b.id];
  }

  private harbourBox: number[] | null = null;
  private gaps: [number, number][] | null = null;

  /** Where running water comes out under the quay (world/bridges.ts quayGaps): no paving there, a bridge over it. */
  quayGaps(): readonly (readonly [number, number])[] {
    const h = this.plan.harbour;
    return (this.gaps ??= h ? quayGaps(h, this.hydro) : []);
  }

  /** The quay's stretches between the water coming out under it, each drawn as a quay of its own. */
  quayPieces(): HarbourPlan[] {
    return this.plan.harbour ? quayPieces(this.plan.harbour, this.quayGaps()) : [];
  }


  private rings: number[][] | null = null;

  /** Whether (x, z) is on the quay's paving (its stretches kept between the water coming out under it). */
  private onQuay(x: number, z: number): boolean {
    const h = this.plan.harbour!;
    this.rings ??= quayRings(h, this.quayGaps());
    return this.rings.some((r) => pointInPoly(r, x, z));
  }



  /** The tracks laid over the water from this settlement to its farmland across (world/settle.ts `crossingsOf`), x, z pairs. */
  crossingWays(): number[][] {
    const id = `road:bridge:${this.decision.id}`;
    return this.net().roads.filter((d) => d.id === id || d.id.startsWith(`${id}#`)).map((d) => d.pts.filter((_, i) => i % 3 !== 1));
  }

  /** A harbour town's quay paving and piers' decks at (x, z) (world y), null off them (S2). */
  harbourFloor(x: number, z: number): number | null {
    const h = this.plan.harbour;
    if (!h) return null;
    if (!this.harbourBox) {
      const [x0, z0, x1, z1] = polyBounds(h.quay), b = [x0, z0, x1, z1];
      for (const p of h.piers) b.splice(0, 4, Math.min(b[0], p.x0 - p.half, p.x1 - p.half), Math.min(b[1], p.z0 - p.half, p.z1 - p.half), Math.max(b[2], p.x0 + p.half, p.x1 + p.half), Math.max(b[3], p.z0 + p.half, p.z1 + p.half));
      this.harbourBox = b;
    }
    const b = this.harbourBox;
    if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) return null;
    for (const p of h.piers) if (pierDist(p, x, z) <= 0) return p.deckY;
    return this.onQuay(x, z) ? h.quayY : null;
  }

  /** The town's buildings by STAND_CELL cell, each in every cell its reach (half size and 4 m) touches. */
  private standGrid: Map<number, TownBuilding[]> | null = null;

  /**
   * The buildings whose reach may hold (x, z) (`stand` asks this millions of times a simulated day: every walk is paced
   * along its length, so it looks in one cell, not at every house).
   */
  private buildingsNear(x: number, z: number): readonly TownBuilding[] {
    if (!this.standGrid) {
      const grid = new Map<number, TownBuilding[]>();
      for (const b of this.plan.buildings) {
        const reach = Math.max(b.hu, b.hv) + 4;
        for (let i = Math.floor((b.cx - reach) / STAND_CELL); i <= Math.floor((b.cx + reach) / STAND_CELL); i++) {
          for (let j = Math.floor((b.cz - reach) / STAND_CELL); j <= Math.floor((b.cz + reach) / STAND_CELL); j++) {
            const k = roofSlot(i, j), list = grid.get(k);
            if (list) list.push(b); else grid.set(k, [b]);
          }
        }
      }
      this.standGrid = grid;
    }
    return this.standGrid.get(roofSlot(Math.floor(x / STAND_CELL), Math.floor(z / STAND_CELL))) ?? NO_BUILDINGS;
  }

  /**
   * The highest step or porch floor at (x, z) (world y), the quay and the piers too, a bridge's deck, an open building's
   * floor and its stairs' treads, or null where there is none. With the feet at `y` (world), an upper storey's floor once they are up
   * the stairs (`floorIn`).
   */
  stand(x: number, z: number, y?: number): number | null {
    // (The piers reach out past the town's raster.)
    const quay = this.harbourFloor(x, z);
    if (!this.near(x, z, 0)) return quay;
    const deck = this.ground.deck(x, z, y);
    let top: number | null = quay === null ? deck : deck === null ? quay : Math.max(quay, deck);
    for (const b of this.buildingsNear(x, z)) {
      const reach = Math.max(b.hu, b.hv) + 4;
      if (Math.abs(x - b.cx) > reach || Math.abs(z - b.cz) > reach) continue;
      const [u, v] = toLocalOf(b, x, z);
      const open = this.openHouse(b.id);
      if (open && Math.abs(u) <= b.hu && Math.abs(v) <= b.hv) top = Math.max(top ?? -Infinity, b.floorY + floorIn(open.plan, u, v, y === undefined ? undefined : y - b.floorY));
      // (A flight's top step reaches the floor it leads up to: the hand's breadth between them is not a hole down to the
      // ground. A step lower than the ground before it is buried there, not stood on.)
      for (const f of this.entrance(b).floors) {
        if (u >= f.u0 && u <= f.u1 && v >= f.v0 && v <= f.v1 + STEP_JOIN && b.floorY + f.top > this.landHeight(x, z)) top = Math.max(top ?? -Infinity, b.floorY + f.top);
      }
    }
    return top;
  }

  private houses: { things: Things; open: Map<number, Furnished> } | null = null;

  /**
   * The town's furnished buildings (plan 2b): those that stand open (the smithy), each furnished with the setting's
   * tagged things, all in one store. Laid out from the seed when first asked, the same in every worker.
   */
  furnished(): { readonly things: Things; readonly open: ReadonlyMap<number, Furnished> } {
    if (this.houses) return this.houses;
    const homes = this.homes, open = new Map<number, Furnished>();
    const things = new Things(homes ? homeCatalogue(homes, this.inn?.kinds) : homeCatalogue({ kinds: [], fittings: { inside: {}, outside: {} }, furnish: {} }));
    if (homes) {
      // (Homes and workshops first, the inn after: what is laid in one does not move what is laid in the other.)
      for (const b of [...this.plan.buildings.filter((x) => x.kind !== 'inn'), ...this.plan.buildings.filter((x) => x.kind === 'inn')]) {
        if (!this.opens(b.kind)) continue;
        const plan = planInterior(b, { hatch: false, hall: false });
        if (b.kind === 'inn') { open.set(b.id, furnishInn(things, this.decision.id, b, plan, this.inn!, this.landHeight, this.decision.seed ?? 0)); continue; }
        const outside = this.plan.fixtures.filter((f) => f.building === b.id);
        open.set(b.id, furnish(things, this.decision.id, b, plan, outside, homes, this.landHeight, this.decision.seed ?? 0));
      }
      // Every shut house's work out of doors, where its plan put it (P5).
      for (const b of this.plan.buildings) {
        if (this.opens(b.kind) || b.household <= 0) continue;
        layYard(things, this.decision.id, b, this.plan.fixtures.filter((f) => f.building === b.id), homes, this.landHeight, (x, z) => this.clearOfWalls(x, z));
      }
      // (After all else, so that nothing laid by the rules moves for them.) Each open house's doorway, and the square.
      for (const h of open.values()) layDoorway(things, h);
      laySquare(things, this.decision.id, this.plan.centre, this.plan.fixtures, this.landHeight, this.decision.seed ?? 0);
      // The market's stalls and the quay's fish stalls (last: nothing laid before moves for them).
      layStalls(things, this.decision.id, this.plan.fixtures, (x, z) => this.fixtureGround(x, z, this.landHeight), (x, z) => this.clearOfWalls(x, z));
    }
    return (this.houses = { things, open });
  }

  /** Is (x, z) out of every building's walls and every fixture, by a body's breadth (where a shut house's yard work is stood at)? */
  private clearOfWalls(x: number, z: number): boolean {
    if (this.fixtureAt(x, z, 0.3)) return false;
    for (const b of this.plan.buildings) {
      if (Math.abs(x - b.cx) > b.hu + b.hv + 1 || Math.abs(z - b.cz) > b.hu + b.hv + 1) continue;
      if (pointInPoly(b.poly, x, z) || distToPoly(b.poly, x, z) < 0.35) return false;
    }
    return true;
  }

  /** Building `id` stands open and furnished (undefined: shut). */
  openHouse(id: number): Furnished | undefined {
    return this.opens(this.plan.buildings[id]?.kind) ? this.furnished().open.get(id) : undefined;
  }

  /** Does a building of this kind stand open (the inn only when the setting lays out its taproom)? */
  private opens(kind: TownBuilding['kind'] | undefined): boolean {
    return kind !== undefined && OPEN_KINDS.has(kind) && !!this.homes && (kind !== 'inn' || !!this.inn);
  }

  /**
   * Does a body of radius `r` at (x, z), in or at the walls of an open building, touch them or what stands inside (only
   * them, without `things`)? Through the doorway one walks in.
   */
  private openBlocks(h: Furnished, x: number, z: number, r: number, y?: number, things = true): boolean {
    const [a, bb] = toLocalOf(h.building, x, z), k = storeyOf(h.plan, y === undefined ? undefined : y - h.building.floorY), S = h.plan.storeys[k];
    // (Without its things, only the storey's own walls: the sides and the back.)
    if (bb >= S.b0 && !things) return a < S.a0 + r || a > S.a1 - r || bb > S.b1 - r;
    if (bb >= S.b0) return interiorBlocked(h.plan, a, bb, r, k) || (y !== undefined && stairBlocks(h.plan, a, bb, r, y - h.building.floorY));
    // (Upstairs there is no door.)
    if (k > 0) return true;
    // The front wall, and before it: only the doorway is open.
    return Math.abs(a) >= h.plan.doorW - r * 0.5;
  }

  /**
   * Can one see from (ax, az) to (bx, bz) at eye height, past the buildings (an open building's doorway lets the eye
   * through)? Sampled every half metre, the ends left out (the two stand where they stand).
   */
  sightClear(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az), n = Math.floor(d / 0.5);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (t * d < 0.4 || (1 - t) * d < 0.4) continue;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (this.groundAt(x, z) === TownGround.Building && this.solid(x, z, 0)) return false;
    }
    return true;
  }

  /** Each building's roof (by id), and the buildings by ROOF_CELL (made when first asked for). */
  private roofs: Roof[] | null = null;
  private roofGrid: Map<number, number[]> | null = null;

  /**
   * The underside of the roof over (x, z), world y: a building's slopes and their eaves (and a temple's), -Infinity
   * where no roof is. What falls from the sky stops there (render/weather: no rain inside a house seen through its door).
   */
  roofOver(x: number, z: number): number {
    if (!this.near(x, z, ROOF_EAVE)) return -Infinity;
    if (!this.roofs) this.indexRoofs();
    const ids = this.roofGrid!.get(roofSlot(Math.floor(x / ROOF_CELL), Math.floor(z / ROOF_CELL)));
    let top = -Infinity;
    if (ids) for (const id of ids) top = Math.max(top, roofAt(this.roofs![id], this.plan.buildings[id], x, z));
    return top;
  }

  private indexRoofs(): void {
    this.roofs = this.plan.buildings.map(roofOf);
    this.roofGrid = new Map();
    for (const b of this.plan.buildings) {
      const r = Math.hypot(b.hu, b.hv) + 1 + ROOF_EAVE;
      for (let i = Math.floor((b.cx - r) / ROOF_CELL); i <= Math.floor((b.cx + r) / ROOF_CELL); i++)
        for (let j = Math.floor((b.cz - r) / ROOF_CELL); j <= Math.floor((b.cz + r) / ROOF_CELL); j++) {
          const k = roofSlot(i, j);
          const list = this.roofGrid.get(k);
          if (list) list.push(b.id); else this.roofGrid.set(k, [b.id]);
        }
    }
  }

  /** Is the point within reach of the town (its raster bounds grown by `margin`)? */
  near(x: number, z: number, margin: number): boolean {
    return x > this.x0 - margin && z > this.z0 - margin && x < this.x0 + this.nx * TOWN_RASTER + margin && z < this.z0 + this.nz * TOWN_RASTER + margin;
  }

  private rasterise(): void {
    const p = this.plan;
    // The farmland first: open ground, the fields on it, the farmsteads' grounds and yards. Round a hamlet
    // or village all of it is cleared, not only the furlongs (its few fields would stand in the wood).
    const small = this.decision.size === 'waystation' || this.decision.size === 'hamlet' || this.decision.size === 'village';
    if (small) this.fill(p.farmEdge, TownGround.Farmland);
    for (const f of p.furlongs) this.fill(f, TownGround.Farmland);
    for (const fm of p.farms) {
      const ids = [fm.house, fm.barn, fm.stable].filter((i) => i >= 0);
      this.fill(hull([...ids.flatMap((i) => p.buildings[i].poly), ...p.paddocks[fm.paddock].poly, ...fm.yard], 6), TownGround.Farmland);
    }
    for (const f of p.fields) this.fill(f.poly, TownGround.Field, f.id + 1);
    for (const fm of p.farms) this.fill(fm.yard, TownGround.Yard);
    if (small) {
      // A hamlet's or village's blocks are wide: inside the outline it is open ground (kept grass, no
      // wood), the plots round the houses its yards and gardens.
      this.fill(p.outline, TownGround.Farmland);
      for (const l of p.lots) this.fill(l.poly, TownGround.Yard);
    } else this.fill(p.outline, TownGround.Yard);
    // Roads are cobbled in town; out in the fields they are earth, like the farm tracks.
    for (const s of p.streets) {
      const pts = s.closed ? [...s.pts, s.pts[0], s.pts[1]] : s.pts;
      if (s.kind === 'path') { this.stroke(pts, s.width / 2, TownGround.Path); continue; }
      if (s.kind !== 'road') { this.stroke(pts, s.width / 2, TownGround.Street); continue; }
      for (let k = 0; k + 3 < pts.length; k += 2) {
        const inside = pointInPoly(p.outline, (pts[k] + pts[k + 2]) / 2, (pts[k + 1] + pts[k + 3]) / 2);
        this.stroke(pts.slice(k, k + 4), s.width / 2, inside ? TownGround.Street : TownGround.Path);
      }
    }
    this.fill(p.market, TownGround.Market);
    // A capital's seat of rule stands in a paved court.
    if (p.seatGrounds) this.fill(p.seatGrounds.outer, TownGround.Market);
    for (const b of p.buildings) this.fill(b.poly, TownGround.Building);
    // Before each door the ground is trodden bare, out to where people come and go (and nothing grows on it, nor
    // a tree's crown over it): only on yard and open ground, never over a street, a house or a field.
    for (const b of p.buildings) {
      const ax = b.cx - b.vx * (b.hv + 0.1), az = b.cz - b.vz * (b.hv + 0.1);
      this.stroke([ax, az, ax - b.vx * DOORSTEP, az - b.vz * DOORSTEP], 0.8, TownGround.Path, (g) => g === TownGround.Yard || g === TownGround.Farmland);
    }
  }

  /** Every cell whose middle lies in the polygon gets `v` (and the field id `field`, if given). */
  private fill(poly: ArrayLike<number>, v: TownGround, field = 0): void {
    const n = poly.length >> 1;
    let z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < n; k++) { z0 = Math.min(z0, poly[k * 2 + 1]); z1 = Math.max(z1, poly[k * 2 + 1]); }
    const j0 = Math.max(0, Math.floor((z0 - this.z0) / TOWN_RASTER)), j1 = Math.min(this.nz - 1, Math.ceil((z1 - this.z0) / TOWN_RASTER));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * TOWN_RASTER;
      xs.length = 0;
      for (let k = 0; k < n; k++) {
        const ax = poly[k * 2], az = poly[k * 2 + 1], bx = poly[((k + 1) % n) * 2], bz = poly[((k + 1) % n) * 2 + 1];
        if ((az <= z) !== (bz <= z)) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - this.x0) / TOWN_RASTER - 0.5)), i1 = Math.min(this.nx - 1, Math.floor((xs[k + 1] - this.x0) / TOWN_RASTER - 0.5));
        for (let i = i0; i <= i1; i++) { this.cells[i + j * this.nx] = v; this.fieldIds[i + j * this.nx] = field; }
      }
    }
  }

  /** Every cell within `half` of the polyline gets `v` (with `over`: only where the ground was such). */
  private stroke(pts: ArrayLike<number>, half: number, v: TownGround, over?: (g: TownGround) => boolean): void {
    for (let k = 0; k + 3 < pts.length; k += 2) {
      const ax = pts[k], az = pts[k + 1], bx = pts[k + 2], bz = pts[k + 3];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - half - this.x0) / TOWN_RASTER)), i1 = Math.min(this.nx - 1, Math.ceil((Math.max(ax, bx) + half - this.x0) / TOWN_RASTER));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - half - this.z0) / TOWN_RASTER)), j1 = Math.min(this.nz - 1, Math.ceil((Math.max(az, bz) + half - this.z0) / TOWN_RASTER));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = this.x0 + (i + 0.5) * TOWN_RASTER, z = this.z0 + (j + 0.5) * TOWN_RASTER;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const ex = ax + dx * t - x, ez = az + dz * t - z;
        if (ex * ex + ez * ez <= half * half && (!over || over(this.cells[i + j * this.nx] as TownGround))) { this.cells[i + j * this.nx] = v; this.fieldIds[i + j * this.nx] = 0; }
      }
    }
  }
}

/** The convex hull of points (x, z, ...), grown by `grow` m (each corner pushed out from the middle). */
function hull(pts: number[], grow: number): number[] {
  const p: [number, number][] = [];
  for (let i = 0; i < pts.length; i += 2) p.push([pts[i], pts[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  const h = [...lo.slice(0, -1), ...hi.slice(0, -1)];
  const cx = h.reduce((s, q) => s + q[0], 0) / h.length, cz = h.reduce((s, q) => s + q[1], 0) / h.length;
  return h.flatMap(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / d) * grow, z + ((z - cz) / d) * grow]; });
}

/** A town's plan (AG settlement planTown, the one planner for every size), on the land as settled. */
/** The town of this id among `towns` (undefined: none). */
/** A building's roof in its own frame (u along the street, v into the plot; houseShape's a and b). */
interface Roof {
  /** The walls' top (world y), the slopes' rise per metre, and the roof's reach either way along u and v. */
  readonly y: number;
  readonly pitch: number;
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
  readonly ridgeAlongU: boolean;
  readonly hip: boolean;
  /** How far the eaves stand out past the walls (m). */
  readonly eave: number;
}

/** The widest eave and verge (m) past a building's walls (thatch's; settlement's building.ts), and the roofs' index cell (m). */
const ROOF_EAVE = 0.6, ROOF_CELL = 16;
const roofSlot = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

function roofOf(b: TownBuilding): Roof {
  const S = houseShape(b), eave = b.cover === 'thatch' ? 0.6 : 0.42, verge = 0.3;
  const ue = b.ridgeAlongU ? verge : eave, ve = b.ridgeAlongU ? eave : verge;
  const P = b.ridgeAlongU ? b.hu : (S.back - S.front) / 2, Q = b.ridgeAlongU ? (S.back - S.front) / 2 : b.hu;
  return { y: b.floorY + S.top, pitch: b.pitch, u0: -b.hu - ue, u1: b.hu + ue, v0: S.front - ve, v1: S.back + ve, ridgeAlongU: b.ridgeAlongU, hip: b.roof === 'hip' && P > Q * 0.6, eave };
}

/** The roof's underside at (x, z) (world y; the slopes rise from the walls' top), -Infinity off it. */
function roofAt(r: Roof, b: TownBuilding, x: number, z: number): number {
  const [u, v] = toLocalOf(b, x, z);
  if (u < r.u0 || u > r.u1 || v < r.v0 || v > r.v1) return -Infinity;
  const cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2, hu = (r.u1 - r.u0) / 2, hv = (r.v1 - r.v0) / 2;
  // Up from the eaves (q: across the ridge) to the ridge; a hip roof also from its ends (p: along it).
  const [p, P, q, Q] = r.ridgeAlongU ? [u - cu, hu, v - cv, hv] : [v - cv, hv, u - cu, hu];
  const rise = Math.min(Q - Math.abs(q), r.hip ? P - Math.abs(p) : Infinity);
  // (The slopes start at the eave's edge, below the walls' top by the eave's drop.)
  return r.y + (rise - r.eave) * r.pitch;
}

export function townById(towns: readonly Town[], id: string): Town | undefined {
  return towns.find((t) => t.decision.id === id);
}

/** The towns with a harbour (S2). */
export function harbourTowns(towns: readonly Town[]): Town[] {
  return towns.filter((t) => t.decision.harbour);
}

/** Is (x, z) within `within` m of one of these harbour towns (their moorings)? */
export function byHarbour(harbours: readonly Town[], x: number, z: number, within: number): boolean {
  return harbours.some((w) => Math.hypot(w.decision.x - x, w.decision.z - z) < within);
}

/** A settlement's plan is drawn again with another seed (up to this many times) while it has no house on it. */
const REPLANS = 4;

/**
 * A settlement's plan: one with nobody's house on it (its lots fell where no house would stand: a bank, a road's
 * bend) is no settlement, and is drawn again with a seed of its own, the same every time. A plan that had houses
 * the first time is never drawn again (every world laid out so far stays as it was).
 */
export function townPlanOf(d: TownSite, t: Terrain): TownPlan {
  let plan = planOnce(d, t, d.seed ?? t.seed);
  for (let k = 1; k <= REPLANS && !plan.buildings.length; k++) plan = planOnce(d, t, deriveSeed(d.seed ?? t.seed, 'replan', k));
  return plan;
}

function planOnce(d: TownSite, t: Terrain, seed: number): TownPlan {
  return planTown({ grow: GROW, growMost: GROW_MOST, growHeight: GROW_HEIGHT, seed, size: d.size, x: d.x, z: d.z, radius: d.radius, height: t.height.bind(t), water: t.waterDepth.bind(t), farmland: d.size !== 'waystation', ...(d.harbour ? { harbour: d.harbour } : {}), ...(d.roads ? { roads: [...d.roads] } : {}) });
}

/** A building's key among every town's (building ids count from 0 in each town). */
export const houseKey = (town: string, building: number): string => `${town}#${building}`;

/** Where a hero starts in a town (a new game, the loop check): on its market or green, a few steps from the middle. */
export function marketStart(plan: TownPlan): { x: number; z: number } {
  const [x, z] = polyCentroid(plan.market);
  return { x: x + 5, z: z + 4 };
}

/** How far from the market's middle a new hero stands (m), nearest first, and how far ahead their way must be open. */
const START_STEPS = [8, 9, 10, 11, 12, 7] as const;
const START_AHEAD = 14;
/** Room behind the hero for the camera (m), and the steps further out tried for it when the near ones have none. */
const START_BEHIND = 5;
const START_FURTHER = [13, 14, 15, 16] as const;
/** Room round the hero and either side of their way ahead (m). */
const START_ROOM = 1.6;

/**
 * Where a new hero stands and looks (plan P12): a few steps out on a road that leaves the market, looking down it,
 * the open way ahead; of the roads, the one leading most nearly towards `towards` (the first home the map names),
 * so the smithy is ahead. Nothing in town stands at the spot or in the first 14 m of the way. `look` is a unit
 * direction. Without such a road: the market spot, looking towards `towards`.
 */
export function heroStart(plan: TownPlan, towards: { x: number; z: number } | null): { x: number; z: number; look: [number, number] | null } {
  const [cx, cz] = polyCentroid(plan.market);
  const want = towards ? norm2(towards.x - cx, towards.z - cz) : null;
  const clear = (x: number, z: number) => !plan.fixtures.some((f) => fixtureBlocks(f, x, z, START_ROOM) || Math.hypot(f.x - x, f.z - z) < START_ROOM + 0.4)
    && !plan.buildings.some((b) => { const [u, v] = toLocalOf(b, x, z); return Math.abs(u) < b.hu + START_ROOM && Math.abs(v) < b.hv + START_ROOM; });
  // Behind the hero only the camera's own room is wanted (the well may stand close behind).
  const roomy = (x: number, z: number) => !plan.fixtures.some((f) => fixtureBlocks(f, x, z, 0.5))
    && !plan.buildings.some((b) => { const [u, v] = toLocalOf(b, x, z); return Math.abs(u) < b.hu + 0.5 && Math.abs(v) < b.hv + 0.5; });
  let best: { x: number; z: number; look: [number, number]; score: number } | null = null;
  for (const st of plan.streets) {
    if (st.closed || st.kind === 'track' || st.pts.length < 4) continue;
    const pts = st.pts, n = pts.length >> 1;
    // From the end that starts at the market.
    const first = Math.hypot(pts[0] - cx, pts[1] - cz) <= Math.hypot(pts[(n - 1) * 2] - cx, pts[(n - 1) * 2 + 1] - cz);
    const nth = (i: number): [number, number] => { const k = first ? i : n - 1 - i; return [pts[k * 2], pts[k * 2 + 1]]; };
    if (Math.hypot(nth(0)[0] - cx, nth(0)[1] - cz) > 15) continue;
    // On this road the first open spot, and better one with room behind it too, where the camera stands (a market
    // stall's awning there hid the hero).
    let spot: { x: number; z: number; look: [number, number] } | null = null;
    for (const step of [...START_STEPS, ...START_FURTHER]) {
      const p = pointOut(nth, n, cx, cz, step);
      if (!p) continue;
      const look = norm2(p.ax - p.x, p.az - p.z);
      if (!clear(p.x, p.z)) continue;
      let open = true;
      for (let d = 1; d <= START_AHEAD && open; d += 1) open = clear(p.x + look[0] * d, p.z + look[1] * d);
      if (!open) continue;
      let room = true;
      for (let d = 1; d <= START_BEHIND && room; d += 1) room = roomy(p.x - look[0] * d, p.z - look[1] * d);
      if (!spot && START_STEPS.includes(step as typeof START_STEPS[number])) spot = { x: p.x, z: p.z, look };
      if (room) { spot = { x: p.x, z: p.z, look }; break; }
    }
    if (spot) {
      const score = want ? spot.look[0] * want[0] + spot.look[1] * want[1] : 0;
      if (!best || score > best.score + 1e-9) best = { ...spot, score };
    }
  }
  if (best) return { x: best.x, z: best.z, look: best.look };
  const m = marketStart(plan);
  return { ...m, look: towards ? norm2(towards.x - m.x, towards.z - m.z) : null };
}

const norm2 = (x: number, z: number): [number, number] => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

/** The first point on a polyline `step` m from (cx, cz), with a point a few metres further along it (its way on). */
function pointOut(nth: (i: number) => [number, number], n: number, cx: number, cz: number, step: number): { x: number; z: number; ax: number; az: number } | null {
  for (let i = 1; i < n; i++) {
    const [ax, az] = nth(i - 1), [bx, bz] = nth(i);
    const da = Math.hypot(ax - cx, az - cz), db = Math.hypot(bx - cx, bz - cz);
    if (da <= step && db >= step) {
      const t = db - da > 1e-6 ? (step - da) / (db - da) : 0, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      // The way on: the polyline a few metres further, else straight out from the middle.
      for (let j = i; j < Math.min(n, i + 8); j++) { const [qx, qz] = nth(j); if (Math.hypot(qx - x, qz - z) >= 4) return { x, z, ax: qx, az: qz }; }
      return { x, z, ax: x + (x - cx), az: z + (z - cz) };
    }
  }
  return null;
}

/**
 * The plan without the fixtures (fish stalls, crates) that stood on a stretch of quay left out where running water comes
 * out under it (world/bridges.ts quayGaps): they would stand on the bare strand. The same plan when nothing is left out.
 */
function offDroppedQuay(plan: TownPlan, hydro: Hydrology): TownPlan {
  const h = plan.harbour;
  if (!h) return plan;
  const gaps = quayGaps(h, hydro);
  if (!gaps.length) return plan;
  const rings = quayRings(h, gaps);
  const fixtures = plan.fixtures.filter((f) => !pointInPoly(h.quay, f.x, f.z) || rings.some((r) => pointInPoly(r, f.x, f.z)));
  return fixtures.length === plan.fixtures.length ? plan : { ...plan, fixtures };
}

/** A street is looked at for brooks every this many m; one running along a brook keeps this far (m) from its water. */
const BROOK_LOOK = 2, BROOK_CLEAR = 0.5;
/** A street's point this near another street is where they meet (m): it is not moved. */
const JOIN_KEEP = 4;
const nearLine = (p: readonly number[], x: number, z: number, r: number): boolean => {
  for (let k = 0; k + 1 < p.length; k += 2) if (Math.hypot(p[k] - x, p[k + 1] - z) < r) return true;
  return false;
};
/** A stretch of street in the water runs along it (rather than over it) where its course is this near the flow's (cosine). */
const BROOK_ALONG = 0.7;
/** A bank a street is moved onto rises at most this much across it (rise over run: as steep as a bridge's way up). */
const BANK_STEEP = 0.3;

/** Which side of the flow (x, z) lies on at water `w`: 1 its left, -1 its right. */
function sideOf(w: { cx: number; cz: number; fx: number; fz: number }, x: number, z: number): 1 | -1 {
  return -w.fz * (x - w.cx) + w.fx * (z - w.cz) >= 0 ? 1 : -1;
}

/**
 * The street `laid` with the points of `even` (it resampled evenly from end to end) that `shifted` marks in place of the
 * stretch they stand for: elsewhere the street keeps its own points, so only where it was moved does its course change.
 */
function withMoved(laid: readonly number[], even: readonly number[], shifted: Uint8Array): number[] {
  const n = laid.length >> 1, m = even.length >> 1, along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(laid[i * 2] - laid[i * 2 - 2], laid[i * 2 + 1] - laid[i * 2 - 1]));
  const step = along[n - 1] / (m - 1), keep: [number, number, number][] = [], gone: [number, number][] = [];
  // Each moved stretch with the even points either side of it (on the street as laid): what lay between them goes.
  for (let k = 0; k < m; k++) {
    if (!shifted[k] || shifted[k - 1]) continue;
    let e = k;
    while (e + 1 < m && shifted[e + 1]) e++;
    const a = Math.max(0, k - 1), b = Math.min(m - 1, e + 1);
    gone.push([a * step, b * step]);
    for (let q = a; q <= b; q++) keep.push([q * step, even[q * 2], even[q * 2 + 1]]);
  }
  for (let i = 0; i < n; i++) if (!gone.some(([a, b]) => along[i] >= a && along[i] <= b)) keep.push([along[i], laid[i * 2], laid[i * 2 + 1]]);
  return keep.sort((p, q) => p[0] - q[0]).flatMap(([, x, z]) => [x, z]);
}

/**
 * `plan` with every stretch of street that runs along a brook or river in its water moved out onto the bank beside it
 * (the planner lays its streets on the land without the brooks: a lane following a brook's valley ran down its bed).
 * Over the water a street goes on as laid (its bridge carries it); its ends stay where they are (a road out joins the
 * land's road there). The bank nearer the street, else the other; where a house stands on both, it stays.
 */
function offBrooks(plan: TownPlan, hydro: Hydrology, height: (x: number, z: number) => number): TownPlan {
  let changed = false;
  const streets = plan.streets.map((st) => {
    const n = st.pts.length >> 1;
    if (n < 2) return st;
    const pts = resample(st.pts, BROOK_LOOK), m = pts.length >> 1, half = st.width / 2;
    // In the water where its middle comes as near it as a bridge would be laid over it (BRIDGE_REACH: read here, not
    // at load, as bridges.ts and this module import each other): moved out, its whole width clear by BROOK_CLEAR.
    const wet = Array.from({ length: m }, (_, k) => {
      const w = crossedWater(hydro, pts[k * 2], pts[k * 2 + 1], WET, BRIDGE_REACH);
      return w.river ? { ...w, out: w.half + half + BROOK_CLEAR + 0.1 } : null;
    });
    if (!wet.some((w) => w)) return st;
    // The points running along the water, each with its side of the flow (+1 left, -1 right).
    const side = new Float64Array(m);
    for (let k = 1; k < m - 1; k++) {
      const w = wet[k];
      if (!w) continue;
      // Along the water here: the street's own course against the flow.
      const dx = pts[k * 2 + 2] - pts[k * 2 - 2], dz = pts[k * 2 + 3] - pts[k * 2 - 1], dl = Math.hypot(dx, dz), fl = Math.hypot(w.fx, w.fz);
      if (!dl || !fl || Math.abs(dx * w.fx + dz * w.fz) / (dl * fl) < BROOK_ALONG) continue;
      const x = pts[k * 2], z = pts[k * 2 + 1];
      // (Where another street meets it, the crossing stays: moved, the streets would no longer join.)
      if (plan.streets.some((o) => o !== st && nearLine(o.pts, x, z, JOIN_KEEP))) continue;
      side[k] = sideOf(w, x, z);
    }
    // Each stretch along the water onto one bank (the one most of it is nearer), not from bank to bank as the street
    // wanders over the channel: the other only where a house stands on that one.
    // Room on the bank there: no house in the way, and ground that lies level enough across the street to walk.
    const bankFor = (px: number, pz: number, nx: number, nz: number): boolean =>
      !plan.buildings.some((b) => { const [u, v] = toLocalOf(b, px, pz); return Math.abs(u) < b.hu + half && Math.abs(v) < b.hv + half; }) &&
      Math.abs(height(px + nx * half, pz + nz * half) - height(px - nx * half, pz - nz * half)) <= BANK_STEEP * 2 * half;
    let moved = false;
    const shifted = new Uint8Array(m);
    for (let k = 1; k < m - 1; ) {
      if (!side[k]) { k++; continue; }
      let e = k, lean = 0;
      for (; e < m - 1 && side[e]; e++) lean += Math.sign(side[e]);
      // The side the street comes from and goes on to: where both are one, it keeps to that bank; else it crosses
      // straight over at the end of the stretch (a crossing at a slant along the flow gets no bridge).
      const from = sideOf(wet[k]!, pts[k * 2 - 2], pts[k * 2 - 1]), to = sideOf(wet[e - 1]!, pts[e * 2], pts[e * 2 + 1]);
      const bank = from === to ? from : lean >= 0 ? 1 : -1, first = k;
      for (; k < e; k++) {
        const w = wet[k]!, fl = Math.hypot(w.fx, w.fz), nx = -w.fz / fl, nz = w.fx / fl;
        for (const s of [bank, -bank]) {
          const px = w.cx + nx * s * w.out, pz = w.cz + nz * s * w.out;
          if (!bankFor(px, pz, nx, nz)) continue;
          pts[k * 2] = px; pts[k * 2 + 1] = pz; shifted[k] = 1; moved = true;
          break;
        }
      }
      // Over: the last point (or the first) across from the one before it (after it).
      const over = (at: number, by: number, s: number) => {
        if (!shifted[by]) return;
        const w = wet[by]!, fl = Math.hypot(w.fx, w.fz), nx = -w.fz / fl, nz = w.fx / fl, px = w.cx + nx * s * w.out, pz = w.cz + nz * s * w.out;
        if (bankFor(px, pz, nx, nz)) { pts[at * 2] = px; pts[at * 2 + 1] = pz; shifted[at] = 1; }
      };
      if (e - first >= 3 && to !== bank) over(e - 1, e - 2, to);
      if (e - first >= 3 && from !== bank) over(first, first + 1, from);
    }
    if (!moved) return st;
    changed = true;
    return { ...st, pts: withMoved(st.pts, pts, shifted) };
  });
  return changed ? { ...plan, streets } : plan;
}
