/**
 * The one way-finder over open ground (docs/ARCHITECTURE.md, the movement seam): A* on a square grid round what is in
 * the way, then pulled straight. A town's ways round the water (world/townWays.ts) and the ways out over the land to a
 * camp (Ground.way, world/ground.ts) both find theirs here, so a way round the water is found one way only.
 */
import { MinHeap } from '@futuremagic/core';

/** How a way is searched for. */
export interface RouteGrid {
  /** The grid's cell (m). */
  readonly cell: number;
  /** How far round the two ends the way may stray (m). */
  readonly reach: number;
  /** At most this many cells are looked at. */
  readonly most: number;
  /** A cell is as its middle and its four corners (the worst of them): nothing narrower than a cell slips between them. */
  readonly corners?: boolean;
  /** The heuristic weighed by this (> 1: found sooner, a little longer than the shortest). */
  readonly greed?: number;
  /** With `RouteBounds.height`: a step up or down steeper than this (rise over run) is no step, and a metre climbed costs `climb` walked. */
  readonly steep?: number;
  readonly climb?: number;
}

/** What a way may cross. */
export interface RouteBounds {
  /** What walking a metre at (x, z) costs on top of the metre: 0 open ground, Infinity none (water one cannot cross). */
  toll(x: number, z: number): number;
  /** Whether a straight leg cannot be walked (for pulling the way straight); none: a leg is walked where every cell it crosses is open, and no steeper than the grid's `steep`. */
  legBlocked?(ax: number, az: number, bx: number, bz: number): boolean;
  /** The ground's height, for the climb (RouteGrid.steep, .climb). */
  height?(x: number, z: number): number;
}

const STEPS8: readonly (readonly [number, number, number])[] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

/**
 * The cheapest way from (ax, az) to (bx, bz) by what `bounds` asks (A* on `grid`, then pulled straight: from each point
 * on to the furthest it reaches by a leg not blocked): the points after (ax, az), null where none is found within the
 * grid's reach and count. The ends may stand where it is shut (a door at the water's edge).
 */
export function routeRound(ax: number, az: number, bx: number, bz: number, bounds: RouteBounds, grid: RouteGrid): number[] | null {
  const C = grid.cell, R = grid.reach, greed = grid.greed ?? 1;
  const x0 = Math.min(ax, bx) - R, z0 = Math.min(az, bz) - R;
  const nx = Math.ceil((Math.max(ax, bx) + R - x0) / C), nz = Math.ceil((Math.max(az, bz) + R - z0) / C), N = nx * nz;
  const cell = (x: number, z: number) => Math.floor((x - x0) / C) + Math.floor((z - z0) / C) * nx;
  const middle = (c: number): [number, number] => [x0 + ((c % nx) + 0.5) * C, z0 + (Math.floor(c / nx) + 0.5) * C];
  const s = cell(ax, az), g = cell(bx, bz), gi = g % nx, gj = Math.floor(g / nx);
  const dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = new MinHeap(), done = new Uint8Array(N);
  // Each cell's toll and height, asked once (NaN: not yet); a corner's toll, shared by the four cells round it.
  const tolls = new Float32Array(N).fill(NaN), heights = new Float32Array(N).fill(NaN);
  const cornerTolls = grid.corners ? new Float32Array((nx + 1) * (nz + 1)).fill(NaN) : null;
  const cornerToll = (i: number, j: number): number => {
    const k = i + j * (nx + 1);
    if (Number.isNaN(cornerTolls![k])) cornerTolls![k] = bounds.toll(x0 + i * C, z0 + j * C);
    return cornerTolls![k];
  };
  const toll = (c: number): number => {
    if (Number.isNaN(tolls[c])) {
      const [x, z] = middle(c), i = c % nx, j = Math.floor(c / nx);
      tolls[c] = cornerTolls ? Math.max(bounds.toll(x, z), cornerToll(i, j), cornerToll(i + 1, j), cornerToll(i, j + 1), cornerToll(i + 1, j + 1)) : bounds.toll(x, z);
    }
    return tolls[c];
  };
  const heightOf = (c: number): number => {
    if (Number.isNaN(heights[c])) heights[c] = bounds.height!(...middle(c));
    return heights[c];
  };
  const climbs = !!bounds.height && grid.steep !== undefined;
  const toGoal = (c: number) => Math.hypot((c % nx) - gi, Math.floor(c / nx) - gj) * C * greed;
  dist[s] = 0;
  heap.push(toGoal(s), s);
  let seen = 0;
  while (heap.size && seen < grid.most) {
    const u = heap.pop();
    if (u === g) break;
    if (done[u]) continue;
    done[u] = 1;
    seen++;
    const ui = u % nx, uj = Math.floor(u / nx);
    for (const [di, dj, len] of STEPS8) {
      const vi = ui + di, vj = uj + dj;
      if (vi < 0 || vj < 0 || vi >= nx || vj >= nz) continue;
      const v = vi + vj * nx, t = v === g ? 0 : toll(v);
      if (t === Infinity) continue;
      // (No cutting a corner: a step on the slant goes only where both cells beside it are open too.)
      if (di && dj && (toll(ui + di + uj * nx) === Infinity || toll(ui + (uj + dj) * nx) === Infinity)) continue;
      let d = dist[u] + len * C * (1 + t);
      if (climbs) {
        const rise = Math.abs(heightOf(v) - heightOf(u));
        if (rise > grid.steep! * len * C) continue;
        d += (grid.climb ?? 0) * rise;
      }
      if (d >= dist[v]) continue;
      dist[v] = d; prev[v] = u; heap.push(d + toGoal(v), v);
    }
  }
  if (prev[g] < 0) return s === g ? [bx, bz] : null;
  const cells: number[] = [];
  for (let c = prev[g]; c !== s && c >= 0; c = prev[c]) cells.unshift(...middle(c));
  // A leg by the cells it crosses (looked at every half cell): all open and, climbing, no step between them too steep.
  const cellsLeg = (px: number, pz: number, qx: number, qz: number): boolean => {
    const L = Math.hypot(qx - px, qz - pz), n = Math.max(1, Math.ceil((L * 2) / C));
    let last = -1;
    for (let k = 0; k <= n; k++) {
      const c = cell(px + ((qx - px) * k) / n, pz + ((qz - pz) * k) / n);
      if (c === last || c < 0 || c >= N) continue;
      if (c !== s && c !== g && toll(c) > 0) return true;
      if (climbs && last >= 0 && Math.abs(heightOf(c) - heightOf(last)) > grid.steep! * Math.hypot(...middleGap(c, last))) return true;
      last = c;
    }
    return false;
  };
  const middleGap = (a: number, b: number): [number, number] => { const [p, q] = middle(a), [r, t] = middle(b); return [p - r, q - t]; };
  const legBlocked = bounds.legBlocked ? bounds.legBlocked.bind(bounds) : cellsLeg;
  const pts = [ax, az, ...cells, bx, bz], out: number[] = [];
  for (let i = 0; i < pts.length / 2 - 1; ) {
    let j = pts.length / 2 - 1;
    while (j > i + 1 && legBlocked(pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1])) j--;
    out.push(pts[j * 2], pts[j * 2 + 1]);
    i = j;
  }
  return out;
}
