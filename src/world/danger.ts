/**
 * Danger by distance and depth (step 1e, plan A10): the basin's monster camps, laid out once from the seed. A camp's
 * level rises from 1 by the start town to 20 deep in the mountains' feet and along the far coast; the roads are the
 * safer lanes, so no camp stands where its foes' widest aggro would reach one, nor near a settlement. Pure.
 */
import { Rng, deriveSeed } from '@futuremagic/core';
import type { CampDef, CampPiece, CampsDef, SettingModule } from '../setting/contract';
import type { Basin } from './basin';
import { cm, type CampPost, type CampSite, type RoadSite, type TownSite } from './layout';
import type { Terrain } from './terrain';
import { TownGround } from './town';

/** Steepest ground a camp stands on (rise per metre over 8 m). */
const STEEP = 0.35;
/** The lowest and highest camp level in the basin. */
export const LEVELS: readonly [number, number] = [1, 20];
/** How much of a camp's level is its distance from the start town, and how much its depth (nearness to the mountains). */
const BY_DISTANCE = 0.75, BY_DEPTH = 0.25;
/** The deepest a camp gets (its spot kept off the ring and the corners), and how the levels ease up from the start. */
const DEEPEST = 0.9, EASE = 1.4;
/** The grid (m) camp spots are tried on (each jittered within its cell), and a camp's spot keeps this far inside the ring. */
const TRY = 45, RING_CLEAR = 120;
/** Biomes under trees (a camp of the woods stands only there). */
const WOODS = new Set(['forest', 'taiga']);
/** Index cell (m) for the roads' points. */
const ROAD_CELL = 64;

const TAU = Math.PI * 2;

/**
 * A camp's level at (x, z): mostly how far it lies from the start town against the farthest reach of the land from it
 * (so the far coast and the mountains' corners are the deepest), the rest how near the mountains it stands.
 */
export function levelAt(b: Basin, start: { readonly x: number; readonly z: number }, x: number, z: number): number {
  const H = b.half, far = farthest(b, start);
  b.frame(x, z);
  const depth = 1 - Math.min(1, Math.max(0, (H - Math.max(-b.u, Math.abs(b.v))) / H));
  // (Eased: there is little land near the start, so the low levels spread out farther than a straight rise would let them.)
  const t = Math.min(1, ((BY_DISTANCE * (Math.hypot(x - start.x, z - start.z) / far) + BY_DEPTH * depth) / DEEPEST) ** EASE);
  // Twenty equal bands of t, one a level.
  return Math.min(LEVELS[1], LEVELS[0] + Math.floor((LEVELS[1] - LEVELS[0] + 1) * t));
}

/** The farthest corner of the basin's square from `start` (m). */
function farthest(b: Basin, start: { readonly x: number; readonly z: number }): number {
  const H = b.half;
  let far = 0;
  for (const [u, v] of [[-H, -H], [-H, H], [b.coastAt(-H), -H], [b.coastAt(H), H]]) {
    const p = b.world(u, v);
    far = Math.max(far, Math.hypot(p.x - start.x, p.z - start.z));
  }
  return far;
}

/** The roads' points by index cell, to ask how far a spot is from the nearest road. */
class RoadPoints {
  private readonly cells = new Map<number, number[]>();
  constructor(roads: readonly RoadSite[]) {
    for (const r of roads) for (let k = 0; k < r.pts.length; k += 3) {
      const key = this.slotOf(Math.floor(r.pts[k] / ROAD_CELL), Math.floor(r.pts[k + 2] / ROAD_CELL));
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = []));
      c.push(r.pts[k], r.pts[k + 2]);
    }
  }
  private slotOf(i: number, j: number): number { return (i + 32768) * 65536 + (j + 32768); }
  /** Is a road's centre line within `d` m of (x, z)? */
  passesWithin(x: number, z: number, d: number): boolean {
    const n = Math.ceil(d / ROAD_CELL), i0 = Math.floor(x / ROAD_CELL), j0 = Math.floor(z / ROAD_CELL);
    for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) {
      const c = this.cells.get(this.slotOf(i, j));
      if (c) for (let k = 0; k < c.length; k += 2) if (Math.hypot(c[k] - x, c[k + 1] - z) < d) return true;
    }
    return false;
  }
}

/** How far from a camp's middle its foes may set on the hero (m): its farthest post or patrol and the widest aggro (a foe far above the hero). */
export const campReach = (kind: CampDef, s: SettingModule): number => kind.r * Math.max(1, ...kind.posts.map((p) => p.out[1])) + s.aggro.max;

/** Half the widest way's width (m): a road's. */
const ROAD_HALF = 2.75;

/**
 * The camps across the basin (step 1e): spots tried on a jittered grid in a seeded order, each taken by a camp of its
 * zone's theme (the setting's 2 km zones) sized by the theme's shares, at the level of its spot; on dry, gentle ground
 * clear of the settlements, the passes and every road (its reach and the setting's margin), and the others' edges apart.
 * `keep`: camps already laid out (the first one).
 */
export function campsOf(t: Terrain, b: Basin, towns: readonly TownSite[], roads: readonly RoadSite[], keep: readonly CampSite[], seed: number): CampSite[] {
  const rules = t.setting.camps;
  if (!rules || !towns.length) return [];
  const start = towns[0], H = b.half, rng = new Rng(deriveSeed(seed, 'layout', 'camps'));
  const clear = campClear(t, towns, roads);
  // How many: the setting's camps a zone, over the land the basin holds.
  const zone = 250 * 2 ** rules.zoneLevel, land = landArea(b);
  const want = Math.round((land / (zone * zone)) * (rules.density.count[0] + rules.density.count[1]) / 2);
  const spots: [number, number][] = [];
  for (let u = -H; u < H; u += TRY) for (let v = -H; v < H; v += TRY) spots.push([u + rng.float() * TRY, v + rng.float() * TRY]);
  rng.shuffle(spots);
  const out: CampSite[] = [...keep];
  for (const [u, v] of spots) {
    if (out.length - keep.length >= want) break;
    if (u > b.coastAt(v)) continue;
    const { x, z } = b.world(u, v);
    if (!b.inside(x, z, RING_CLEAR) || b.passAt(x, z)) continue;
    const kind = kindAt(rules, x, z, zone, t, rng, seed);
    if (!kind) continue;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + kind.r + rules.apart)) continue;
    if (!clear(x, z, kind)) continue;
    const level = levelAt(b, start, x, z);
    out.push(campAt(t, kind, x, z, start, deriveSeed(seed, 'layout', 'camp', out.length), `camp:${out.length}`, level));
  }
  return out.slice(keep.length);
}

/**
 * Where a camp of `kind` may stand: on dry, gentle ground out of every settlement and the setting's distance from
 * its outline, and where its foes' widest aggro and the setting's margin keep off every road (Z5: the roads are safe).
 */
export function campClear(t: Terrain, towns: readonly TownSite[], roads: readonly RoadSite[]): (x: number, z: number, kind: CampDef) => boolean {
  const rules = t.setting.camps, nearRoad = new RoadPoints(roads), margin = rules?.road ?? 0, apart = rules?.town ?? 0;
  return (x, z, kind) => !towns.some((d) => Math.hypot(d.x - x, d.z - z) < d.radius + kind.r + apart)
    && !nearRoad.passesWithin(x, z, campReach(kind, t.setting) + margin + ROAD_HALF) && campGround(t, x, z, kind.r);
}

/** The basin's land (m², roughly): its square to the coast's line. */
function landArea(b: Basin): number {
  let a = 0;
  for (let v = -b.half; v < b.half; v += 100) a += 100 * (b.coastAt(v) + b.half);
  return a;
}

/**
 * The kind of camp a spot in the zone round (x, z) gets: the zone's theme (by the zone's seed) picks a camp by its
 * weights, its size by the setting's shares; a camp of the woods only under trees, of the open only out of them.
 */
function kindAt(rules: CampsDef, x: number, z: number, zone: number, t: Terrain, rng: Rng, seed: number): CampDef | null {
  const zi = Math.floor(x / zone), zj = Math.floor(z / zone);
  const theme = new Rng(deriveSeed(seed, 'zone', zi, zj)).weighted(rules.themes, (th) => th.weight);
  const wood = WOODS.has(t.biomeIdAt(x, z) ?? '');
  const sizeRoll = rng.float(), size = sizeRoll < rules.density.big ? 'big' : sizeRoll < rules.density.big + rules.density.middle ? 'middle' : 'small';
  const fitting = Object.entries(theme.camps).map(([id, w]) => [rules.camps.find((c) => c.id === id), w] as const)
    .filter((e): e is readonly [CampDef, number] => !!e[0] && (e[0].habitat === 'any' || (e[0].habitat === 'wood') === wood));
  const sized = fitting.filter(([c]) => c.size === size);
  const pool = sized.length ? sized : fitting;
  return pool.length ? rng.weighted(pool, ([, w]) => w)[0] : null;
}

/** Dry, gentle ground with room round it for a camp of radius `r`, out of every settlement. */
export function campGround(t: Terrain, x: number, z: number, r: number): boolean {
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
 * A camp of `kind` at `level` with its middle at (x, z): the landmark drawn by the kind's weights, then each post group
 * spread evenly round the middle at its share of the radius (a patrol walks a square through its post), facing `face`.
 */
export function campAt(t: Terrain, kind: CampDef, x: number, z: number, face: { readonly x: number; readonly z: number }, s: number, id: string, level: number): CampSite {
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
      posts.push({ x: px, z: pz, creature: who, level: level + (leader ? 1 : 0), post: g, ...(leader ? { leader: true as const } : {}), ...(corners.length ? { round: corners } : {}) });
    }
  });
  const yaw = Math.atan2(x - face.x, z - face.z);
  return { kind: 'camp', id, camp: kind.id, x: cm(x), z: cm(z), yaw: cm(yaw), r: kind.r, landmark, level, posts, seed: s };
}
