/**
 * The ways people walk in a settlement (plan 2e: a day at its places): its streets as a graph, and a route from one
 * door to another along them. Off the street at both ends straight to the door, as people step out of a house onto the
 * lane before it. Pure, laid out from the plan; the same in every worker.
 */
import { buildingEntrance, type TownBuilding, type TownPlan } from '@futuremagic/settlement';
import { MinHeap } from '@futuremagic/core';
import { toLocalOf, toWorldOf } from './furnish';

/** Street points this close are one crossing (m). */
const JOIN = 1;
/** A street's end this near another street (beyond its half width) meets it there (m). */
const MEETS = 2.5;
/** A way keeps this far off a house's walls (m): a body's half breadth and a little. */
const CLEAR = 0.35;
/** A way round goes from corner to corner no further apart than this (m). */
const SEEK = 40;
/** The obstacles ways go round are looked up by squares this wide (m). */
const CELL = 8;
/** Ways round a house go by points this far out from its corners (m), clear of the walls with room to turn. */
const ROUND = 0.9;

/** A street this much further off than the nearest (m) is taken to step onto it dry, not more. */
const DRY_DETOUR = 60;
/** A way round the water is looked for within this of its ends (m), over at most this many metre squares. */
const DRY_REACH = 120, DRY_CELLS = 100000;
/** The eight steps on the grid, each with its length. */
const STEPS8: readonly (readonly [number, number, number])[] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

/** A metre of street through the water counts for this many on dry ground: walked only where there is no dry way round. */
const WADE_COST = 25;
const pairKey = (a: number, b: number): number => Math.min(a, b) * 0x100000 + Math.max(a, b);

/** A way is looked at for water every this many m, and not within this of its ends (a door, a spot by the bank). */
const WET_STEP = 0.5, WET_ENDS = 0.6;

/** The water a settlement's ways keep out of, and the ways over it besides its streets. */
export interface WaysWater {
  /** Whether (x, z) is in a brook or river where no bridge carries one over it. */
  wading(x: number, z: number, margin: number): boolean;
  /** Ways laid over the water from the settlement (x, z pairs), walked as its streets are. */
  readonly ways?: readonly (readonly number[])[];
}

interface Seg {
  readonly a: number;
  readonly b: number;
}

export class TownWays {
  /** Node positions, x, z pairs. */
  private readonly xz: number[] = [];
  private readonly adj: number[][] = [];
  private readonly segs: Seg[] = [];

  /** The houses as ways must go round them: each one's walls (and the posts before its door) in its own frame. */
  private readonly houses: readonly HouseBox[];

  /** Where no one walks: a brook or river with no bridge over it (none: no water to keep out of). */
  private readonly wetAt: ((x: number, z: number, margin: number) => boolean) | null;

  constructor(plan: TownPlan, water?: WaysWater) {
    this.wetAt = water?.wading ?? null;
    this.houses = plan.buildings.map(houseBox);
    this.paddocks = plan.props.flatMap((p) => (p.kind === 'fence' ? [p.posts.flatMap((v, i) => (i % 3 === 1 ? [] : [v]))] : []));
    this.fences = paddockFences(plan);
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
    // The streets, and the tracks laid out over the water from the settlement (its farmland across a brook).
    const ways = [...plan.streets, ...(water?.ways ?? []).map((pts) => ({ pts, width: 3, closed: false }))];
    ways.forEach((s, si) => {
      const n = s.pts.length >> 1;
      if (n < 2) return;
      const ids = Array.from({ length: n }, (_, i) => node(s.pts[i * 2], s.pts[i * 2 + 1]));
      // (A street through the water where no bridge carries it is walked only where there is no other way: a brook is not waded for a shorter way.)
      const link = (a: number, b: number) => {
        if (this.legWet(...this.pointAt(a), ...this.pointAt(b), 0)) this.wading.add(pairKey(a, b));
        this.link(a, b);
        segOf.push(si);
      };
      for (let i = 0; i + 1 < n; i++) link(ids[i], ids[i + 1]);
      if (s.closed) link(ids[n - 1], ids[0]);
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

  /** The street links through the water (`pairKey`), and what a metre of one counts for against a dry one. */
  private readonly wading = new Set<number>();

  private cost(a: number, b: number): number {
    return this.wading.size && this.wading.has(pairKey(a, b)) ? WADE_COST : 1;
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

  /** Whether the way from (ax, az) to (bx, bz) (`route`) still goes through the water somewhere: no dry way there. */
  wades(ax: number, az: number, bx: number, bz: number): boolean {
    const way = this.route(ax, az, bx, bz);
    for (let i = 2; i < way.length; i += 2) if (this.legWet(way[i - 2], way[i - 1], way[i], way[i + 1])) return true;
    return false;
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
    if (!on || !off || (straight <= on.d + off.d && !this.legWet(ax, az, bx, bz))) return straight;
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
        const [vx, vz] = this.pointAt(v), d = d0 + Math.hypot(vx - ux, vz - uz) * this.cost(u, v);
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
    // (Never onto a stretch of street in the water: a path that ends in a brook is not walked into it.)
    const near = this.nearestSeg(x, z, (i) => !this.wading.has(pairKey(this.segs[i].a, this.segs[i].b))) ?? this.nearestSeg(x, z);
    // Onto the street by dry ground: across the water, the nearest street on this side of it instead.
    // (Not a street far off for it: then over the water by the nearest, round it where there is a way round.)
    const other = near && this.legWet(x, z, near.x, near.z) ? this.nearestDry(x, z) : null;
    const dry = other && near && other.d <= near.d + DRY_DETOUR ? other : near;
    this.onStreet.set(key, dry);
    return dry;
  }

  /** The nearest point on any segment that (x, z) reaches without wading (null: none does). */
  private nearestDry(x: number, z: number): ReturnType<TownWays['nearestSeg']> {
    let best: ReturnType<TownWays['nearestSeg']> = null;
    this.segs.forEach((_, i) => {
      const n = this.wading.has(pairKey(this.segs[i].a, this.segs[i].b)) ? null : this.nearestSeg(x, z, (k) => k === i);
      if (n && (!best || n.d < best.d) && !this.legWet(x, z, n.x, n.z)) best = n;
    });
    return best;
  }

  /** Whether the way from (ax, az) to (bx, bz) goes through water no bridge carries it over (a body's breadth at its ends let off). */
  legWet(ax: number, az: number, bx: number, bz: number, ends = WET_ENDS): boolean {
    if (!this.wetAt) return false;
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / WET_STEP);
    if (L < 1e-6 || (L <= 2 * ends && ends > 0)) return false;
    for (let k = 0; k <= n; k++) {
      const s = (k / n) * L;
      if (s < ends || s > L - ends) continue;
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (this.wetCell(x, z)) return true;
    }
    return false;
  }

  /** `wetAt` by the quarter metre, each point asked once. */
  private wetCell(x: number, z: number): boolean {
    const i = Math.round(x * 4), j = Math.round(z * 4), key = (i + 0x1000000) * 0x2000000 + (j + 0x1000000);
    let w = this.wetCells.get(key);
    if (w === undefined) this.wetCells.set(key, (w = this.wetAt!(i / 4, j / 4, 0)));
    return w;
  }

  private readonly wetCells = new Map<number, boolean>();

  /**
   * `way` (out of doors) with every leg that would cut through a house or a paddock's fence, or brush it, taken round
   * them instead: the shortest way by the houses' corners and the fences' posts (a row of houses as one, round its
   * ends, never into the gap between two that stand too close to pass). What an end of the way stands within (a
   * doorway's step, a spot hard by a wall) does not hold that end's leg back.
   */
  clear(way: readonly number[]): number[] {
    const out = [way[0], way[1]];
    for (let i = 2; i < way.length; i += 2) {
      const ax = out[out.length - 2], az = out[out.length - 1], bx = way[i], bz = way[i + 1];
      out.push(...this.clearLeg(ax, az, bx, bz));
    }
    return dedupe(out);
  }

  /** One leg of `clear`: the points after (ax, az) to (bx, bz), round what stands between. */
  private clearLeg(ax: number, az: number, bx: number, bz: number): readonly number[] {
    // (The same legs again and again: every way from a door or a spot begins with its leg onto the street.)
    const key = `${ax},${az},${bx},${bz}`, had = this.legs.get(key);
    if (had) return had;
    const skip = this.standsIn(ax, az).concat(this.standsIn(bx, bz));
    const leg = this.open(ax, az, bx, bz, skip) ? [bx, bz] : this.byCorners(ax, az, bx, bz, skip) ?? [bx, bz];
    this.legs.set(key, leg);
    return leg;
  }

  /** Legs cleared (`clearLeg`), by their ends. */
  private readonly legs = new Map<string, readonly number[]>();

  /** The paddocks' fences, as segments ax, az, bx, bz (their gates open). */
  private readonly fences: number[];

  /** What (x, z) stands within, a body's breadth out: houses by their index, fence segments by theirs after the houses'. */
  private standsIn(x: number, z: number): number[] {
    const g = this.grid(), i = Math.floor((x - g.x0) / CELL), j = Math.floor((z - g.z0) / CELL), out: number[] = [];
    if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return out;
    const nb = this.houses.length, f = this.fences;
    for (const o of g.cells[i + j * g.nx]) {
      if (o < nb) {
        const h = this.houses[o], [u, v] = toLocalOf(h.b, x, z);
        if (Math.abs(u - h.cu) < h.hu + CLEAR && Math.abs(v - h.cv) < h.hv + CLEAR) out.push(o);
      } else {
        const k = (o - nb) * 4;
        if (pointToSeg(x, z, f[k], f[k + 1], f[k + 2], f[k + 3]) < CLEAR) out.push(o);
      }
    }
    return out;
  }

  /** Whether the leg from (ax, az) to (bx, bz) keeps clear of every house's walls and fence but those in `skip`. */
  private open(ax: number, az: number, bx: number, bz: number, skip: readonly number[] = []): boolean {
    if (!this.dryOpen(ax, az, bx, bz, skip)) return false;
    return !this.legWet(ax, az, bx, bz);
  }

  /** `open` as the houses and fences have it, the water left out. */
  private dryOpen(ax: number, az: number, bx: number, bz: number, skip: readonly number[]): boolean {
    const g = this.grid(), stamp = ++this.stamp;
    const i0 = Math.floor((Math.min(ax, bx) - g.x0) / CELL), i1 = Math.floor((Math.max(ax, bx) - g.x0) / CELL);
    const j0 = Math.floor((Math.min(az, bz) - g.z0) / CELL), j1 = Math.floor((Math.max(az, bz) - g.z0) / CELL);
    // (A long leg across the grid: its cells along it, a cell's width either side; else every cell its box covers.)
    const long = (i1 - i0 + 1) * (j1 - j0 + 1) > 64, L = Math.hypot(bx - ax, bz - az);
    const test = (i: number, j: number): boolean => {
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return true;
      for (const o of g.cells[i + j * g.nx]) {
        if (this.seen[o] === stamp) continue;
        this.seen[o] = stamp;
        if (skip.includes(o) ? this.wallsHit(o, ax, az, bx, bz) : this.legHits(o, ax, az, bx, bz)) return false;
      }
      return true;
    };
    if (!long) {
      for (let j = Math.max(0, j0); j <= Math.min(g.nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(g.nx - 1, i1); i++) if (!test(i, j)) return false;
      return true;
    }
    const n = Math.ceil(L / (CELL / 2));
    for (let k = 0; k <= n; k++) {
      const ci = Math.floor((ax + ((bx - ax) * k) / n - g.x0) / CELL), cj = Math.floor((az + ((bz - az) * k) / n - g.z0) / CELL);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (!test(ci + di, cj + dj)) return false;
    }
    return true;
  }

  /**
   * Whether a leg from or to where one stands at obstacle `o` (before a temple's porch, by a fence) still goes through
   * a house's own walls (going past its door to the far side of it): never when an end is inside them.
   */
  private wallsHit(o: number, ax: number, az: number, bx: number, bz: number): boolean {
    if (o >= this.houses.length) return false;
    const b = this.houses[o].b, [ua, va] = toLocalOf(b, ax, az), [ub, vb] = toLocalOf(b, bx, bz);
    if ((Math.abs(ua) < b.hu && Math.abs(va) < b.hv) || (Math.abs(ub) < b.hu && Math.abs(vb) < b.hv)) return false;
    return crosses(ua, va, ub, vb, b.hu, b.hv);
  }

  /** Whether the leg comes within a body's breadth of obstacle `o` (a house by its index, else a fence segment). */
  private legHits(o: number, ax: number, az: number, bx: number, bz: number): boolean {
    const nb = this.houses.length;
    if (o < nb) {
      const h = this.houses[o], [ua, va] = toLocalOf(h.b, ax, az), [ub, vb] = toLocalOf(h.b, bx, bz);
      return crosses(ua - h.cu, va - h.cv, ub - h.cu, vb - h.cv, h.hu + CLEAR, h.hv + CLEAR);
    }
    const f = this.fences, k = (o - nb) * 4;
    return segToSeg(ax, az, bx, bz, f[k], f[k + 1], f[k + 2], f[k + 3]) < CLEAR;
  }

  /** The obstacles (`legHits`) by CELL square, each in every cell its box (a body's breadth out) touches; made once. */
  private grid(): { x0: number; z0: number; nx: number; nz: number; cells: number[][] } {
    if (this.cellGrid) return this.cellGrid;
    const boxes: [number, number, number, number][] = this.houses.map(({ b, cu, cv, hu, hv }) => {
      const [x, z] = toWorldOf(b, cu, cv);
      const r = Math.abs(Math.cos(b.angle)) * hu + Math.abs(b.vx) * hv, q = Math.abs(Math.sin(b.angle)) * hu + Math.abs(b.vz) * hv;
      return [x - r - CLEAR, z - q - CLEAR, x + r + CLEAR, z + q + CLEAR];
    });
    const f = this.fences;
    for (let k = 0; k < f.length; k += 4) boxes.push([Math.min(f[k], f[k + 2]) - CLEAR, Math.min(f[k + 1], f[k + 3]) - CLEAR, Math.max(f[k], f[k + 2]) + CLEAR, Math.max(f[k + 1], f[k + 3]) + CLEAR]);
    const x0 = Math.min(...boxes.map((b) => b[0]), 0) - CELL, z0 = Math.min(...boxes.map((b) => b[1]), 0) - CELL;
    const nx = Math.ceil((Math.max(...boxes.map((b) => b[2]), 0) - x0) / CELL) + 2, nz = Math.ceil((Math.max(...boxes.map((b) => b[3]), 0) - z0) / CELL) + 2;
    const cells: number[][] = Array.from({ length: nx * nz }, () => []);
    boxes.forEach(([a, b, c, d], o) => {
      for (let j = Math.floor((b - z0) / CELL); j <= Math.floor((d - z0) / CELL); j++) for (let i = Math.floor((a - x0) / CELL); i <= Math.floor((c - x0) / CELL); i++) cells[i + j * nx].push(o);
    });
    this.seen = new Uint32Array(boxes.length);
    return (this.cellGrid = { x0, z0, nx, nz, cells });
  }

  private cellGrid: { x0: number; z0: number; nx: number; nz: number; cells: number[][] } | null = null;
  /** Which obstacles one `open` has tested already (by its stamp). */
  private seen = new Uint32Array(0);
  private stamp = 0;

  /**
   * The points a way round may go by (x, z pairs; those within nothing): out from each house's corners, and out from
   * each paddock's posts (every third, and its ends) away from its middle. Made once.
   */
  private corners(): number[] {
    if (this.cornerXZ) return this.cornerXZ;
    const out: number[] = [];
    const add = (x: number, z: number) => { if (!this.standsIn(x, z).length) out.push(x, z); };
    for (const h of this.houses) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(...toWorldOf(h.b, h.cu + su * (h.hu + ROUND), h.cv + sv * (h.hv + ROUND)));
    for (const posts of this.paddocks) {
      const n = posts.length / 2;
      let cx = 0, cz = 0;
      for (let k = 0; k < n; k++) { cx += posts[k * 2] / n; cz += posts[k * 2 + 1] / n; }
      for (let k = 0; k < n; k++) {
        if (k % 3 && k !== n - 1) continue;
        const x = posts[k * 2], z = posts[k * 2 + 1], d = Math.hypot(x - cx, z - cz) || 1;
        add(x + ((x - cx) / d) * ROUND, z + ((z - cz) / d) * ROUND);
      }
    }
    return (this.cornerXZ = out);
  }

  /** Each paddock's fence posts, x, z pairs in order. */
  private readonly paddocks: number[][];
  private cornerXZ: number[] | null = null;
  /** Which corners each corner sees (`corners`' indices), and how far, near and far: worked out the first time asked. */
  private readonly sees = [new Map<number, { n: number; d: number }[]>(), new Map<number, { n: number; d: number }[]>()];

  /** The corners corner `k` sees: within SEEK (`far` false), or any (out among the fields, the corners far apart). */
  private cornerSees(k: number, far: boolean): { n: number; d: number }[] {
    const known = this.sees[far ? 1 : 0], had = known.get(k);
    if (had) return had;
    const c = this.corners(), x = c[k * 2], z = c[k * 2 + 1], out: { n: number; d: number }[] = [], reach = far ? Infinity : SEEK;
    for (let n = 0; n < c.length / 2; n++) {
      const d = Math.hypot(c[n * 2] - x, c[n * 2 + 1] - z);
      if (n !== k && d < reach && this.open(x, z, c[n * 2], c[n * 2 + 1])) out.push({ n, d });
    }
    known.set(k, out);
    return out;
  }

  /** The shortest way from (ax, az) to (bx, bz) by the corners (A*): the corners and the end; null: none. */
  private byCorners(ax: number, az: number, bx: number, bz: number, skip: readonly number[]): number[] | null {
    // (Corner to corner close by first, a short way round being the common one; with the long sights only if that
    // finds none.)
    return this.search(ax, az, bx, bz, skip, false) ?? this.search(ax, az, bx, bz, skip, true);
  }

  private search(ax: number, az: number, bx: number, bz: number, skip: readonly number[], far: boolean): number[] | null {
    const c = this.corners(), n = c.length / 2, goal = n, dist = new Float64Array(n + 1).fill(Infinity), prev = new Int32Array(n + 1).fill(-1);
    const heap = new MinHeap(), toGoal = (k: number) => Math.hypot(bx - c[k * 2], bz - c[k * 2 + 1]);
    // (From the corners near the start: the way round what stands in the way begins by it. All of them only if none
    // near is open.)
    for (const reach of far ? [Infinity] : [SEEK / 3, SEEK, Infinity]) {
      for (let k = 0; k < n; k++) {
        const d = Math.hypot(c[k * 2] - ax, c[k * 2 + 1] - az);
        if (d < reach && dist[k] === Infinity && this.open(ax, az, c[k * 2], c[k * 2 + 1], skip)) { dist[k] = d; prev[k] = -2; heap.push(d + toGoal(k), k); }
      }
      if (heap.size) break;
    }
    const done = new Uint8Array(n + 1);
    while (heap.size) {
      const u = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === goal) break;
      const ux = c[u * 2], uz = c[u * 2 + 1];
      if (this.open(ux, uz, bx, bz, skip)) {
        const d = dist[u] + Math.hypot(bx - ux, bz - uz);
        if (d < dist[goal]) { dist[goal] = d; prev[goal] = u; heap.push(d, goal); }
      }
      for (const { n: v, d } of this.cornerSees(u, far)) {
        if (dist[u] + d < dist[v]) { dist[v] = dist[u] + d; prev[v] = u; heap.push(dist[v] + toGoal(v), v); }
      }
    }
    if (prev[goal] < 0) return null;
    const out: number[] = [bx, bz];
    for (let k = prev[goal]; k >= 0; k = prev[k]) out.unshift(c[k * 2], c[k * 2 + 1]);
    return out;
  }

  private find(ax: number, az: number, bx: number, bz: number): number[] {
    return this.wetLegsRound(this.alongStreets(ax, az, bx, bz));
  }

  /** `way` with each leg that still goes through the water (no street reached dry, no way along them over it) taken round it by dry ground, where there is a way round. */
  private wetLegsRound(way: number[]): number[] {
    if (!this.wetAt) return way;
    const out = [way[0], way[1]];
    for (let i = 2; i < way.length; i += 2) {
      const ax = out[out.length - 2], az = out[out.length - 1], bx = way[i], bz = way[i + 1];
      const round = this.legWet(ax, az, bx, bz) ? this.dryRound(ax, az, bx, bz) : null;
      out.push(...(round ?? [bx, bz]));
    }
    return dedupe(out);
  }

  /**
   * The shortest way from (ax, az) to (bx, bz) over dry ground and the bridges (A* on the metre grid, then pulled straight):
   * the points after (ax, az), null where none is found within DRY_REACH m round them.
   */
  private dryRound(ax: number, az: number, bx: number, bz: number): number[] | null {
    const x0 = Math.floor(Math.min(ax, bx) - DRY_REACH), z0 = Math.floor(Math.min(az, bz) - DRY_REACH);
    const nx = Math.ceil(Math.max(ax, bx) + DRY_REACH) - x0, nz = Math.ceil(Math.max(az, bz) + DRY_REACH) - z0;
    const cell = (x: number, z: number) => Math.floor(x - x0) + Math.floor(z - z0) * nx;
    const s = cell(ax, az), g = cell(bx, bz), gi = g % nx, gj = Math.floor(g / nx);
    const dist = new Float32Array(nx * nz).fill(Infinity), prev = new Int32Array(nx * nz).fill(-1), heap = new MinHeap();
    const h = (c: number) => Math.hypot((c % nx) - gi, Math.floor(c / nx) - gj);
    dist[s] = 0;
    heap.push(h(s), s);
    const done = new Uint8Array(nx * nz);
    let seen = 0;
    while (heap.size && seen < DRY_CELLS) {
      const u = heap.pop();
      if (u === g) break;
      if (done[u]) continue;
      done[u] = 1;
      seen++;
      const ui = u % nx, uj = Math.floor(u / nx);
      for (const [di, dj, c] of STEPS8) {
        const vi = ui + di, vj = uj + dj;
        if (vi < 0 || vj < 0 || vi >= nx || vj >= nz) continue;
        const v = vi + vj * nx, d = dist[u] + c;
        // (The ends may stand at the water's edge.)
        if (d >= dist[v] || (v !== g && this.wetCell(x0 + vi + 0.5, z0 + vj + 0.5))) continue;
        dist[v] = d; prev[v] = u; heap.push(d + h(v), v);
      }
    }
    if (prev[g] < 0) return null;
    const cells: number[] = [];
    for (let c = prev[g]; c !== s && c >= 0; c = prev[c]) cells.unshift(x0 + (c % nx) + 0.5, z0 + Math.floor(c / nx) + 0.5);
    const pts = [ax, az, ...cells, bx, bz], out: number[] = [];
    // Pulled straight: from each point on to the furthest it reaches dry.
    for (let i = 0; i < pts.length / 2 - 1; ) {
      let j = pts.length / 2 - 1;
      while (j > i + 1 && this.legWet(pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1], 0)) j--;
      out.push(pts[j * 2], pts[j * 2 + 1]);
      i = j;
    }
    return out;
  }

  private alongStreets(ax: number, az: number, bx: number, bz: number): number[] {
    const on = this.streetNear(ax, az), off = this.streetNear(bx, bz);
    const straight = Math.hypot(bx - ax, bz - az);
    if (!on || !off || (straight <= on.d + off.d && !this.legWet(ax, az, bx, bz))) return [ax, az, bx, bz];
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
          const [vx, vz] = this.pointAt(v), d = dist[u] + Math.hypot(vx - ux, vz - uz) * this.cost(u, v);
          if (d < dist[v]) { dist[v] = d; prev[v] = u; heap.push(d, v); }
        }
      }
      // The goal's segment entered from whichever end comes out shorter.
      const ends = [G.a, G.b].map((g) => { const [x, z] = this.pointAt(g); return { g, d: dist[g] + Math.hypot(x - off.x, z - off.z) }; });
      const last = ends[0].d <= ends[1].d ? ends[0].g : ends[1].g;
      if (dist[last] === Infinity) {
        // The goal's street not reached from the start's (no street joins them): along the streets to the crossing nearest
        // the goal, then over the open ground (round the water if there is any between).
        if (!this.wetAt) return [ax, az, bx, bz];
        let best = -1, bd = Infinity;
        for (let v = 0; v < n; v++) {
          if (dist[v] === Infinity) continue;
          const [x, z] = this.pointAt(v), e = Math.hypot(x - bx, z - bz);
          if (e < bd) { bd = e; best = v; }
        }
        if (best < 0 || bd >= straight) return [ax, az, bx, bz];
        for (let v = best, chain: number[] = []; ; v = prev[v]) { chain.unshift(v); if (prev[v] < 0) { for (const c of chain) out.push(...this.pointAt(c)); break; } }
        out.push(bx, bz);
        return dedupe(out);
      }
      const chain: number[] = [];
      for (let v = last; v >= 0; v = prev[v]) chain.unshift(v);
      for (const v of chain) out.push(...this.pointAt(v));
    }
    out.push(off.x, off.z, bx, bz);
    return dedupe(out);
  }
}

/** A house as ways go round it: a box in its own frame (u along its front, v from front to back), about (cu, cv). */
interface HouseBox {
  readonly b: TownBuilding;
  readonly cu: number;
  readonly cv: number;
  readonly hu: number;
  readonly hv: number;
}

/** House `b`'s walls, and the posts standing before its door (the temple porch's columns) with them. */
function houseBox(b: TownBuilding): HouseBox {
  let u0 = -b.hu, u1 = b.hu, v0 = -b.hv;
  for (const p of buildingEntrance(b).posts) { u0 = Math.min(u0, p.u0); u1 = Math.max(u1, p.u1); v0 = Math.min(v0, p.v0); }
  return { b, cu: (u0 + u1) / 2, cv: (v0 + b.hv) / 2, hu: (u1 - u0) / 2, hv: (b.hv - v0) / 2 };
}

/** Does the segment (ax, az)-(bx, bz) cross the box |x| < hx, |z| < hz (Liang–Barsky)? */
export function crosses(ax: number, az: number, bx: number, bz: number, hx: number, hz: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q > 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax + hx) && clip(dx, hx - ax) && clip(-dz, az + hz) && clip(dz, hz - az) && t1 - t0 > 1e-6;
}

/** The paddocks' fences as segments (ax, az, bx, bz), the gate (the gap of more than 4 m between two posts) left out. */
export function paddockFences(plan: TownPlan): number[] {
  const seg: number[] = [];
  for (const p of plan.props) {
    if (p.kind !== 'fence') continue;
    for (let k = 0; k + 5 < p.posts.length; k += 3) {
      if (Math.hypot(p.posts[k + 3] - p.posts[k], p.posts[k + 5] - p.posts[k + 2]) > 4) continue;
      seg.push(p.posts[k], p.posts[k + 2], p.posts[k + 3], p.posts[k + 5]);
    }
  }
  return seg;
}

/** How far (px, pz) is from the segment (ax, az)-(bx, bz). */
export function pointToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}

/** How near two segments come to each other (0 where they cross). */
function segToSeg(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = side(cx, cz, dx, dz, ax, az), d2 = side(cx, cz, dx, dz, bx, bz), d3 = side(ax, az, bx, bz, cx, cz), d4 = side(ax, az, bx, bz, dx, dz);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pointToSeg(ax, az, cx, cz, dx, dz), pointToSeg(bx, bz, cx, cz, dx, dz), pointToSeg(cx, cz, ax, az, bx, bz), pointToSeg(dx, dz, ax, az, bx, bz));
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
