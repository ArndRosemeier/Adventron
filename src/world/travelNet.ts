/**
 * How the settlements are joined (plan 3e, A5): the layout's roads and tracks as one network, how far it is by road
 * from one settlement to another, and where the road towards another leaves a settlement's ground. Travellers walk
 * these (src/people/travel.ts); word goes no faster than they do. Read from the layout alone, the same for everyone
 * (A2). Pure.
 */
import type { Layout, RoadSite } from './layout';

/** A settlement as the network needs it: its id, and whether (x, z) is on its ground. */
export interface Ground {
  readonly id: string;
  near(x: number, z: number, r: number): boolean;
}

export interface TravelNet {
  /** The settlements on the network (those some road serves). */
  readonly settlements: readonly string[];
  /** Metres by road from settlement `a` to `b` (Infinity: no road joins them). */
  distance(a: string, b: string): number;
  /** Where the road from `a` towards `b` leaves `a`'s ground (world x, z), or null when no road joins them. */
  exit(a: string, b: string): { readonly x: number; readonly z: number } | null;
  /** The settlements `a` is joined to by road, nearest first. */
  joined(a: string): readonly string[];
}

interface Edge { readonly to: string; readonly len: number; readonly pts: readonly number[] }

/** The network of the layout's roads between the settlements given. */
export function travelNet(layout: Layout, grounds: readonly Ground[]): TravelNet {
  const roads = layout.filter((p): p is RoadSite => p.kind === 'road');
  const byId = new Map(roads.map((r) => [r.id, r]));
  const ids: string[] = [];
  for (const g of grounds) ids.push(g.id);
  // Each road is cut where a track joins it: nodes are the settlements, passes and those joins.
  const cuts = new Map<string, number[]>();
  for (const r of roads) {
    const on = byId.get(r.to);
    if (!on) continue;
    let l = cuts.get(on.id);
    if (!l) cuts.set(on.id, (l = []));
    l.push(nearestOn(on, r));
  }
  const node = (road: string, i: number) => `${road}@${i}`;
  const edges = new Map<string, Edge[]>();
  const roadBetween = (a: string, b: string, pts: number[]) => {
    let len = 0;
    for (let i = 3; i < pts.length; i += 3) len += Math.hypot(pts[i] - pts[i - 3], pts[i + 2] - pts[i - 1]);
    const back: number[] = [];
    for (let i = pts.length - 3; i >= 0; i -= 3) back.push(pts[i], pts[i + 1], pts[i + 2]);
    (edges.get(a) ?? edges.set(a, []).get(a)!).push({ to: b, len, pts });
    (edges.get(b) ?? edges.set(b, []).get(b)!).push({ to: a, len, pts: back });
  };
  for (const r of roads) {
    const n = r.pts.length / 3, at = [...new Set(cuts.get(r.id) ?? [])].sort((a, b) => a - b).filter((i) => i > 0 && i < n - 1);
    const end = byId.has(r.to) ? null : r.to;
    const stops = [0, ...at, n - 1];
    for (let k = 0; k + 1 < stops.length; k++) {
      const i0 = stops[k], i1 = stops[k + 1];
      const a = k === 0 ? r.from : node(r.id, i0);
      const b = k + 1 === stops.length - 1 ? (end ?? node(r.to, nearestOn(byId.get(r.to)!, r))) : node(r.id, i1);
      roadBetween(a, b, r.pts.slice(i0 * 3, i1 * 3 + 3) as number[]);
    }
  }
  // Shortest ways from each settlement (Dijkstra; a handful of nodes).
  const ways = new Map<string, Map<string, { len: number; path: readonly Edge[] }>>();
  for (const s of ids) {
    const best = new Map<string, { len: number; path: readonly Edge[] }>([[s, { len: 0, path: [] }]]);
    const open = new Set([s]);
    while (open.size) {
      let cur = '', curL = Infinity;
      for (const o of open) { const l = best.get(o)!.len; if (l < curL || (l === curL && o < cur)) { cur = o; curL = l; } }
      open.delete(cur);
      for (const e of edges.get(cur) ?? []) {
        const l = curL + e.len, had = best.get(e.to);
        if (had && had.len <= l) continue;
        best.set(e.to, { len: l, path: [...best.get(cur)!.path, e] });
        // (A settlement on the way is passed through, not gone round: the way goes on beyond it.)
        open.add(e.to);
      }
    }
    ways.set(s, best);
  }
  const groundOf = new Map(grounds.map((g) => [g.id, g]));
  const settlements = [...ids].filter((s) => (edges.get(s)?.length ?? 0) > 0).sort();
  return {
    settlements,
    distance: (a, b) => (a === b ? 0 : ways.get(a)?.get(b)?.len ?? Infinity),
    exit: (a, b) => {
      const path = a === b ? null : ways.get(a)?.get(b)?.path;
      if (!path?.length) return null;
      const g = groundOf.get(a)!;
      for (const e of path) for (let i = 0; i < e.pts.length; i += 3) if (!g.near(e.pts[i], e.pts[i + 2], 0)) return { x: e.pts[i], z: e.pts[i + 2] };
      const p = path[path.length - 1].pts;
      return { x: p[p.length - 3], z: p[p.length - 1] };
    },
    joined: (a) => settlements.filter((b) => b !== a && Number.isFinite(ways.get(a)?.get(b)?.len ?? Infinity))
      .sort((x, y) => ways.get(a)!.get(x)!.len - ways.get(a)!.get(y)!.len || (x < y ? -1 : 1)),
  };
}

/** The point of road `on` nearest where `r` ends (its index): where `r` joins it. */
function nearestOn(on: RoadSite, r: RoadSite): number {
  const x = r.pts[r.pts.length - 3], z = r.pts[r.pts.length - 1];
  let best = 0, bestD = Infinity;
  for (let i = 0; i < on.pts.length; i += 3) { const d = Math.hypot(on.pts[i] - x, on.pts[i + 2] - z); if (d < bestD) { bestD = d; best = i / 3; } }
  return best;
}
