/**
 * The ways people walk in a settlement (plan 2e: a day at its places): its streets as a graph, and a route from one
 * door to another along them. Off the street at both ends straight to the door, as people step out of a house onto the
 * lane before it. Pure, laid out from the plan; the same in every worker.
 */
import type { TownPlan } from '@futuremagic/settlement';
import { MinHeap } from '@futuremagic/core';

/** Street points this close are one crossing (m). */
const JOIN = 1;
/** A street's end this near another street (beyond its half width) meets it there (m). */
const MEETS = 2.5;

interface Seg {
  readonly a: number;
  readonly b: number;
}

export class TownWays {
  /** Node positions, x, z pairs. */
  private readonly xz: number[] = [];
  private readonly adj: number[][] = [];
  private readonly segs: Seg[] = [];

  constructor(plan: TownPlan) {
    const key = new Map<string, number[]>();
    const node = (x: number, z: number): number => {
      const i = Math.floor(x / JOIN), j = Math.floor(z / JOIN);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        for (const n of key.get(`${i + di},${j + dj}`) ?? []) if (Math.hypot(this.xz[n * 2] - x, this.xz[n * 2 + 1] - z) < JOIN) return n;
      }
      const id = this.xz.length / 2;
      this.xz.push(x, z);
      this.adj.push([]);
      const k = `${i},${j}`;
      (key.get(k) ?? key.set(k, []).get(k)!).push(id);
      return id;
    };
    const ends: { n: number; street: number; half: number }[] = [];
    const segOf: number[] = [];
    plan.streets.forEach((s, si) => {
      const n = s.pts.length >> 1;
      if (n < 2) return;
      const ids = Array.from({ length: n }, (_, i) => node(s.pts[i * 2], s.pts[i * 2 + 1]));
      for (let i = 0; i + 1 < n; i++) { this.link(ids[i], ids[i + 1]); segOf.push(si); }
      if (s.closed) { this.link(ids[n - 1], ids[0]); segOf.push(si); }
      else ends.push({ n: ids[0], street: si, half: s.width / 2 }, { n: ids[n - 1], street: si, half: s.width / 2 });
    });
    // A street that ends against another (a lane off a road) joins it where it meets it.
    for (const e of ends) {
      const [x, z] = this.pointAt(e.n);
      const near = this.nearestSeg(x, z, (i) => segOf[i] !== e.street);
      if (near && near.d < e.half + MEETS) {
        const m = this.split(near.seg, near.x, near.z);
        this.link(e.n, m);
      }
    }
  }

  private pointAt(n: number): [number, number] {
    return [this.xz[n * 2], this.xz[n * 2 + 1]];
  }

  private link(a: number, b: number): void {
    if (a === b || this.adj[a].includes(b)) return;
    this.adj[a].push(b);
    this.adj[b].push(a);
    this.segs.push({ a, b });
  }

  /** A new node on segment `i` at (x, z), the segment split there. */
  private split(i: number, x: number, z: number): number {
    const { a, b } = this.segs[i];
    const id = this.xz.length / 2;
    this.xz.push(x, z);
    this.adj.push([]);
    this.adj[a] = this.adj[a].filter((n) => n !== b);
    this.adj[b] = this.adj[b].filter((n) => n !== a);
    this.segs[i] = { a, b: id };
    this.adj[a].push(id);
    this.adj[id].push(a);
    this.link(id, b);
    return id;
  }

  /** The nearest point on any segment (that `keep` keeps). */
  private nearestSeg(x: number, z: number, allow: (i: number) => boolean = () => true): { seg: number; x: number; z: number; d: number } | null {
    let best: { seg: number; x: number; z: number; d: number } | null = null;
    this.segs.forEach((s, i) => {
      if (!allow(i)) return;
      const [ax, az] = this.pointAt(s.a), [bx, bz] = this.pointAt(s.b);
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) best = { seg: i, x: px, z: pz, d };
    });
    return best;
  }

  /**
   * The way from (ax, az) to (bx, bz): flat x, z pairs from the one to the other, onto the nearest street, along the
   * streets, and off it again. Straight across when they are nearer to each other than to any street.
   */
  route(ax: number, az: number, bx: number, bz: number): number[] {
    // (The town never changes: a way once found is the way.)
    const key = `${ax},${az},${bx},${bz}`, had = this.routes.get(key);
    if (had) return had.slice();
    const way = this.find(ax, az, bx, bz);
    this.routes.set(key, way);
    return way.slice();
  }

  /** The nearest point on any street to (x, z), where a way from there steps onto it (null: no streets). */
  streetPoint(x: number, z: number): { x: number; z: number } | null {
    const on = this.streetNear(x, z);
    return on && { x: on.x, z: on.z };
  }

  /**
   * How long the way `route` would find from (ax, az) to (bx, bz) is (m), without finding it: onto the nearest street,
   * the shortest along the streets (from each crossing to all others, worked out once per crossing), off it again.
   */
  routeLength(ax: number, az: number, bx: number, bz: number): number {
    const on = this.streetNear(ax, az), off = this.streetNear(bx, bz), straight = Math.hypot(bx - ax, bz - az);
    if (!on || !off || straight <= on.d + off.d) return straight;
    if (on.seg === off.seg) return on.d + Math.hypot(off.x - on.x, off.z - on.z) + off.d;
    const S = this.segs[on.seg], G = this.segs[off.seg];
    let best = Infinity;
    for (const s of [S.a, S.b]) {
      const [sx, sz] = this.pointAt(s), from = this.distancesFrom(s), into = Math.hypot(sx - on.x, sz - on.z);
      for (const g of [G.a, G.b]) { const [gx, gz] = this.pointAt(g); best = Math.min(best, into + from[g] + Math.hypot(gx - off.x, gz - off.z)); }
    }
    return best === Infinity ? straight : on.d + best + off.d;
  }

  /** Each crossing's distance along the streets from crossing `s`, by crossing (worked out once). */
  private distancesFrom(s: number): Float64Array {
    const had = this.fromNode.get(s);
    if (had) return had;
    const n = this.xz.length / 2, dist = new Float64Array(n).fill(Infinity), heap = new MinHeap();
    dist[s] = 0;
    heap.push(0, s);
    while (heap.size) {
      const u = heap.pop(), d0 = heap.lastPriority;
      if (d0 !== dist[u]) continue;
      const [ux, uz] = this.pointAt(u);
      for (const v of this.adj[u]) {
        const [vx, vz] = this.pointAt(v), d = d0 + Math.hypot(vx - ux, vz - uz);
        if (d < dist[v]) { dist[v] = d; heap.push(d, v); }
      }
    }
    this.fromNode.set(s, dist);
    return dist;
  }

  private readonly fromNode = new Map<number, Float64Array>();

  /** Ways found, by their ends. */
  private readonly routes = new Map<string, number[]>();

  /** The nearest point on any segment to each end a way was found from (a door, a spot: the same ones again and again). */
  private readonly onStreet = new Map<string, ReturnType<TownWays['nearestSeg']>>();

  /** The nearest point on any segment to (x, z), found once for each point. */
  private streetNear(x: number, z: number): ReturnType<TownWays['nearestSeg']> {
    const key = `${x},${z}`;
    if (this.onStreet.has(key)) return this.onStreet.get(key)!;
    const near = this.nearestSeg(x, z);
    this.onStreet.set(key, near);
    return near;
  }

  private find(ax: number, az: number, bx: number, bz: number): number[] {
    const on = this.streetNear(ax, az), off = this.streetNear(bx, bz);
    const straight = Math.hypot(bx - ax, bz - az);
    if (!on || !off || straight <= on.d + off.d) return [ax, az, bx, bz];
    const out = [ax, az, on.x, on.z];
    if (on.seg !== off.seg) {
      // Dijkstra from the two ends of the start's segment (entered where one steps onto it) to those of the goal's,
      // stopped once both of those are reached. The nearest node next, the lowest numbered of equals (as a scan over
      // them all in order would take it: the same ways as ever).
      const n = this.xz.length / 2, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
      const S = this.segs[on.seg], G = this.segs[off.seg], heap = new MinHeap(), ties: number[] = [];
      for (const s of [S.a, S.b]) { const [x, z] = this.pointAt(s); dist[s] = Math.hypot(x - on.x, z - on.z); }
      for (const s of new Set([S.a, S.b])) heap.push(dist[s], s);
      while (heap.size && !(done[G.a] && done[G.b])) {
        const v0 = heap.pop(), d0 = heap.lastPriority;
        if (done[v0] || d0 !== dist[v0]) continue;
        // Every other node as near: the lowest numbered goes first, the rest back.
        ties.length = 0;
        let u = v0;
        while (heap.size && heap.peekPriority() === d0) {
          const w = heap.pop();
          if (done[w] || dist[w] !== d0) continue;
          if (w < u) { ties.push(u); u = w; } else if (w !== u) ties.push(w);
        }
        for (const w of ties) heap.push(d0, w);
        done[u] = 1;
        const [ux, uz] = this.pointAt(u);
        for (const v of this.adj[u]) {
          const [vx, vz] = this.pointAt(v), d = dist[u] + Math.hypot(vx - ux, vz - uz);
          if (d < dist[v]) { dist[v] = d; prev[v] = u; heap.push(d, v); }
        }
      }
      // The goal's segment entered from whichever end comes out shorter.
      const ends = [G.a, G.b].map((g) => { const [x, z] = this.pointAt(g); return { g, d: dist[g] + Math.hypot(x - off.x, z - off.z) }; });
      const last = ends[0].d <= ends[1].d ? ends[0].g : ends[1].g;
      if (dist[last] === Infinity) return [ax, az, bx, bz];
      const chain: number[] = [];
      for (let v = last; v >= 0; v = prev[v]) chain.unshift(v);
      for (const v of chain) out.push(...this.pointAt(v));
    }
    out.push(off.x, off.z, bx, bz);
    return dedupe(out);
  }
}

/** Points closer than 5 cm to the one before dropped. */
function dedupe(p: number[]): number[] {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) {
    if (Math.hypot(p[i] - out[out.length - 2], p[i + 1] - out[out.length - 1]) > 0.05) out.push(p[i], p[i + 1]);
  }
  return out;
}

/** How long a way is (m). */
export function wayLength(p: readonly number[]): number {
  // (Asked of the same few ways every frame for everyone walking them: measured once. Ways are never changed once made.)
  const had = LENGTHS.get(p);
  if (had !== undefined) return had;
  let L = 0;
  for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  LENGTHS.set(p, L);
  return L;
}

/** Ways' lengths measured (`wayLength`), by the way. */
const LENGTHS = new WeakMap<readonly number[], number>();

/** Walking on along a way at `speed` (m/s) where it heads `p` (alongWay's), facing `yaw` (the walker's: 0 faces −z; by default the way's heading). */
export function walkOn(p: { readonly dx: number; readonly dz: number }, speed: number, yaw = Math.atan2(-p.dx, -p.dz)): { vx: number; vz: number; yaw: number } {
  return { vx: p.dx * speed, vz: p.dz * speed, yaw };
}

/** How far along a way (m) its point nearest (x, z) is. */
export function nearestAlong(p: readonly number[], x: number, z: number): number {
  let best = Infinity, at = 0, run = 0;
  for (let i = 2; i < p.length; i += 2) {
    const sx = p[i] - p[i - 2], sz = p[i + 1] - p[i - 1], L2 = sx * sx + sz * sz, L = Math.sqrt(L2);
    const t = L2 > 0 ? Math.min(1, Math.max(0, ((x - p[i - 2]) * sx + (z - p[i - 1]) * sz) / L2)) : 0;
    const d = Math.hypot(p[i - 2] + sx * t - x, p[i - 1] + sz * t - z);
    if (d < best) { best = d; at = run + t * L; }
    run += L;
  }
  return at;
}

/** The point `d` metres along a way, and the way it heads there (x, z, heading as atan2(dx, dz)). */
export function alongWay(p: readonly number[], d: number): { x: number; z: number; dx: number; dz: number } {
  for (let i = 2; i < p.length; i += 2) {
    const sx = p[i] - p[i - 2], sz = p[i + 1] - p[i - 1], L = Math.hypot(sx, sz);
    if (d <= L || i === p.length - 2) {
      const t = L > 0 ? Math.min(1, Math.max(0, d / L)) : 1;
      return { x: p[i - 2] + sx * t, z: p[i - 1] + sz * t, dx: L > 0 ? sx / L : 0, dz: L > 0 ? sz / L : 1 };
    }
    d -= L;
  }
  return { x: p[0], z: p[1], dx: 0, dz: 1 };
}
