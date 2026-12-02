/**
 * The layout's settlements in the game (step 1d): each one's buildings meshed in a terrain worker once the hero comes
 * within a walk and drawn (render/town/TownView.ts), let go again far behind; the terrain's town masks (its streets,
 * market, yards and fields, materials/townGround.ts) moved to the settlement the camera is nearest. The walker cannot
 * go through a building, a fixture out of doors or a paddock's fence. Houses stay shut. The bridges where the ways cross
 * the water are drawn near the camera (render/town/BridgeView.ts) and walked on.
 */
import type { Vector3 } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import type { Terrain } from '../world/terrain';
import { TOWN_RASTER, type Town } from '../world/town';
import type { TownCellMesh } from '../world/townMesh';
import { inWindow, maskWindow } from '../world/townMask';
import { TownView } from '../render/town/TownView';
import { BridgeView } from '../render/town/BridgeView';
import { moveTownMasks, townMaskSize, useTownMasks } from '../render/materials/townGround';

/** A settlement's buildings are drawn once the camera is this near its farmland's edge (m), and let go beyond `DROP`. */
const DRAW = 1400, DROP = 2200;

interface Place {
  readonly town: Town;
  /** Half its raster's diagonal (m): how far its farmland reaches from its raster's middle. */
  readonly reach: number;
  readonly cx: number;
  readonly cz: number;
  view: TownView | null;
  meshing: boolean;
}

export interface TownJobs {
  townMeshes(id: string): Promise<TownCellMesh[]>;
  townMask(id: string, w: number, h: number, i0?: number, j0?: number): Promise<Uint8Array>;
}

export class Settlements {
  private readonly places: Place[];
  /** The settlement the masks show, and the cell of its raster they start at. */
  private masked: { place: Place; at: [number, number] } | null = null;
  private baking = false;
  /** The bridges over the brooks and rivers the ways cross (laid out with the land: its first ask lays them out). */
  private readonly bridges: BridgeView;

  constructor(private readonly stage: Stage, private readonly terrain: Terrain, private readonly jobs: TownJobs) {
    this.places = terrain.towns.map((town) => {
      const w = town.nx * TOWN_RASTER, h = town.nz * TOWN_RASTER;
      return { town, reach: Math.hypot(w, h) / 2, cx: town.x0 + w / 2, cz: town.z0 + h / 2, view: null, meshing: false };
    });
    this.bridges = new BridgeView(stage, terrain.bridges.list);
  }

  /**
   * The masks' texture, before the warm-up builds the terrain shader: sized for the biggest settlement (the others'
   * masks move into it), showing the start town.
   */
  useMasks(): void {
    if (!this.places.length) return;
    const big = this.places.reduce((a, p) => (p.town.nx * p.town.nz > a.town.nx * a.town.nz ? p : a));
    useTownMasks(big.town);
    this.masked = { place: big, at: [0, 0] };
  }

  /** Every frame, where the camera is: near settlements meshed and drawn (one at a time), far ones let go, the masks moved. */
  drawNear(cam: Vector3): void {
    let nearest: Place | null = null, best = Infinity;
    for (const p of this.places) {
      const d = Math.max(0, Math.hypot(cam.x - p.cx, cam.z - p.cz) - p.reach);
      if (d < best) { best = d; nearest = p; }
      if (p.view && d > DROP) { p.view.takeDown(); p.view = null; }
      else if (!p.view && !p.meshing && d < DRAW) this.meshPlace(p, cam);
      p.view?.update(cam);
    }
    if (nearest) this.moveMasks(nearest, cam);
    this.bridges.showNear(cam);
  }

  private meshPlace(p: Place, cam: Vector3): void {
    if (this.places.some((q) => q.meshing)) return;
    p.meshing = true;
    void this.jobs.townMeshes(p.town.decision.id).then(async (cells) => {
      const view = new TownView(this.stage, p.town.decision.id);
      await view.show(cells, cam);
      p.view = view;
    }, (e: unknown) => console.warn(`meshing ${p.town.decision.id}:`, e)).finally(() => { p.meshing = false; });
  }

  /** The masks to the settlement the camera is nearest (or a window of it round the camera, for one bigger than they are). */
  private moveMasks(p: Place, cam: Vector3): void {
    if (this.baking) return;
    const [w, h] = townMaskSize(), t = p.town;
    if (this.masked?.place === p && inWindow(t, this.masked.at, w, h, cam.x, cam.z)) return;
    const at = maskWindow(t, w, h, cam.x, cam.z);
    this.baking = true;
    void this.jobs.townMask(t.decision.id, w, h, at[0], at[1]).then((data) => {
      moveTownMasks(t.x0 + at[0] * TOWN_RASTER, t.z0 + at[1] * TOWN_RASTER, data);
      this.masked = { place: p, at };
    }, (e: unknown) => console.warn(`masks of ${t.decision.id}:`, e)).finally(() => { this.baking = false; });
  }

  /** Is a body of radius `r` at (x, z) against a building, a fixture out of doors, a paddock's fence or a bridge's parapet (its walls from below)? */
  standsAgainst(x: number, z: number, r: number, y?: number, height?: (x: number, z: number) => number): boolean {
    // A building's ground: its walls (an open one's doorway and floor inside are walked through and on).
    if (this.terrain.bridges.sideAt(x, z, r, y)) return true;
    return this.anyTown(x, z, r, (t) => t.againstBuilding(x, z, r, y) || !!t.fixtureAt(x, z, r, y, height) || t.fenced(x, z, r));
  }

  /** Whether a building's walls stand within `r` of (x, z) (at the storey of `y`): what hides one from sight (fences, wells, stalls and furniture do not). */
  wallsAt(x: number, z: number, r: number, y?: number): boolean {
    return this.anyTown(x, z, r, (t) => t.hidesFromSight(x, z, r, y));
  }

  /** Whether a floor lies between (ax, ay, az) and (bx, by, bz): one of them upstairs in an open building, the other not on that storey. */
  floorBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    let a: string | null = null, b: string | null = null;
    this.anyTown(ax, az, 0, (t) => (a = t.storeyIn(ax, az, ay)) !== null);
    this.anyTown(bx, bz, 0, (t) => (b = t.storeyIn(bx, bz, by)) !== null);
    const up = (k: string | null) => k !== null && !k.endsWith(':0');
    return a !== b && (up(a) || up(b));
  }

  /** Whether `test` holds for any settlement whose ground reaches within `r` of (x, z). */
  private anyTown(x: number, z: number, r: number, test: (t: Place['town']) => boolean): boolean {
    for (const p of this.places) {
      const t = p.town;
      if (x < t.x0 - r || z < t.z0 - r || x > t.x0 + t.nx * TOWN_RASTER + r || z > t.z0 + t.nz * TOWN_RASTER + r) continue;
      if (test(t)) return true;
    }
    return false;
  }

  /**
   * The floor built at (x, z): steps before a door, an open building's floor and stairs inside, the quay, a bridge's
   * deck (null: the land's). With the feet at `y`, upstairs the storey they have climbed to.
   */
  floorAt(x: number, z: number, y?: number): number | null {
    for (const p of this.places) {
      const f = p.town.stand(x, z, y);
      if (f !== null) return f;
    }
    // Out on the land: a road's bridge.
    return this.terrain.bridges.deckTop(x, z, y);
  }

  /** The HUD's part: settlements drawn. */
  get townsDrawn(): string {
    return `towns ${this.places.filter((p) => p.view).length}/${this.places.length} ${this.bridges.drawn}`;
  }
}
