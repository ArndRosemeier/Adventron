/**
 * The land of a seed (plan A2, A10): the terrain, where the game begins and the layout of what stands on it, laid out
 * once and the same on the main thread and in every worker. Pure.
 *
 * The land is the bounded basin (plan A10, world/basin.ts) where the setting has one: it is laid round the place the
 * unbounded world would begin at, so the land the game begins on is the setting's kind of start country.
 */
import { Rng, deriveSeed } from '@futuremagic/core';
import type { CampDef, CampPiece, SettingModule } from '../setting/contract';
import { cm, type CampPost, type CampSite, type Layout, type PassSite } from './layout';
import { findStart, type StartPlace } from './start';
import { Terrain } from './terrain';
import { BROOKS, type HydroOptions } from './hydro';
import { Skeleton } from './skeleton';
import { Basin } from './basin';
import { spiralFind } from './spiral';
import { joinsOf, roadsOf, settlementsOf, withRoadsOut } from './settle';
import { TownGround, marketStart } from './town';
import type { TownPlan } from '@futuremagic/settlement';

/** A world ready to play on: the land, its layout, and where the game begins. */
export interface LaidLand {
  readonly terrain: Terrain;
  readonly layout: Layout;
  readonly home: StartPlace;
  /** The bounded land (plan A10); null for a setting without one. */
  readonly basin: Basin | null;
  /** The settlements' plans (by town id), as laid out; for workers to settle the same land without planning again. */
  readonly plans: ReadonlyMap<string, TownPlan>;
}

/** A layout laid out elsewhere (the main thread), handed to a worker with its towns' plans. */
export interface GivenLayout {
  readonly seed: number;
  readonly setting: string;
  readonly layout: Layout;
  readonly plans: readonly (readonly [string, TownPlan])[];
}

/** The first camp's kind and level (phase 0: a goblin den a fresh hero can take on). */
const FIRST_CAMP = 'goblin-den', FIRST_LEVEL = 1;
/** How far from the start the first camp stands (m): in sight of it after a short walk. */
const CAMP_NEAR = 110, CAMP_FAR = 520;
/** Steepest ground a camp stands on (rise per metre over 8 m). */
const STEEP = 0.35;

/**
 * The land of a seed and setting with its layout settled on it. `hydro`: the rivers' grid; tests pass a small one,
 * the game the default.
 */
export function openLand(seed: number, setting: SettingModule, hydro?: HydroOptions, given?: GivenLayout | null): LaidLand {
  const { terrain: land, basin, home: start } = basinLand(seed, setting, hydro);
  if (given && given.seed === seed && given.setting === setting.id) {
    // The same layout as the thread that laid it out (A2): settled, not laid out again.
    const plans = new Map(given.plans);
    land.settle(given.layout, plans);
    const town = given.layout.find((d) => d.kind === 'town');
    return { terrain: land, layout: given.layout, home: town ? homeAt(land, plans.get(town.id)!, start.biome) : start, basin, plans };
  }
  if (!basin) {
    const first = firstCamp(land, start, seed);
    const layout: Layout = first ? [first] : [];
    land.settle(layout);
    return { terrain: land, layout, home: start, basin, plans: new Map() };
  }
  // The towns first (where they stand, which way their roads leave), then the roads round their buildings (step 1d).
  const passes = passSites(land, basin);
  const unjoined = settlementsOf(land, basin, seed), joins = joinsOf(unjoined, passes);
  const towns = withRoadsOut(unjoined, joins);
  land.settle([...passes, ...towns]);
  const plans = new Map(towns.map((d) => [d.id, land.town(d.id)!.plan] as const));
  const roads = roadsOf(land, towns, joins, seed);
  const home = homeAt(land, plans.get(towns[0].id)!, start.biome);
  const first = firstCamp(land, home, seed);
  const layout: Layout = [...passes, ...towns, ...roads, ...(first ? [first] : [])];
  land.settle(layout, plans);
  return { terrain: land, layout, home, basin, plans };
}

/**
 * The land of a seed before anything stands on it: the basin laid round the unbounded world's start (A10), and where
 * the game begins in it. Without a basin, the unbounded land and its start.
 */
export function basinLand(seed: number, setting: SettingModule, hydro?: HydroOptions): { terrain: Terrain; basin: Basin | null; home: StartPlace } {
  const def = setting.world.basin;
  if (!def) {
    const land = new Terrain(seed, setting, hydro);
    return { terrain: land, basin: null, home: findStart(land.skeleton, setting) };
  }
  const start = findStart(new Skeleton(seed, setting.world), setting);
  const basin = Basin.laidRound(seed, def, start, def.inland);
  const land = new Terrain(seed, setting, hydro, BROOKS, basin);
  return { terrain: land, basin, home: homeIn(land, basin, start.biome) };
}

/** The basin's passes as places of the layout (step 1b): where each one's seal stands. */
export function passSites(t: Terrain, b: Basin): PassSite[] {
  return b.passes.map((p, i) => {
    const s = b.sealOf(p), x = cm(s.x), z = cm(s.z);
    return { kind: 'pass', id: `pass:${i}:${p.seal}`, seal: p.seal, x, z, y: cm(t.height(x - s.ox, z - s.oz)), ox: cm(s.ox), oz: cm(s.oz), half: p.def.half };
  });
}

/** Where the game begins: on the start town's market. */
function homeAt(t: Terrain, plan: TownPlan, biome: string): StartPlace {
  const at = marketStart(plan), x = cm(at.x), z = cm(at.z);
  return { x, z, elevation: t.height(x, z), biome: t.biomeIdAt(x, z) ?? biome };
}

/** Where the game begins in the basin: the nearest dry, gentle ground to the spot `inland` of the coast on its middle line. */
function homeIn(t: Terrain, b: Basin, biome: string): StartPlace {
  const want = b.world(b.coastAt(0) - b.def.inland, 0);
  const at = fits(t, want.x, want.z, 12) ? want : spiralFind(want.x, want.z, (x, z) => (fits(t, x, z, 12) ? { x, z } : null), 30, 60, 30, 2000) ?? want;
  const x = cm(at.x), z = cm(at.z);
  return { x, z, elevation: t.height(x, z), biome: t.biomeIdAt(x, z) ?? biome };
}

/**
 * The first camp: the nearest spot of dry, gentle ground on rings round the start (each ring tried at 16 bearings,
 * turned by the seed), its door facing the start. Null when nothing within reach fits.
 */
export function firstCamp(t: Terrain, home: { readonly x: number; readonly z: number }, seed: number): CampSite | null {
  const kind = t.setting.camps?.camps.find((c) => c.id === FIRST_CAMP);
  if (!kind) return null;
  const s = deriveSeed(seed, 'layout', 'first-camp');
  const turn = new Rng(s).float() * TAU;
  for (let ring = CAMP_NEAR; ring <= CAMP_FAR; ring += 25) {
    for (let k = 0; k < 16; k++) {
      const bearing = turn + (TAU * k) / 16;
      const x = home.x + ring * Math.cos(bearing), z = home.z + ring * Math.sin(bearing);
      if (fits(t, x, z, kind.r)) return campAt(t, kind, x, z, home, s);
    }
  }
  return null;
}

const TAU = Math.PI * 2;

/** Dry, gentle ground with room round it for a camp of radius `r`. */
function fits(t: Terrain, x: number, z: number, r: number): boolean {
  const h = t.height(x, z);
  if (h < 2 || t.waterDepth(x, z, h) > 0 || t.steepness(x, z, 8, h) > STEEP || t.townGround(x, z) !== TownGround.None) return false;
  const rim = r + 4;
  for (let a = 0; a < 8; a++) {
    const qx = x + rim * Math.cos((a * TAU) / 8), qz = z + rim * Math.sin((a * TAU) / 8);
    if (t.waterDepth(qx, qz) > 0 || Math.abs(t.height(qx, qz) - h) > rim * STEEP || t.townGround(qx, qz) !== TownGround.None) return false;
  }
  return true;
}


/**
 * A camp of `kind` with its middle at (x, z): the landmark drawn by the kind's weights, then each post group spread
 * evenly round the middle at its share of the radius (a patrol walks a square through its post), facing the start.
 */
function campAt(t: Terrain, kind: CampDef, x: number, z: number, home: { readonly x: number; readonly z: number }, s: number): CampSite {
  const rng = new Rng(deriveSeed(s, 'posts'));
  const weights = Object.entries(kind.pieces) as [CampPiece, number][];
  const landmark: string = weights.length ? rng.weighted(weights, ([, w]) => w)[0] : 'none';
  const spin = rng.float() * TAU;
  const posts: CampPost[] = [];
  kind.posts.forEach((group, g) => {
    const n = rng.int(group.count[0], group.count[1]);
    for (let i = 0; i < n; i++) {
      const leader = !!group.leader && i === 0;
      const who = rng.pick(group.creatures);
      const bearing = spin + g * 0.9 + (TAU * i) / n + (rng.float() - 0.5) * 0.6;
      let reach = kind.r * (group.out[0] + rng.float() * (group.out[1] - group.out[0]));
      // A post that would stand in water moves in towards the middle, a few times at most.
      for (let tries = 0; tries < 4 && t.waterDepth(x + reach * Math.cos(bearing), z + reach * Math.sin(bearing)) > 0; tries++) reach *= 0.6;
      const px = cm(x + reach * Math.cos(bearing)), pz = cm(z + reach * Math.sin(bearing));
      const corners = group.patrol ? [1, 2, 3, 4].flatMap((q) => [cm(x + reach * Math.cos(bearing + (q * TAU) / 4)), cm(z + reach * Math.sin(bearing + (q * TAU) / 4))]) : [];
      posts.push({ x: px, z: pz, creature: who, level: FIRST_LEVEL + (leader ? 1 : 0), post: g, ...(leader ? { leader: true as const } : {}), ...(corners.length ? { round: corners } : {}) });
    }
  });
  const yaw = Math.atan2(x - home.x, z - home.z);
  return { kind: 'camp', id: 'camp:first', camp: kind.id, x: cm(x), z: cm(z), yaw: cm(yaw), r: kind.r, landmark, level: FIRST_LEVEL, posts, seed: s };
}
