/**
 * Where people go themselves for what their house runs short of (src/people/goals.ts, InnDef.stocks): wood from the
 * nearest stand of trees out of town, ale and the like from the nearest other settlement. Read from the land itself,
 * the same for everyone and every seed (A2: nothing placed for the player). Pure.
 */
import { canopySampler, type Canopy } from './canopy';
import type { Terrain } from './terrain';

/** A stand of trees: at least this much of the ground under crowns. */
const WOODED = 0.35;
/** Looked for on rings this far apart, out to this far (m), in this many directions. */
const RING = 100, FURTHEST = 2500, DIRECTIONS = 16;

/** `whereFrom` for a society's world: `woods` and `village`, nearest (x, z); null where there is none. */
export function fetchFrom(terrain: Terrain): (from: string, x: number, z: number) => { x: number; z: number } | null {
  const sample = canopySampler(terrain), c: Canopy = { cover: 0, height: 0, spacing: 0, conifer: 0 };
  const woods = new Map<string, { x: number; z: number } | null>();
  return (from, x, z) => {
    if (from === 'village') {
      let best: { x: number; z: number; d: number } | null = null;
      for (const t of terrain.towns) {
        const [tx, tz] = t.plan.centre, d = Math.hypot(tx - x, tz - z);
        if (!t.near(x, z, 0) && (!best || d < best.d)) best = { x: tx, z: tz, d };
      }
      return best && { x: best.x, z: best.z };
    }
    if (from !== 'woods') return null;
    const key = `${Math.round(x / 50)},${Math.round(z / 50)}`;
    if (!woods.has(key)) {
      let found: { x: number; z: number } | null = null;
      for (let r = RING; r <= FURTHEST && !found; r += RING) {
        for (let i = 0; i < DIRECTIONS && !found; i++) {
          const a = (i / DIRECTIONS) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          if (terrain.towns.some((t) => t.near(px, pz, 0))) continue;
          if (sample(px, pz, c).cover >= WOODED) found = { x: px, z: pz };
        }
      }
      woods.set(key, found);
    }
    return woods.get(key)!;
  };
}
