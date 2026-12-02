/**
 * The ground under a body (docs/ARCHITECTURE.md, the movement seam): the one answer to "can one stand and walk here",
 * asked by everyone who moves (the people of the towns, travellers, adventurers, beasts, monsters). Water is the land's
 * (world/hydro.ts) and its bridges' (world/bridges.ts); nobody outside the land's own layout asks those directly
 * (tools/guards/rules.json "water outside ground").
 */
import { crossedWater, type Bridges } from './bridges';
import { emptyWater, type Hydrology } from './hydro';

/** Where Ground looks: the land's water, its bridges (laid when first asked) and its open water's depth. */
export interface GroundSource {
  readonly hydro: Hydrology;
  readonly bridges: Bridges;
  /** Depth of open water (sea, lake, river, pond) at (x, z): Terrain.waterDepth. */
  waterDepth(x: number, z: number): number;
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
}
