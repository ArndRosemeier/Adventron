/**
 * Where people live in the basin (step 1d), laid out once from the seed: the start town on the coast where running
 * water meets the sea (its harbour the basin's door over the water, A5), two or three villages and a few farmsteads
 * spread over the land by water, and the roads between them and up to the passes. Plain data in the layout (A2): the
 * same on the main thread and in every worker. Pure.
 */
import { Rng, deriveSeed } from '@futuremagic/core';
import { roadProfile, routeRoad, type SettlementSize } from '@futuremagic/settlement';
import type { Basin } from './basin';
import { cm, type HarbourAt, type PassSite, type RoadSite, type RoadWay, type TownSite } from './layout';
import type { Terrain } from './terrain';
import { emptyWater } from './hydro';
import { TownGround } from './town';

/** The start town's size and outline radius (m); a village's; a farmstead's (a hamlet of a farm or two). */
const START: { size: SettlementSize; radius: number } = { size: 'town', radius: 140 };
const VILLAGE: { size: SettlementSize; radius: number } = { size: 'village', radius: 75 };
const FARM: { size: SettlementSize; radius: number } = { size: 'hamlet', radius: 44 };
/** How many villages and farmsteads, at least and at most (by the seed). */
const VILLAGES: readonly [number, number] = [2, 3];
const FARMS: readonly [number, number] = [3, 5];
/** How far apart (m) villages stand from the town and each other, and farmsteads from any settlement. */
const VILLAGE_APART = 1600, FARM_APART = 650;
/** How far in from the ring (m) a settlement stands, and from the coast. */
const RING_CLEAR = 650, COAST_CLEAR = 220;
/** The grid (m) the land is looked over for a settlement's spot, and the steepest ground (rise per metre over 20 m). */
const GRID = 160, STEEP = 0.1;
/** Running water within this (m) makes a spot good for a village. */
const WATER_NEAR = 260;
/** Along the coast (shares of the half side), where the start town may stand. */
const COAST_ALONG = 0.6;
/** How far either side (m) the shore is read for its way out to sea; how far back from it (shares of the radius) the market stands. */
const SHORE_SPAN = 60, MARKET_BACK = 0.7;

/** How deep (m) a ford reads to the road's route: shallow enough to cross, deep enough to cost. */
const FORD = 0.5;
/** The grid a way is routed on (m). */
const ROUTE_CELL = 20;
/** A track joins a way no nearer its ends than this many points (where it meets a town's streets). */
const BRANCH_CLEAR = 6;


/** The basin's settlements (start town first). */
export function settlementsOf(t: Terrain, b: Basin, seed: number): TownSite[] {
  const rng = new Rng(deriveSeed(seed, 'layout', 'settlements'));
  const start = startTown(t, b, seed);
  const towns: TownSite[] = [start];
  const spots = landSpots(t, b);
  const pick = (count: number, apart: (d: TownSite) => number, want: (s: Spot) => number, kind: { size: SettlementSize; radius: number }, name: string): void => {
    for (let k = 0; k < count; k++) {
      let best: Spot | null = null, score = -Infinity;
      for (const s of spots) {
        if (towns.some((d) => Math.hypot(d.x - s.x, d.z - s.z) < apart(d))) continue;
        const v = want(s) + rng.float() * 0.3;
        if (v > score) { score = v; best = s; }
      }
      if (!best) return;
      towns.push({ kind: 'town', id: `${name}:${k}`, x: cm(best.x), z: cm(best.z), radius: kind.radius, size: kind.size, seed: deriveSeed(seed, 'town', name, k) });
    }
  };
  // Villages by water, out across the land (the farther from the town and each other, the better).
  pick(rng.int(VILLAGES[0], VILLAGES[1]), (d) => (d.size === 'hamlet' ? FARM_APART : VILLAGE_APART), (s) => (s.water ? 1 : 0) + Math.min(...towns.map((d) => Math.hypot(d.x - s.x, d.z - s.z))) / 4000, VILLAGE, 'village');
  // Farmsteads in between, on gentle ground, nearer the town than the mountains.
  pick(rng.int(FARMS[0], FARMS[1]), () => FARM_APART, (s) => (s.water ? 0.4 : 0) + s.ring / 4000 + (s.flat ? 0.3 : 0), FARM, 'farm');
  return towns;
}

/** A spot for a settlement: by running water, on flat ground, `ring` metres in from the mountains. */
interface Spot { x: number; z: number; water: boolean; flat: boolean; ring: number }

/** The spots on the basin's grid where a settlement may stand: dry, gentle, clear of the ring, the coast and the passes. */
function landSpots(t: Terrain, b: Basin): Spot[] {
  const out: Spot[] = [], w = emptyWater(), H = b.half;
  for (let u = -H; u <= H; u += GRID) for (let v = -H; v <= H; v += GRID) {
    const { x, z } = b.world(u, v);
    if (!b.inside(x, z, RING_CLEAR) || u > b.coastAt(v) - COAST_CLEAR || b.passAt(x, z)) continue;
    const h = t.height(x, z);
    if (h < 3 || t.waterDepth(x, z, h) > 0) continue;
    const steep = Math.max(t.steepness(x, z, 20, h), t.steepness(x - 20, z - 20, 20));
    if (steep > STEEP) continue;
    t.hydro.query(x, z, w);
    out.push({ x, z, water: w.river && w.dist - w.half < WATER_NEAR && w.dist - w.half > 25, flat: steep < STEEP / 2, ring: H - Math.max(-u, Math.abs(v)) });
  }
  return out;
}

/**
 * The start town: on the coast within the middle of the basin's shore, where a river or brook runs into the sea
 * (the biggest water, nearest the middle line), its market set back from the shore, its harbour on the shore.
 */
function startTown(t: Terrain, b: Basin, seed: number): TownSite {
  const w = emptyWater(), H = b.half;
  let best: { v: number; u: number; score: number } | null = null;
  for (let v = -H * COAST_ALONG; v <= H * COAST_ALONG; v += 40) {
    const u = shoreAt(t, b, v);
    if (u === null) continue;
    const at = b.world(u - 50, v);
    t.hydro.query(at.x, at.z, w);
    const water = w.river && w.dist - w.half < 60 ? (w.brook ? 1 : 2) + w.half / 10 : 0;
    const score = water - Math.abs(v) / H;
    if (!best || score > best.score) best = { v, u, score };
  }
  const v = best?.v ?? 0, u = best?.u ?? b.coastAt(0);
  // The shore's own way out to sea there (the coast bends in bays and points), from the shore either side.
  const ua = shoreAt(t, b, v - SHORE_SPAN) ?? u, ub = shoreAt(t, b, v + SHORE_SPAN) ?? u;
  const pa = b.world(ua, v - SHORE_SPAN), pb = b.world(ub, v + SHORE_SPAN);
  let ox = pb.z - pa.z, oz = -(pb.x - pa.x);
  const len = Math.hypot(ox, oz) || 1;
  ox /= len; oz /= len;
  if (ox * b.at.sx + oz * b.at.sz < 0) { ox = -ox; oz = -oz; }
  // The market set back from the shore by most of a radius (its quay then within reach), on dry ground beside the water.
  const shore = b.world(u, v);
  let mx = shore.x - ox * START.radius * MARKET_BACK, mz = shore.z - oz * START.radius * MARKET_BACK;
  for (const side of [0, 30, -30, 60, -60, 90, -90]) {
    const x = shore.x - ox * START.radius * MARKET_BACK - oz * side, z = shore.z - oz * START.radius * MARKET_BACK + ox * side;
    if (t.waterDepth(x, z) <= 0 && t.height(x, z) > 2) { mx = x; mz = z; break; }
  }
  const harbour: HarbourAt = { x: cm(shore.x), z: cm(shore.z), dx: cm(ox), dz: cm(oz) };
  return { kind: 'town', id: 'town:start', x: cm(mx), z: cm(mz), radius: START.radius, size: START.size, seed: deriveSeed(seed, 'town', 'start'), harbour };
}

/** Where the land meets the sea across the basin at `v` (u, m), walking out from inland; null if no shore is found. */
function shoreAt(t: Terrain, b: Basin, v: number): number | null {
  const c = b.coastAt(v);
  for (let u = c - 700; u < c + 700; u += 10) {
    const p = b.world(u, v);
    if (t.skeleton.elevation(p.x, p.z) < 0) return u;
  }
  return null;
}

const running = emptyWater();

/** Ground of a town a way keeps off: its plots and market, and its buildings with room round them. */
const OFF = new Set<number>([TownGround.Yard, TownGround.Market, TownGround.Building]);

/** A town's plots, market or a building within a third of a route cell of (x, z) (the route reads one point a cell; a farmhouse is smaller than one). */
function nearBuilding(t: Terrain, x: number, z: number): boolean {
  const r = ROUTE_CELL / 3;
  return OFF.has(t.townGround(x, z)) || t.townGround(x + r, z) === TownGround.Building || t.townGround(x - r, z) === TownGround.Building
    || t.townGround(x, z + r) === TownGround.Building || t.townGround(x, z - r) === TownGround.Building;
}

/** Water a road may cross: a river or a brook is forded (shallow at the road: terrain.ts cuts its ford, bridges.ts spans a brook); the sea and lakes as deep as they are. */
function fordable(t: Terrain, x: number, z: number): number {
  const d = t.waterDepth(x, z);
  if (d <= 0) return 0;
  t.hydro.query(x, z, running);
  return running.river && running.dist <= running.half + 4 && Number.isNaN(running.lake) ? Math.min(d, FORD) : d;
}

/**
 * Where a way to (x, z) leaves a town: the end of the town's own road out (its streets run out through the fields)
 * that ends nearest (x, z); the edge of its outline when it has none.
 */
function exitOf(t: Terrain, d: TownSite, x: number, z: number): [number, number] {
  let best: [number, number] | null = null, near = Infinity;
  for (const st of t.town(d.id)?.plan.streets ?? []) {
    if (st.kind !== 'road' || st.closed) continue;
    const n = st.pts.length, ex = st.pts[n - 2], ez = st.pts[n - 1];
    if (Math.hypot(ex - d.x, ez - d.z) < d.radius * 0.8) continue;
    const dist = Math.hypot(ex - x, ez - z);
    if (dist < near) { near = dist; best = [ex, ez]; }
  }
  if (best) return best;
  const a = Math.atan2(z - d.z, x - d.x);
  return [d.x + Math.cos(a) * d.radius * 1.05, d.z + Math.sin(a) * d.radius * 1.05];
}

/** A way to lay: from a settlement to another, or to the foot of a pass's seal. */
export interface Join {
  readonly from: TownSite;
  readonly to: { readonly id: string; readonly x: number; readonly z: number; readonly town?: TownSite };
  readonly way: RoadWay;
}

/**
 * Which places the roads join (step 1d): the start town to each village (a road), each farmstead to its nearest town
 * or village (a track), and the nearest town or village up each pass's valley to its seal (a road to the gate, tracks
 * to the others: the way is shut).
 */
export function joinsOf(towns: readonly TownSite[], passes: readonly PassSite[]): Join[] {
  const start = towns[0], big = towns.filter((d) => d.size !== 'hamlet');
  const nearest = (x: number, z: number, not?: TownSite): TownSite => {
    let near = start;
    for (const o of big) if (o !== not && Math.hypot(o.x - x, o.z - z) < Math.hypot(near.x - x, near.z - z)) near = o;
    return near;
  };
  const out: Join[] = [];
  for (const d of big) if (d !== start) out.push({ from: start, to: { id: d.id, x: d.x, z: d.z, town: d }, way: 'road' });
  for (const d of towns) if (d.size === 'hamlet') out.push({ from: nearest(d.x, d.z), to: { id: d.id, x: d.x, z: d.z, town: d }, way: 'track' });
  for (const p of passes) {
    // To the foot of the seal (the gate's front, the heap's or the snow's foot).
    const x = p.x - p.ox * 18, z = p.z - p.oz * 18;
    out.push({ from: nearest(x, z), to: { id: p.id, x, z }, way: p.seal === 'gate' ? 'road' : 'track' });
  }
  return out;
}

/** The settlements with the directions (radians, atan2(z, x)) their roads leave in, towards the places they are joined to. */
export function withRoadsOut(towns: readonly TownSite[], joins: readonly Join[]): TownSite[] {
  return towns.map((d) => {
    const roads: number[] = [];
    for (const j of joins) {
      if (j.from === d) roads.push(cm(Math.atan2(j.to.z - d.z, j.to.x - d.x)));
      else if (j.to.town === d) roads.push(cm(Math.atan2(j.from.z - d.z, j.from.x - d.x)));
    }
    return roads.length ? { ...d, roads } : d;
  });
}

/**
 * The roads along the joins, routed over the land round the towns' buildings (@futuremagic/settlement routeRoad, so
 * call it once the towns are settled), heights laid along them. `towns` are the settled ones, by id.
 */
export function roadsOf(t: Terrain, towns: readonly TownSite[], joins: readonly Join[], seed: number): RoadSite[] {
  const out: RoadSite[] = [], byId = new Map(towns.map((d) => [d.id, d]));
  const height = (x: number, z: number) => t.height(x, z), basin = t.skeleton.basin;
  const site = {
    seed: deriveSeed(seed, 'roads'), height,
    water: (x: number, z: number) => fordable(t, x, z),
    blocked: (x: number, z: number) => nearBuilding(t, x, z) || (!!basin && !basin.inside(x, z, 20)),
  };
  const lay = (id: string, way: RoadWay, from: string, to: string, a: readonly [number, number], b: readonly [number, number]): void => {
    const r = routeRoad(site, a, b, { cell: ROUTE_CELL, spacing: 6, maxGrade: 0.3, margin: Math.max(300, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.35), maxCells: 150_000 });
    if (!r || r.pts.length < 4) return;
    const ys = roadProfile(r.pts, height);
    const pts: number[] = [];
    for (let k = 0; k < ys.length; k++) pts.push(cm(r.pts[k * 2]), cm(ys[k]), cm(r.pts[k * 2 + 1]));
    out.push({ kind: 'road', id, way, from, to, pts });
  };
  // The roads between the towns and villages first; then each track from its farmstead or pass to the nearest of them.
  joins.forEach((j, i) => {
    if (j.way !== 'road' || !j.to.town) return;
    const from = byId.get(j.from.id) ?? j.from, to = byId.get(j.to.id) ?? j.to.town;
    lay(`road:${i}:${j.to.id}`, j.way, from.id, to.id, exitOf(t, from, to.x, to.z), exitOf(t, to, from.x, from.z));
  });
  joins.forEach((j, i) => {
    if (j.way === 'road' && j.to.town) return;
    const town = j.to.town ? byId.get(j.to.id) ?? j.to.town : null;
    // The nearest point of the ways laid so far (clear of their ends), or the nearest town's edge.
    const near = { x: 0, z: 0, d: Infinity, id: '' };
    for (const r of out) for (let k = 3 * BRANCH_CLEAR; k < r.pts.length - 3 * BRANCH_CLEAR; k += 3) {
      const d = Math.hypot(r.pts[k] - j.to.x, r.pts[k + 2] - j.to.z);
      if (d < near.d) { near.x = r.pts[k]; near.z = r.pts[k + 2]; near.d = d; near.id = r.id; }
    }
    const from = byId.get(j.from.id) ?? j.from, [ex, ez] = exitOf(t, from, j.to.x, j.to.z);
    if (Math.hypot(ex - j.to.x, ez - j.to.z) < near.d) { near.x = ex; near.z = ez; near.id = from.id; }
    lay(`road:${i}:${j.to.id}`, j.way, j.to.id, near.id, town ? exitOf(t, town, near.x, near.z) : [j.to.x, j.to.z], [near.x, near.z]);
  });
  return out;
}
