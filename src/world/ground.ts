/**
 * The ground under a body (docs/ARCHITECTURE.md, the movement seam): the one answer to "can one stand and walk here",
 * asked by everyone who moves (the people of the towns, travellers, adventurers, beasts, monsters). Water is the land's
 * (world/hydro.ts) and its bridges' (world/bridges.ts); nobody outside the land's own layout asks those directly
 * (tools/guards/rules.json "water outside ground").
 */
import { crossedWater, type Bridges } from './bridges';
import { emptyWater, type Hydrology } from './hydro';
import { routeRound, type RouteBounds, type RouteGrid } from './routes';

/** Where Ground looks: the land's water, its bridges (laid when first asked) and its open water's depth. */
export interface GroundSource {
  readonly hydro: Hydrology;
  readonly bridges: Bridges;
  /** Depth of open water (sea, lake, river, pond) at (x, z): Terrain.waterDepth. */
  waterDepth(x: number, z: number): number;
  /** The land's height at (x, z). */
  height(x: number, z: number): number;
}

/** One per land, made by Terrain (`terrain.ground`); it asks the land as it stands (its bridges as laid now). */
export class Ground {
  private readonly probe = emptyWater();

  constructor(private readonly land: GroundSource) {}

  /**
   * Whether (x, z) lies in running water, a brook or a river (or within `margin` m of its edge; negative: that far
   * into it), where no bridge's deck carries one over: no one walks there.
   */
  wading(x: number, z: number, margin = 0): boolean {
    return crossedWater(this.land.hydro, x, z, this.probe, margin).river && this.land.bridges.deckTop(x, z) === null;
  }

  /** A bridge's deck top at (x, z) (world y; with `y`, the deck nearest it), null off every deck: a floor over the water. */
  deck(x: number, z: number, y?: number): number | null {
    return this.land.bridges.deckTop(x, z, y);
  }

  /** Whether a body of radius `r` (feet at `y`) at (x, z) on a deck walks into its parapet: a wall at a bridge's side. */
  side(x: number, z: number, r: number, y?: number): boolean {
    return this.land.bridges.sideAt(x, z, r, y);
  }

  /** Depth of the water at (x, z) (sea, lake, river, pond or brook; 0 on dry land), bridges or none: what swims there swims in. */
  swimDepth(x: number, z: number): number {
    const brook = crossedWater(this.land.hydro, x, z, this.probe).river ? this.probe.depth : 0;
    return Math.max(this.land.waterDepth(x, z), brook);
  }

  /** The water a walker at (x, z) stands in (m; 0 on dry land and on a bridge's deck): what one keeps out of. */
  underfoot(x: number, z: number): number {
    return this.deck(x, z) === null ? this.swimDepth(x, z) : 0;
  }

  /** What a walker at (x, z) stands on: a bridge's deck where one is, else the land as `land` gives it. */
  standOn(x: number, z: number, land: (x: number, z: number) => number): number {
    return this.deck(x, z) ?? land(x, z);
  }

  /**
   * The way on foot over the open land from (ax, az) to (bx, bz) (out to a camp, beyond a town's streets): round the
   * water a walker would stand in and up no slope steeper than OPEN_STEEP, over the bridges (world/routes.ts). The
   * points after (ax, az); straight on where no way is found within OPEN_GRID's reach.
   */
  way(ax: number, az: number, bx: number, bz: number): number[] {
    const key = `${Math.round(ax)},${Math.round(az)},${Math.round(bx)},${Math.round(bz)}`;
    let w = this.ways.get(key);
    if (!w) {
      w = this.legShut(ax, az, bx, bz) ? routeRound(ax, az, bx, bz, this.open, OPEN_GRID) ?? [bx, bz] : [bx, bz];
      this.ways.set(key, w);
    }
    return w;
  }

  private readonly ways = new Map<string, number[]>();

  /** Whether a straight leg goes through water one would stand in, or up a slope too steep to walk (looked at every OPEN_LOOK m, a body's breadth across). */
  private legShut(ax: number, az: number, bx: number, bz: number): boolean {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / OPEN_LOOK)), ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1);
    let h = this.land.height(ax, az);
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (this.underfoot(x, z) > 0 || this.underfoot(x - uz * OPEN_BODY, z + ux * OPEN_BODY) > 0 || this.underfoot(x + uz * OPEN_BODY, z - ux * OPEN_BODY) > 0) return true;
      const hh = this.deck(x, z) ?? this.land.height(x, z);
      if (Math.abs(hh - h) > OPEN_STEEP * (L / n)) return true;
      h = hh;
    }
    return false;
  }

  /** The open land as the way-finder sees it: the water one would stand in waded only where there is no way round. */
  private readonly open: RouteBounds = {
    toll: (x, z) => {
      const u = this.underfoot(x, z);
      return u <= 0 ? 0 : u > OPEN_SWIM ? Infinity : OPEN_WADE;
    },
    height: (x, z) => this.deck(x, z) ?? this.land.height(x, z),
  };

}

/** Steeper than this (rise over run) one does not walk up or down. */
const OPEN_STEEP = 1;
/** The open land is searched on cells of this many m, this far round the ends, over at most this many cells. */
const OPEN_GRID: RouteGrid = { cell: 2, reach: 100, most: 40000, corners: true, greed: 1.5, steep: OPEN_STEEP, climb: 3 };
/** A metre waded counts for this many more walked (a way round by a bridge is taken first); deeper than OPEN_SWIM (m) is no way. */
const OPEN_WADE = 25, OPEN_SWIM = 0.8;
/** A straight leg over the open land is looked at every this many m, and this far to either side of it (a body's breadth). */
const OPEN_LOOK = 0.5, OPEN_BODY = 0.4;
