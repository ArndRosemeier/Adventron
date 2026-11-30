/**
 * The land of a seed (plan A2, A10): the terrain, where the game begins and the layout of what stands on it, laid out
 * once and the same on the main thread and in every worker. Pure.
 *
 * Phase 0: MasterWorld's land as it is (unbounded), the start at the setting's start place, and one monster camp a
 * short walk from it. Phase 1 replaces this with the bounded basin (docs/design/implementation-plan.md).
 */
import { Rng, deriveSeed } from '@futuremagic/core';
import type { CampDef, CampPiece, SettingModule } from '../setting/contract';
import type { CampPost, CampSite, Layout } from './layout';
import { findStart, type StartPlace } from './start';
import { Terrain } from './terrain';
import type { HydroOptions } from './hydro';

/** A world ready to play on: the land, its layout, and where the game begins. */
export interface LaidLand {
  readonly terrain: Terrain;
  readonly layout: Layout;
  readonly home: StartPlace;
}

/** The first camp's kind and level (phase 0: a goblin den a fresh hero can take on). */
const FIRST_CAMP = 'goblin-den', FIRST_LEVEL = 1;
/** How far from the start the first camp stands (m): in sight of it after a short walk. */
const CAMP_NEAR = 110, CAMP_FAR = 260;
/** Steepest ground a camp stands on (rise per metre over 8 m). */
const STEEP = 0.35;

/**
 * The land of a seed and setting with its layout settled on it. `hydro`: the rivers' grid; tests pass a small one,
 * the game the default.
 */
export function openLand(seed: number, setting: SettingModule, hydro?: HydroOptions): LaidLand {
  const land = new Terrain(seed, setting, hydro);
  const home = findStart(land.skeleton, setting);
  const first = firstCamp(land, home, seed);
  const layout: Layout = first ? [first] : [];
  land.settle(layout);
  return { terrain: land, layout, home };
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
  if (h < 2 || t.waterDepth(x, z, h) > 0 || t.steepness(x, z, 8, h) > STEEP) return false;
  const rim = r + 4;
  for (let a = 0; a < 8; a++) {
    const qx = x + rim * Math.cos((a * TAU) / 8), qz = z + rim * Math.sin((a * TAU) / 8);
    if (t.waterDepth(qx, qz) > 0 || Math.abs(t.height(qx, qz) - h) > rim * STEEP) return false;
  }
  return true;
}

/** Centimetres are enough for a layout: shorter saves and the same numbers on every machine. */
const cm = (v: number): number => Math.round(v * 100) / 100;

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
