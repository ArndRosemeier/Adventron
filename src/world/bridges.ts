/**
 * Bridges wherever a way crosses running water, a brook (D50) or a river: an inter-town road, a farm track or a town's
 * own street (its road out of a gate, a lane, a path out to a farm). The water cuts its channel through the road's bed
 * (terrain.ts: a brook its channel, a river its ford) and a stone bridge spans it: a deck at the road's height (a
 * little humped where the road runs low over the water), parapets, and one arch or more over the water, its feet in
 * the bank. Everyone walks on the deck (`Bridges.deckTop`, a floor), the hero and the people alike. Laid out from the
 * land's ways once (`landBridges`), the same in every thread. Pure.
 */
import { lerp, smoothstep } from '@futuremagic/core';
import type { BuildingMesh, HarbourPlan } from '@futuremagic/settlement';
import { emptyWater, inChannel, type Hydrology, type WaterHere } from './hydro';
import { WAY_WIDTH, emptyRoad, type RoadNet } from './roads';
import type { RoadSite } from './layout';
import { TownGround, type Town } from './town';
import { BuildingMat as M, MeshKit, type Tint } from './dungeon/meshKit';

/** A road's centre within this of a brook's or river's edge is bridged, m. */
export const BRIDGE_REACH = 1;
/** Sampling step along the road, m. */
const STEP = 1;
/** The deck runs this far onto the road past the channel at either end, m. */
const PAD = 2.5;
/** Parapets: height over the deck, thickness; the deck's thickness at the crown; longest single arch, m. */
const PARAPET = 0.75, PARAPET_T = 0.32, DECK_T = 0.45, ARCH_MAX = 7;
/**
 * The deck stands this much proud of the road (no flicker between the deck and the road under it); its
 * ends start just under the road's surface and ramp up to that over RAMP m, so there is no step onto it.
 */
const LIP = 0.1, SUNK = 0.04, RAMP = 1.5;

const here = emptyRoad(), centreWater = emptyWater(), riverProbe = emptyWater();

/**
 * The running water a way at (x, z) crosses, into `out`: the brook there, else the river (a lake is no crossing);
 * `out.river` false where neither runs within `past` m of its edge.
 */
export function crossedWater(hydro: Hydrology, x: number, z: number, out: WaterHere, past = 0): WaterHere {
  if (inChannel(hydro.brookAt(x, z, out), past)) return out;
  hydro.riverAt(x, z, riverProbe);
  if (inChannel(riverProbe, past) && Number.isNaN(riverProbe.lake)) return Object.assign(out, riverProbe);
  out.river = false;
  return out;
}

/**
 * Whether a brook's channel at (x, z) cuts the road's levelled ground: off the road's bed always (its
 * shoulders never dam a brook), on the bed where the road's centre line beside it runs within BRIDGE_REACH
 * of the brook: under a bridge.
 */
export function brookCuts(net: RoadNet, hydro: Hydrology, x: number, z: number): boolean {
  const r = net.nearest(x, z, here);
  if (!r || r.edge > 0) return true;
  // Back across to the centre line (`across` is positive on the left, along (-dz, dx)).
  const cx = x + r.dz * r.across, cz = z - r.dx * r.across;
  return inChannel(hydro.brookAt(cx, cz, centreWater), BRIDGE_REACH) && centreWater.brook;
}

export interface Bridge {
  /** The road's id and the metres along it where the bridge starts. */
  readonly id: string;
  /** Its middle (the mesh's place). */
  readonly x: number;
  readonly z: number;
  /** The deck's ends on the road's centre line, and the road's height there. */
  readonly x0: number;
  readonly z0: number;
  readonly y0: number;
  readonly x1: number;
  readonly z1: number;
  readonly y1: number;
  /** Half the deck's width, parapets and all. */
  readonly half: number;
  /** How much the deck rises in the middle over a straight line between its ends. */
  readonly hump: number;
  /** The arches: [from, to] as fractions of the deck's length. */
  readonly arches: readonly (readonly [number, number])[];
  /** The water's level (the arches spring from just over it) and the walls' foot (under its bed). */
  readonly level: number;
  readonly foot: number;
  /**
   * The ground across each end, over or under its middle (m), at SHAPE_N points evenly from the right parapet's inside to
   * the left's (left along (-dz, dx)): the deck's end follows it, easing level over its first and last RAMP m. A way across
   * a slope is not level from side to side, nor is the ground under a bridge's end, nor then its deck.
   */
  readonly shape?: readonly [readonly number[], readonly number[]];
}

/** The deck's top at `t` (0..1) along it, `u` m to the left of its middle line. */
export function deckY(b: Bridge, t: number, u = 0): number {
  const L = Math.hypot(b.x1 - b.x0, b.z1 - b.z0), m = Math.min(t, 1 - t) * L;
  const lean = b.shape ? acrossOf(b.shape[0], u, b.half) * (1 - smoothstep(0, RAMP, t * L)) + acrossOf(b.shape[1], u, b.half) * (1 - smoothstep(0, RAMP, (1 - t) * L)) : 0;
  return lerp(b.y0, b.y1, t) + lerp(-SUNK, LIP, smoothstep(0, RAMP, m)) + b.hump * Math.sin(Math.PI * t) + lean;
}

/** An end's `shape` at `u` m left of the middle (between its points; past the parapets' insides, as at them). */
function acrossOf(shape: readonly number[], u: number, half: number): number {
  const hi = half - PARAPET_T, f = Math.max(0, Math.min(SHAPE_N - 1, ((u + hi) / (2 * hi)) * (SHAPE_N - 1))), i = Math.min(SHAPE_N - 2, Math.floor(f));
  return lerp(shape[i], shape[i + 1], f - i);
}

/** Under the deck at `t`: the arch's underside over the water, else null (solid down to the foot). */
export function archY(b: Bridge, t: number): number | null {
  for (const [a0, a1] of b.arches) {
    if (t <= a0 || t >= a1) continue;
    const m = (a0 + a1) / 2, r = (a1 - a0) / 2, spring = b.level - 0.05;
    const crown = deckY(b, m) - DECK_T;
    return spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - ((t - m) / r) ** 2));
  }
  return null;
}

/** (x, z) in bridge `b`'s frame: `t` along its deck (0..1 on it), the distance across from its middle line, and `u`, that to the left (negative: right). */
function frameOf(b: Bridge, x: number, z: number): { t: number; across: number; u: number } {
  const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L2 = dx * dx + dz * dz, u = ((z - b.z0) * dx - (x - b.x0) * dz) / Math.sqrt(L2);
  return { t: ((x - b.x0) * dx + (z - b.z0) * dz) / L2, across: Math.abs(u), u };
}

/** The deck's top at (x, z) if that is on bridge `b` (between its parapets), else null. */
export function deckAt(b: Bridge, x: number, z: number): number | null {
  const { t, across, u } = frameOf(b, x, z);
  return t >= 0 && t <= 1 && across < b.half ? deckY(b, t, u) : null;
}

/**
 * Whether a body of radius `r` at (x, z) runs into bridge `b`'s sides: its parapets from the deck (feet
 * at `feet` under their top), or its walls from the bank below. `feet` left out: anything in them.
 */
export function bridgeSideAt(b: Bridge, x: number, z: number, r: number, feet?: number): boolean {
  const { t, across, u } = frameOf(b, x, z);
  if (t < 0 || t > 1 || across < b.half - PARAPET_T - r || across > b.half + r) return false;
  return feet === undefined || feet < deckY(b, t, u) + PARAPET - 0.05;
}

/** A centre line sampled every STEP m: x, y, z, metres along. `dim` 3 (x, y, z, ...) or 2 (x, z, ...: y NaN, asked when needed). */
function samples(p: ArrayLike<number>, dim: 2 | 3): number[][] {
  const n = Math.floor(p.length / dim), out: number[][] = [], y = (k: number) => (dim === 3 ? p[k * 3 + 1] : NaN);
  let s0 = 0, next = 0;
  for (let k = 0; k + 1 < n; k++) {
    const ax = p[k * dim], az = p[k * dim + dim - 1], dx = p[k * dim + dim] - ax, dz = p[k * dim + 2 * dim - 1] - az, ay = y(k), dy = y(k + 1) - ay;
    const L = Math.hypot(dx, dz);
    for (; next < s0 + L; next += STEP) {
      const f = (next - s0) / L;
      out.push([ax + dx * f, ay + dy * f, az + dz * f, next]);
    }
    s0 += L;
  }
  return out;
}

/** What a road may continue at its ends (the land, Terrain): the towns' roads out it joins there, and the land's height along them. */
export interface Joins {
  readonly towns: readonly Town[];
  height(x: number, z: number): number;
}

/** A road joins a town's road out whose end lies this near its own, m (its points are rounded). */
const JOIN_EPS = 1;
/** The last this many m of a town's road out are taken onto a road that continues it (a brook at the join), m. */
const JOIN_TAIL = 30;

/** The town road out that ends at (x, z), sampled (`samples`), or null if none does. */
function roadOutTo(towns: readonly Town[], x: number, z: number): number[][] | null {
  for (const t of towns) {
    if (!t.near(x, z, JOIN_EPS)) continue;
    for (const st of t.plan.streets) {
      const p = st.pts, n = p.length;
      if (st.kind === 'road' && n >= 4 && Math.hypot(p[n - 2] - x, p[n - 1] - z) < JOIN_EPS) return samples(p, 2);
    }
  }
  return null;
}

/** Whether a road of `net` begins or ends at (x, z) (it continues a town's road out from there). */
function roadJoins(net: RoadNet, x: number, z: number): boolean {
  return net.roads.some((d) => {
    const p = d.pts, n = p.length;
    return Math.hypot(p[0] - x, p[2] - z) < JOIN_EPS || Math.hypot(p[n - 3] - x, p[n - 1] - z) < JOIN_EPS;
  });
}

/** Samples `s` (copied) with their metres along counted on from sample `from` (at `start`), each one's distance past the one before. */
function onFrom(s: readonly number[][], from: number[], start: number): number[][] {
  let prev = from, at = start;
  return s.map((q) => {
    at += Math.hypot(q[0] - prev[0], q[2] - prev[2]);
    prev = q;
    return [q[0], q[1], q[2], at];
  });
}

/**
 * The bridges on road `d` where its points are within `reach` of (x, z) and `ready` there (the brooks are
 * known: the main thread asks only where its brook tiles have come). A crossing at the edge of that is left
 * for a later ask, so a bridge is always whole. With `joins`, a crossing where the road continues a town's road
 * out (the town's road ending in the brook, this one going on from it) is this road's: the bridge spans the join.
 */
export function bridgesOn(d: RoadSite, hydro: Hydrology, x: number, z: number, reach: number, ready: (x: number, z: number) => boolean, joins?: Joins): Bridge[] {
  const half = WAY_WIDTH[d.way] / 2 + 0.35, s = samples(d.pts, 3), n = d.pts.length / 3;
  const head = joins ? roadOutTo(joins.towns, d.pts[0], d.pts[2]) : null, tail = joins ? roadOutTo(joins.towns, d.pts[n * 3 - 3], d.pts[n * 3 - 1]) : null;
  if (!s.length || (!head && !tail)) return bridgesAlong(d.id, half, s, hydro, x, z, reach, ready, joins ? (px, pz) => joins.height(px, pz) : null);
  // The town's road runs up to the join (head) or away from it (tail), its heights the land's (asked when needed).
  const before = head ? onFrom(head.slice(-JOIN_TAIL).reverse(), s[0], 0).map((q) => [q[0], q[1], q[2], -q[3]]).reverse() : [];
  const after = tail ? onFrom(tail.slice(-JOIN_TAIL).reverse(), s[s.length - 1], s[s.length - 1][3]) : [];
  const K = before.length, M = K + s.length;
  // A crossing wholly on the town's road is the town's (`townBridges`), as it would be without this road.
  return bridgesAlong(d.id, half, [...before, ...s, ...after], hydro, x, z, reach, ready, (px, pz) => joins!.height(px, pz), (a, b) => b + PAD_N >= K && a - PAD_N < M);
}

/**
 * The bridges on a town's streets where they cross a brook or a river: its roads out (the road from a gate over the brook by
 * its wall), lanes and farm tracks. Their heights are the land's (`height`: a town's streets lie on it, unlevelled).
 * A street that ends in a brook goes on over it (the road of `net` that continues a road out there has that bridge,
 * else the street runs on a little past its end). Null until the brooks are known (`ready`) over the whole town: then all
 * at once, as they stand while no road is laid.
 */
export function townBridges(town: Town, net: RoadNet, hydro: Hydrology, height: (x: number, z: number) => number, ready: (x: number, z: number) => boolean): Bridge[] | null {
  const x0 = town.x0 - JOIN_TAIL, z0 = town.z0 - JOIN_TAIL, x1 = town.x0 + town.nx + JOIN_TAIL, z1 = town.z0 + town.nz + JOIN_TAIL;
  for (let x = x0; x < x1 + TOWN_ASK; x += TOWN_ASK) {
    for (let z = z0; z < z1 + TOWN_ASK; z += TOWN_ASK) if (!ready(Math.min(x, x1), Math.min(z, z1))) return null;
  }
  const w = emptyWater();
  return town.plan.streets.flatMap((st, i) => {
    const p = st.closed ? [...st.pts, st.pts[0], st.pts[1]] : st.pts, n = p.length;
    let s = samples(p, 2), keep = (_a: number, _b: number) => true;
    if (!st.closed && s.length && n >= 4) {
      // On past an end in a brook (or too near one for the deck to land before it ends), straight on, over it.
      const on = (ex: number, ez: number, bx: number, bz: number, from: number[], dir: 1 | -1): number[][] => {
        if (!crossedWater(hydro, ex, ez, w, BRIDGE_REACH + PAD + 2).river || roadJoins(net, ex, ez)) return [];
        const L = Math.hypot(ex - bx, ez - bz) || 1, ux = (ex - bx) / L, uz = (ez - bz) / L, out: number[][] = [];
        for (let k = 1; k <= JOIN_TAIL; k++) out.push([from[0] + ux * k * STEP, NaN, from[2] + uz * k * STEP, from[3] + dir * k * STEP]);
        return out;
      };
      const before = on(p[0], p[1], p[2], p[3], s[0], -1).reverse(), after = on(p[n - 2], p[n - 1], p[n - 4], p[n - 3], s[s.length - 1], 1);
      // Only a brook the street itself runs into (not one the way on would come to).
      const i0 = before.length, i1 = before.length + s.length - 1;
      // And only where a way goes on beyond its far end (no bridge out onto bare ground).
      const goesOn = (k: number) => k >= 0 && k < s.length && wayAt(town, net, s[k][0], s[k][2]);
      keep = (a, b) => a <= i1 && b >= i0 && (a - PAD_N >= i0 || goesOn(a - PAD_N - 1)) && (b + PAD_N <= i1 || goesOn(b + PAD_N + 1));
      s = [...before, ...s, ...after];
    }
    return bridgesAlong(`${town.decision.id}/${st.kind}${i}`, st.width / 2 + 0.35, s, hydro, 0, 0, Infinity, () => true, height, keep);
  });
}
/** Ground of a town one walks on to somewhere: its streets and paths, market, yards and fields. */
// (Made when first asked: town.ts and this module import each other.)
let WAY_GROUND: ReadonlySet<number> | null = null;
const wayHere = emptyRoad();

/** Whether a way goes on at (x, z): a road of `net` there, or a street, path, yard or field of `town`. */
export function wayAt(town: Town | null, net: RoadNet, x: number, z: number): boolean {
  const r = net.nearest(x, z, wayHere);
  WAY_GROUND ??= new Set<number>([TownGround.Street, TownGround.Path, TownGround.Market, TownGround.Yard, TownGround.Field]);
  return (!!r && r.edge < 0.5) || (!!town && WAY_GROUND.has(town.groundAt(x, z)));
}

/** A town's brooks are asked whether known every this many m over its bounds (under a brook tile's side). */
const TOWN_ASK = 50;
/** The arches' crowns stand this far over the water at least (m); a deck rises over the water by at most HUMP_RISE of its length, HUMP_MIN m whatever its length. */
const CLEAR_OVER = 0.55, HUMP_RISE = 0.12, HUMP_MIN = 0.6;
/** A deck's ends stand on dry land: the ground there at least this high (m; the sea stands at 0). */
const SEA_FOOT = 0.05;
/** A deck rises from one end to the other at most this much per metre. */
const GRADE_MOST = 0.3;
/** A way whose course over the water runs this near its flow (the cosine between them) runs along it, not over it. */
const ALONG = 0.9;
/** Water samples over a crossing more than this above their middle one (m) are of another water, not this one's. */
const LEVEL_SPREAD = 1.5;
/** Samples a bridge's deck runs on past the water at either end (and needs before it is built). */
const PAD_N = Math.ceil(PAD / STEP) + 1;

/**
 * The bridges along a centre line's samples (`samples`), the heights not known there (NaN) taken from `height`;
 * only the crossings `keep` takes (by the first and last of its samples in the water).
 */
function bridgesAlong(id: string, half: number, s: number[][], hydro: Hydrology, x: number, z: number, reach: number, ready: (x: number, z: number) => boolean, height: ((x: number, z: number) => number) | null, keep: (a: number, b: number) => boolean = () => true): Bridge[] {
  const w = emptyWater();
  const near = s.map(([px, , pz]) => Math.hypot(px - x, pz - z) < reach && ready(px, pz));
  const wet = (i: number): boolean => crossedWater(hydro, s[i][0], s[i][2], w, BRIDGE_REACH).river;
  const pad = PAD_N;
  const out: Bridge[] = [];
  for (let i = 0; i < s.length; i++) {
    if (!near[i] || !wet(i)) continue;
    let j = i, fx = 0, fz = 0;
    const levels: [level: number, bed: number][] = [];
    for (; ; j++) {
      crossedWater(hydro, s[j][0], s[j][2], w, BRIDGE_REACH);
      levels.push([w.level, w.level - w.depth]);
      fx += w.fx; fz += w.fz;
      // The way over the water again within a deck's run-off at either end (a bend back over a brook): one bridge over both.
      let k = j + 1;
      while (k < s.length && k <= j + 2 * pad && near[k] && !wet(k)) k++;
      if (!(k < s.length && k <= j + 2 * pad && near[k])) break;
      j = k - 1;
    }
    const a = i, b = j;
    i = j + 1;
    // Cut off by the edge of what is known (or the road's ends): asked again later.
    if (a - pad < 0 || b + pad >= s.length || !near[a - pad] || !near[b + pad] || !keep(a, b)) continue;
    // A way that runs down the water's own course does not cross it: no bridge along a brook.
    const rx = s[b][0] - s[a][0], rz = s[b][2] - s[a][2], rl = Math.hypot(rx, rz), fl = Math.hypot(fx, fz);
    if (rl > 0 && fl > 0 && Math.abs(rx * fx + rz * fz) / (rl * fl) > ALONG) continue;
    // The water's level and bed under the deck (a sample that found another water, further up its course, left out).
    const med = [...levels].sort((p, q) => p[0] - q[0])[levels.length >> 1][0];
    let level = -Infinity, bed = Infinity;
    for (const [l, d] of levels) if (l <= med + LEVEL_SPREAD) { level = Math.max(level, l); bed = Math.min(bed, d); }
    const p0 = s[a - pad + 1], p1 = s[b + pad - 1], L = p1[3] - p0[3];
    // The ends on the ground as it lies (a road's bed is not wholly its own where it leaves a farm or a town: a step onto the deck),
    // following it from side to side (its shape just past the end, where one steps on).
    const ex = p1[0] - p0[0], ez = p1[2] - p0[2], el = Math.hypot(ex, ez) || 1, ux = ex / el, uz = ez / el, hi = half - PARAPET_T;
    // (Where one steps on: just past the end, as the shape is taken.)
    if (height) { p0[1] = height(p0[0] - ux * SHAPE_OUT, p0[2] - uz * SHAPE_OUT); p1[1] = height(p1[0] + ux * SHAPE_OUT, p1[2] + uz * SHAPE_OUT); }
    const shapeAt = (q: number[], out: number): number[] => Array.from({ length: SHAPE_N }, (_, k) => {
      const u = -hi + (2 * hi * k) / (SHAPE_N - 1), x = q[0] - uz * u + ux * out, z = q[2] + ux * u + uz * out;
      return height ? Math.max(-SHAPE_MOST, Math.min(SHAPE_MOST, height(x, z) - height(q[0] + ux * out, q[2] + uz * out))) : 0;
    });
    const shape: [number[], number[]] = [shapeAt(p0, -SHAPE_OUT), shapeAt(p1, SHAPE_OUT)];
    // (No deck up a bank steeper than a way climbs: one end high over the other, as where a lane runs down a cut.)
    if (Math.abs(p1[1] - p0[1]) > GRADE_MOST * L) continue;
    // A way that runs into the sea there (a town's edge under its quay) has no bridge out over it.
    if (p0[1] < SEA_FOOT || p1[1] < SEA_FOOT) continue;
    // The water's stretch (the channel, a little wide), in arches of up to ARCH_MAX m with piers between.
    const w0 = (s[a][3] - 0.6 - p0[3]) / L, w1 = (s[b][3] + 0.6 - p0[3]) / L;
    const arches = archesOver(w0, w1, L);
    // Humped where the road would run too low over the water for an arch, but never steeper than a cart can take
    // (where the water's line stands higher than that, the arches spring from what the deck leaves them).
    const mid = (p0[1] + p1[1]) / 2 + LIP;
    let hump = Math.min(Math.max(0, level + CLEAR_OVER + DECK_T - mid), Math.max(HUMP_MIN, L * HUMP_RISE));
    // Nor does the bank come up through it (a bank rising steep from the water, then flattening out to the way).
    if (height) hump += overBank({ x0: p0[0], z0: p0[2], y0: p0[1], x1: p1[0], z1: p1[2], y1: p1[1], half, hump, shape }, height);
    level = Math.min(level, mid + hump - DECK_T - CLEAR_OVER);
    bed = Math.min(bed, level - 0.3);
    out.push({
      id: `${id}@${Math.round(p0[3])}`, x: (p0[0] + p1[0]) / 2, z: (p0[2] + p1[2]) / 2,
      x0: p0[0], z0: p0[2], y0: p0[1], x1: p1[0], z1: p1[2], y1: p1[1], half, hump, arches, level, foot: bed - 0.5, shape,
    });
  }
  return out;
}

/** Arches of up to ARCH_MAX m with piers between over the stretch [w0, w1] (fractions of a deck `L` m long). */
function archesOver(w0: number, w1: number, L: number): [number, number][] {
  const n = Math.max(1, Math.ceil((w1 - w0) * L / ARCH_MAX)), pier = 0.8 / L, each = (w1 - w0 - pier * (n - 1)) / n;
  const arches: [number, number][] = [];
  for (let k = 0; k < n; k++) arches.push([w0 + k * (each + pier), w0 + k * (each + pier) + each]);
  return arches;
}

/**
 * Where running water comes out under a harbour's quay (a town at a brook's or river's mouth): the runs [a, b] of its
 * front's points whose strip back to the quay's back crosses the water. There the quay is not paved over the water: it
 * stops short of it either side (`quayPieces`), and the town's streets and roads cross the water upstream by their own
 * bridges.
 */
export function quayGaps(h: HarbourPlan, hydro: Hydrology): [number, number][] {
  const n = h.edge.length >> 1, w = emptyWater(), out: [number, number][] = [];
  const wet = (i: number): boolean => {
    const ex = h.edge[i * 2], ez = h.edge[i * 2 + 1], bx = h.back[i * 2], bz = h.back[i * 2 + 1], L = Math.hypot(bx - ex, bz - ez);
    for (let d = 0; d <= L; d += 1) if (crossedWater(hydro, ex + ((bx - ex) * d) / L, ez + ((bz - ez) * d) / L, w, QUAY_CLEAR).river) return true;
    return false;
  };
  for (let i = 0; i < n; i++) {
    if (!wet(i)) continue;
    let j = i;
    while (j + 1 < n && wet(j + 1)) j++;
    out.push([i, j]);
    i = j;
  }
  return out;
}
/** The quay keeps this far (m) off the water's edge where the water comes out under it. */
const QUAY_CLEAR = 1;

/** A stretch of quay between the water's gaps shorter than this many front points (4 m apart) is left out: no sliver of quay. */
const QUAY_PIECE = 5;

/** The [from, to) front points of each stretch of quay kept between its gaps. */
function quayRuns(h: HarbourPlan, gaps: readonly (readonly [number, number])[]): [number, number][] {
  const n = h.edge.length >> 1, out: [number, number][] = [];
  let from = 0;
  for (const [a, b] of [...gaps, [n, n] as const]) {
    if (a - from >= QUAY_PIECE || (!gaps.length && a - from >= 2)) out.push([from, a]);
    from = b + 1;
  }
  return out;
}

/** The front point of the quay nearest a pier's root. */
function pierAt(h: HarbourPlan, p: { x0: number; z0: number }): number {
  let best = 0, d = Infinity;
  for (let i = 0; i < h.edge.length >> 1; i++) {
    const e = Math.hypot(h.edge[i * 2] - p.x0, h.edge[i * 2 + 1] - p.z0);
    if (e < d) { d = e; best = i; }
  }
  return best;
}

/** The quay's stretches between its gaps (each a harbour plan of its own for `harbourMesh`, with the piers rooted on it). */
export function quayPieces(h: HarbourPlan, gaps: readonly (readonly [number, number])[]): HarbourPlan[] {
  if (!gaps.length) return [h];
  return quayRuns(h, gaps).map(([from, to]) => {
    const cut = (v: readonly number[]) => v.slice(from * 2, to * 2);
    const piers = h.piers.filter((p) => { const i = pierAt(h, p); return i >= from && i < to; });
    return { ...h, edge: cut(h.edge), out: cut(h.out), back: cut(h.back), piers, berths: [] };
  });
}

/** Each kept stretch's paving as a ring (its front, then its back the other way): where the quay is walked on. */
export function quayRings(h: HarbourPlan, gaps: readonly (readonly [number, number])[]): number[][] {
  if (!gaps.length) return [h.quay];
  return quayRuns(h, gaps).map(([from, to]) => {
    const ring: number[] = [];
    for (let i = from; i < to; i++) ring.push(h.edge[i * 2], h.edge[i * 2 + 1]);
    for (let i = to - 1; i >= from; i--) ring.push(h.back[i * 2], h.back[i * 2 + 1]);
    return ring;
  });
}

/** Every bridge on the roads of `net` near (x, z). */
export function bridgesNear(net: RoadNet, hydro: Hydrology, x: number, z: number, reach: number, ready: (x: number, z: number) => boolean, joins?: Joins): Bridge[] {
  return net.roads.flatMap((d) => bridgesOn(d, hydro, x, z, reach, ready, joins));
}

/** The bridges are looked up by squares this wide (m). */
const BRIDGE_CELL = 32;
/** Feet this far or more under a deck are under the bridge (in the water, on the bank below), not on it, m. */
const UNDER_DECK = 1;

/** Every bridge of the land, looked up by where it stands: the decks one walks on and the sides one walks into. */
export class Bridges {
  private readonly cells = new Map<number, Bridge[]>();

  constructor(readonly list: readonly Bridge[]) {
    for (const b of list) {
      const r = b.half + 1;
      const i0 = Math.floor((Math.min(b.x0, b.x1) - r) / BRIDGE_CELL), i1 = Math.floor((Math.max(b.x0, b.x1) + r) / BRIDGE_CELL);
      const j0 = Math.floor((Math.min(b.z0, b.z1) - r) / BRIDGE_CELL), j1 = Math.floor((Math.max(b.z0, b.z1) + r) / BRIDGE_CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = bridgeKey(i, j);
        (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b);
      }
    }
  }

  /** The bridges whose squares hold (x, z) (each within a square of it). */
  near(x: number, z: number): readonly Bridge[] {
    return this.cells.get(bridgeKey(Math.floor(x / BRIDGE_CELL), Math.floor(z / BRIDGE_CELL))) ?? NO_BRIDGES;
  }

  /** The deck's top at (x, z), or null off every deck. With the feet at `y`: null where they are well under it (beneath the bridge). */
  deckTop(x: number, z: number, y?: number): number | null {
    let top: number | null = null;
    for (const b of this.near(x, z)) {
      const d = deckAt(b, x, z);
      if (d !== null && (y === undefined || y > d - UNDER_DECK) && (top === null || d > top)) top = d;
    }
    return top;
  }

  /** Whether a body of radius `r` at (x, z), its feet at `feet`, runs into a bridge's parapets or walls (`bridgeSideAt`). */
  sideAt(x: number, z: number, r: number, feet?: number): boolean {
    for (const b of this.near(x, z)) if (bridgeSideAt(b, x, z, r, feet)) return true;
    return false;
  }
}
const NO_BRIDGES: readonly Bridge[] = [];
const bridgeKey = (i: number, j: number): number => (i + 1048576) * 2097152 + (j + 1048576);

/**
 * Every bridge of a land (A2: laid out from its ways, never placed later): over the water each town's streets cross,
 * and each road's and track's crossings. A crossing two ways share (a town's road out and the road going on from it)
 * has one bridge.
 */
export function landBridges(net: RoadNet, hydro: Hydrology, towns: readonly Town[], height: (x: number, z: number) => number): Bridge[] {
  const all = [
    ...towns.flatMap((t) => townBridges(t, net, hydro, height, () => true) ?? []),
    ...bridgesNear(net, hydro, 0, 0, Infinity, () => true, { towns, height }),
  ];
  const out: Bridge[] = [];
  for (const b of all) if (!onQuay(b, towns) && !out.some((o) => overlap(o, b))) out.push(b);
  return out;
}

/** A bank under a deck stands at least this far under its top (m: the ground as drawn rides over a bank's hollow by about that); the deck is raised at most this much to clear one. */
const BANK_UNDER = 0.2, BANK_LIFT = 1.2;
/** An end's shape across: SHAPE_N points, taken SHAPE_OUT m past the end, each at most SHAPE_MOST m over or under its middle. */
const SHAPE_N = 5, SHAPE_OUT = 0.3, SHAPE_MOST = 0.8;

/** How much more hump deck `b` takes so that the ground (`height`) nowhere comes up through it (at most BANK_LIFT). */
function overBank(b: Pick<Bridge, 'x0' | 'z0' | 'y0' | 'x1' | 'z1' | 'y1' | 'half' | 'hump' | 'shape'>, height: (x: number, z: number) => number): number {
  const deck = { ...b, id: '', x: 0, z: 0, arches: [], level: 0, foot: 0 } as Bridge;
  const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, hi = b.half - PARAPET_T;
  let lift = 0;
  for (let m = 0.5; m < L - 0.25; m += 0.5) {
    const t = m / L, arc = Math.sin(Math.PI * t);
    for (const u of [-hi, 0, hi]) lift = Math.max(lift, (height(b.x0 + dx * t + nx * u, b.z0 + dz * t + nz * u) + BANK_UNDER - deckY(deck, t, u)) / arc);
  }
  return Math.min(lift, BANK_LIFT);
}

/** Whether bridges `a` and `b` stand in each other (a corner, an end or the middle of one on the other's deck, parapets and all). */
function overlap(a: Bridge, b: Bridge): boolean {
  const on = (p: Bridge, q: Bridge): boolean => {
    const dx = p.x1 - p.x0, dz = p.z1 - p.z0, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
    for (let t = 0; t <= 1; t += 0.125) for (const u of [-p.half, 0, p.half]) {
      const { t: tq, across } = frameOf(q, p.x0 + dx * t + nx * u, p.z0 + dz * t + nz * u);
      if (tq >= 0 && tq <= 1 && across < q.half) return true;
    }
    return false;
  };
  return on(a, b) || on(b, a);
}

/** Whether a harbour's quay or piers lie under any of bridge `b` (a town's street running on under its quay): no bridge there. */
function onQuay(b: Bridge, towns: readonly Town[]): boolean {
  const nx = -(b.z1 - b.z0), nz = b.x1 - b.x0, L = Math.hypot(nx, nz) || 1, r = b.half + 1.5;
  for (let t = 0; t <= 1; t += 0.1) for (const u of [-r, 0, r]) {
    const x = lerp(b.x0, b.x1, t) + (nx / L) * u, z = lerp(b.z0, b.z1, t) + (nz / L) * u;
    if (towns.some((q) => q.harbourFloor(x, z) !== null)) return true;
  }
  return false;
}

const STONE: Tint = [136, 129, 118], DECK: Tint = [120, 112, 100], UNDER: Tint = [84, 82, 78];
/** Pieces along the deck, m. */
const PIECE = 0.5;

/** Bridge `b` as a building mesh (the town's one building shader), around (ox, 0, oz) (its own middle when left out). */
export function bridgeMesh(b: Bridge, ox = b.x, oz = b.z): BuildingMesh {
  const k = new MeshKit();
  const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L = Math.hypot(dx, dz), ax = dx / L, az = dz / L;
  // Across: to the left of the way along.
  const nx = -az, nz = ax;
  const onDeck = (t: number, u: number, y: number) => [b.x0 - ox + dx * t + nx * u, y, b.z0 - oz + dz * t + nz * u];
  /** A quad facing `want` (x, y, z): the corners are turned round if they face the other way. */
  const face = (q: number[][], uv: number[][], want: number[], mat: number, tint: Tint) => {
    const [a, bb, c, d] = q;
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [d[0] - bb[0], d[1] - bb[1], d[2] - bb[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0) k.quad(a, bb, c, d, uv, mat, tint);
    else k.quad(a, d, c, bb, [uv[0], uv[3], uv[2], uv[1]], mat, tint);
  };
  const steps = Math.max(2, Math.ceil(L / PIECE)), h = b.half, hi = h - PARAPET_T;
  const under = (t: number) => archY(b, t) ?? b.foot;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps, s0 = t0 * L, s1 = t1 * L;
    const at = (t: number, u: number) => deckY(b, t, u);
    // The road over it.
    // (In strips across, so its ends follow the ground's shape.)
    for (let k = 0; k + 1 < SHAPE_N; k++) {
      const ua = -hi + (2 * hi * k) / (SHAPE_N - 1), ub = -hi + (2 * hi * (k + 1)) / (SHAPE_N - 1);
      face([onDeck(t0, ua, at(t0, ua)), onDeck(t1, ua, at(t1, ua)), onDeck(t1, ub, at(t1, ub)), onDeck(t0, ub, at(t0, ub))], [[s0, ua], [s1, ua], [s1, ub], [s0, ub]], [0, 1, 0], M.Ashlar, DECK);
    }
    // Under an arch: its curved underside.
    const tm = (t0 + t1) / 2;
    if (archY(b, tm) !== null) {
      const u0 = under(t0), u1 = under(t1);
      face([onDeck(t0, -h, u0), onDeck(t1, -h, u1), onDeck(t1, h, u1), onDeck(t0, h, u0)], [[s0, -h], [s1, -h], [s1, h], [s0, h]], [0, -1, 0], M.Rubble, UNDER);
    }
    for (const side of [1, -1]) {
      const out = [nx * side, 0, nz * side], inn = [-nx * side, 0, -nz * side];
      // The face, from the arch (or the foot) to the parapet's top.
      const d0 = at(t0, hi * side), d1 = at(t1, hi * side);
      const b0 = under(t0), b1 = under(t1), top0 = d0 + PARAPET, top1 = d1 + PARAPET;
      face([onDeck(t0, h * side, b0), onDeck(t1, h * side, b1), onDeck(t1, h * side, top1), onDeck(t0, h * side, top0)], [[s0, b0], [s1, b1], [s1, top1], [s0, top0]], out, M.Rubble, STONE);
      // The parapet's inside and its coping.
      face([onDeck(t0, hi * side, d0), onDeck(t1, hi * side, d1), onDeck(t1, hi * side, top1), onDeck(t0, hi * side, top0)], [[s0, d0], [s1, d1], [s1, top1], [s0, top0]], inn, M.Rubble, STONE);
      face([onDeck(t0, hi * side, top0), onDeck(t1, hi * side, top1), onDeck(t1, h * side, top1), onDeck(t0, h * side, top0)], [[s0, 0], [s1, 0], [s1, PARAPET_T], [s0, PARAPET_T]], [0, 1, 0], M.Ashlar, STONE);
    }
  }
  // The ends: the deck's lip, and the parapets' ends.
  for (const [t, dir] of [[0, -1], [1, 1]] as const) {
    const want = [ax * dir, 0, az * dir], yl = deckY(b, t, -h), yr = deckY(b, t, h);
    face([onDeck(t, -h, yl - 0.6), onDeck(t, h, yr - 0.6), onDeck(t, h, yr), onDeck(t, -h, yl)], [[-h, yl - 0.6], [h, yr - 0.6], [h, yr], [-h, yl]], want, M.Rubble, STONE);
    for (const side of [1, -1]) {
      const y = deckY(b, t, hi * side);
      face([onDeck(t, hi * side, y), onDeck(t, h * side, y), onDeck(t, h * side, y + PARAPET), onDeck(t, hi * side, y + PARAPET)], [[0, y], [PARAPET_T, y], [PARAPET_T, y + PARAPET], [0, y + PARAPET]], want, M.Rubble, STONE);
    }
  }
  return k.mesh();
}
