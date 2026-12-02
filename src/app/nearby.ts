/**
 * What is within the hero's reach, for the search key when no fight or camp has anything (game/lookAround.ts says it):
 * the inn's notice board and what is pinned on it, something dropped in the street, the house's things in a room
 * (a bench, a keg) and the town's fixtures out of doors (a stall, the well). Read from the one ground truth (A2): the
 * settlement's things as its people's day leaves them, and its plan.
 */
import type { Thing, Things } from '@futuremagic/things';
import type { Town } from '../world/town';
import type { Society } from '../people/society';
import type { Found, NoticeSeen } from '../game/lookAround';

/** How far the hero reaches to search (m), and how far up or down (a room's floor). */
const REACH = 1.8, FIXTURE_REACH = 2.6, STOREY = 1.6;

export interface NearbyWorld {
  readonly towns: readonly Town[];
  /** The living society of a town (its things as its people's day leaves them), if it is near. */
  societyOf(town: Town): Society | null;
  /** The setting's kind of notice (none: no boards). */
  readonly notice: string | null;
}

/** The town whose ground (x, z) is on or near. */
export function townAt(towns: readonly Town[], x: number, z: number): Town | null {
  let best: Town | null = null, bestD = Infinity;
  for (const t of towns) {
    const d = Math.hypot(t.plan.centre[0] - x, t.plan.centre[1] - z);
    if (d < t.plan.radius * 2 + 100 && d < bestD) { best = t; bestD = d; }
  }
  return best;
}

/** What the hero standing at (x, y, z) finds within reach (null: nothing). */
export function foundNear(w: NearbyWorld, x: number, y: number, z: number): Found | null {
  const town = townAt(w.towns, x, z);
  if (!town) return null;
  const s = w.societyOf(town), things: Things = s?.things ?? town.furnished().things;
  const name = (id: unknown) => (typeof id === 'string' ? s?.residents.get(id)?.def.name ?? null : null);
  const level = (t: Thing) => Math.abs(t.y - y) < STOREY;
  const near = things.find({ near: { x, z, r: REACH } }).filter(level);
  // The notice board first: reading it is the search's use indoors.
  const board = near.find((t) => things.kindOf(t).offers.some((o) => o.activity === 'read the notices'));
  if (board) {
    const notices: NoticeSeen[] = [];
    if (w.notice) for (const n of things.find({ on: board.id })) {
      if (n.kind !== w.notice || n.state.settled !== undefined) continue;
      const author = name(n.state.author);
      if (author) notices.push({ author, lost: n.state.wants !== undefined ? null : String(n.state.what ?? 'thing') });
    }
    return { kind: 'board', notices };
  }
  const dropped = (s?.lying ?? []).filter((t) => Math.hypot(t.x - x, t.z - z) < REACH && level(t));
  if (dropped.length) return { kind: 'dropped', what: dropped[0].kind };
  // The nearest of the house's things (not what is lost or pinned) and the town's fixtures.
  let thing: Thing | null = null, thingD = Infinity;
  for (const t of near) {
    if (t.state.lost !== undefined || t.kind === w.notice) continue;
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < thingD) { thing = t; thingD = d; }
  }
  let fixture: string | null = null, fixD = Infinity;
  for (const f of town.plan.fixtures) {
    const d = Math.hypot(f.x - x, f.z - z);
    if (d < FIXTURE_REACH && d < fixD) { fixture = f.kind; fixD = d; }
  }
  if (thing && thingD <= fixD) {
    const owner = name(thing.owner);
    return { kind: 'thing', what: thing.kind, ...(owner ? { owner } : {}) };
  }
  return fixture ? { kind: 'fixture', what: fixture } : null;
}
