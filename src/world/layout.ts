/**
 * What stands on the land (plan A2), laid out once from the seed and never changed while the game runs. Nothing in it
 * was put there for the player: it is the ground truth every participant of the world shares. Plain data, the same
 * on the main thread and in every worker, since each lays it out from the same seed.
 *
 * world/land.ts lays it out: the basin's sealed passes and the monster camps (phase 1, docs/design/implementation-plan.md).
 */
import type { SettlementSize } from '@futuremagic/settlement';
import type { ArchSite } from './volumes';
import type { PassSeal } from '../setting/contract';

/** Centimetres are enough for a layout: shorter saves and the same numbers on every machine. */
export const cm = (v: number): number => Math.round(v * 100) / 100;

/** Where a harbour meets the sea: a spot on the shore and the unit direction pointing out over the water. */
export interface HarbourAt {
  readonly x: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
}

/** A settlement: the middle of its market (world metres) and roughly how far its streets reach. */
export interface TownSite {
  readonly kind: 'town';
  /** Unique within the layout. */
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** About how far its outline lies from the market, metres. */
  readonly radius: number;
  /** Small town when left out. */
  readonly size?: SettlementSize;
  /** The world's seed when left out. */
  readonly seed?: number;
  /** For a harbour town: where its quay meets the sea. */
  readonly harbour?: HarbourAt;
  /** The directions (radians, atan2(z, x)) its roads leave in, towards the places it is joined to; a few by its seed when left out. */
  readonly roads?: readonly number[];
  /** Out on an island. */
  readonly isle?: true;
}

/** A shaped rock (a stone arch) standing on the land. */
export interface VolumeSite {
  readonly kind: 'volume';
  readonly id: string;
  readonly site: ArchSite;
}

/** How grand a way is: a footpath, a cart track or a full road between towns. */
export type RoadWay = 'path' | 'track' | 'road';

/** A way over the land as a centre line with heights; the ground is graded to it. */
export interface RoadSite {
  readonly kind: 'road';
  readonly id: string;
  readonly way: RoadWay;
  /** The place this way serves, and the place or way it runs to. */
  readonly from: string;
  readonly to: string;
  /** Flat x, y, z triples roughly six metres apart, running from `from` to `to`. */
  readonly pts: readonly number[];
}

/** A people's hold: its gate in a hillside and the level court in front (world/hold.ts). */
export interface HoldSite {
  readonly kind: 'hold';
  readonly id: string;
  /** Which people (an Actors race id). */
  readonly people: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Height of the court above sea level, metres. */
  readonly level: number;
}

/** One of the setting's dungeon kinds, by its key in `dungeons` (classic: cellar, barrow, cave, tower, ...). */
export type DungeonKind = string;

/** A dungeon, under a building of a town or out on the land; its seed and set piece settle everything else. */
export interface DungeonSite {
  readonly kind: 'dungeon';
  readonly id: string;
  readonly template: DungeonKind;
  /** The town it belongs to and the index of the building over it (or closest to it). */
  readonly town: string;
  readonly building: number;
  /** For one out on the land: its doorway in world metres and the way the doorway faces (yaw 0 looks towards -z). */
  readonly site?: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly seed: number;
  /** Its set piece's id (world/dungeon/setPieces.ts). */
  readonly setPiece: string;
  /** Upper bound on its danger, from where it lies; unbounded when left out. */
  readonly danger?: number;
  /** An encounter id for its dwellers; the lore chooses when left out. */
  readonly dwellers?: string;
}

/** One body's place in a camp, fixed with the camp: who stands there, at which level, and where. */
export interface CampPost {
  readonly x: number;
  readonly z: number;
  readonly creature: string;
  readonly level: number;
  /** Index into the camp kind's `posts`. */
  readonly post: number;
  /** Marks the leader. */
  readonly leader?: true;
  /** For a patrol: the corners it walks, as x, z pairs in world metres; a guard without one stays put. */
  readonly round?: ReadonlyArray<number>;
}

/**
 * A monster camp: one of the setting's camp kinds at (x, z), `r` metres across from its middle, turned by `yaw`, built
 * round a landmark. It stays where it is for good, and its fallen return to their posts in time.
 */
export interface CampSite {
  readonly kind: 'camp';
  readonly id: string;
  readonly camp: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly r: number;
  /** A structure kind of the setting, or one of the pieces the land itself draws (`CampPiece`). */
  readonly landmark: string;
  /** The camp's level; the leader stands one higher. */
  readonly level: number;
  readonly posts: ReadonlyArray<CampPost>;
  readonly seed: number;
}

/**
 * A pass through the basin's ring (plan A10, step 1b), shut by its seal: a door for later. Its valley is cut into the
 * mountains by the land itself (world/basin.ts); this is where the seal stands.
 */
export interface PassSite {
  readonly kind: 'pass';
  readonly id: string;
  readonly seal: PassSeal;
  /** The seal's middle on the valley floor (world metres), the ground there, and the valley's way out (unit x, z). */
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly ox: number;
  readonly oz: number;
  /** Half the valley floor's width there, m. */
  readonly half: number;
}

/** Everything the layout can hold. */
export type Placed = TownSite | VolumeSite | RoadSite | HoldSite | DungeonSite | CampSite | PassSite;

/** The land's whole layout. */
export type Layout = readonly Placed[];

/** Room left free round a hold, metres. */
const HOLD_ROOM = 90;

/** The circles of ground already taken out on the land (each dungeon gets `dungeonR` metres): newer places stay off them. */
export function sitesIn(layout: Layout, dungeonR: number): { x: number; z: number; r: number }[] {
  const taken: { x: number; z: number; r: number }[] = [];
  for (const p of layout) {
    if (p.kind === 'camp') taken.push({ x: p.x, z: p.z, r: p.r });
    else if (p.kind === 'hold') taken.push({ x: p.x, z: p.z, r: HOLD_ROOM });
    else if (p.kind === 'dungeon' && p.site) taken.push({ x: p.site.x, z: p.site.z, r: dungeonR });
  }
  return taken;
}
