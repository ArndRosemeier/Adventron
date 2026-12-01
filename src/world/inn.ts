/**
 * The inn's taproom as tagged things (plan 3a): its plan keeps what it fixes (the door, the hearth with its chimney,
 * the stairs up), its own counter, barrels and tables give way to the setting's taproom laid by hand (contract
 * `InnPiece`: the bar, the shelves behind it, the long tables), and the setting's dressing fills in the rest by the
 * kinds' rules. Every piece is drawn by its own model (render/things), so the plan drawn keeps only what the plan
 * fixes, and the plan walked round holds every piece standing on the floor as a block. Pure; laid out from the seed,
 * the same in every worker.
 */
import { dress, offerSpots, spotPose, type Thing, type Things } from '@futuremagic/things';
import { roomPath, type InteriorFixture, type InteriorPlan, type TownBuilding } from '@futuremagic/settlement';
import { deriveSeed } from '@futuremagic/core';
import type { InnDef, InnPiece } from '../setting/contract';
import { asFitting, houseAreas, toLocalOf, toWorldOf, yawOfLocal, type Furnished } from './furnish';

/** The plan's own furniture on the ground floor, which the hand-laid taproom replaces. */
const REPLACED: ReadonlySet<string> = new Set(['counter', 'barrel', 'table', 'bench', 'hearth']);
/** Kept clear before the doorway, into the room (m), and at least this far round the stairs' foot. */
const DOOR_CLEAR = 1.4, STAIR_CLEAR = 0.9;
/** Floor kept at a table's ends (m), and between a table and the benches drawn up to it. */
const END_CLEAR = 0.45, SEAT_GAP = 0.08;
/** Pieces stand this far in from the walls at least (m; a hand's breadth). */
const WALL_GAP = 0.03;
/**
 * Behind a bench by a wall, at least this much more floor than a table's `clear` (m): a way to walk behind it to one's
 * seat (a person 0.6 m across, roomPath's grid 0.2 m), not a gap only a cat gets through.
 */
const WALL_WAY = 0.45;

/** A box in the building's frame: middle, half extents along a and b. */
interface Box { a: number; b: number; ha: number; hb: number }
const meets = (p: Box, q: Box, gap = 0): boolean => Math.abs(p.a - q.a) < p.ha + q.ha + gap && Math.abs(p.b - q.b) < p.hb + q.hb + gap;

/**
 * Furnish inn `b` (its interior `plan`) into `things` as its taproom (`inn`: the setting's), the hearth where the plan
 * has it. Returns the plan walked (with every piece as a block)
 * and the plan drawn (without the plan's own furniture).
 */
export function furnishInn(
  things: Things, town: string, b: TownBuilding, plan: InteriorPlan, inn: InnDef, height: (x: number, z: number) => number, seed: number,
): Furnished {
  const { household, room, yard, floor } = houseAreas(things, town, b, plan, height, ['inn', 'taproom', 'indoors']);
  const S = plan.storeys[0];
  const ground = plan.fixtures.filter((f) => f.storey === 0);
  const hearth = ground.find((f) => f.kind === 'hearth');
  const stair = ground.find((f) => f.kind === 'stair');
  const kept = plan.fixtures.filter((f) => f.storey !== 0 || !REPLACED.has(f.kind));
  // The hearth on a side wall or the back one; the frame turned so the fire is on −a (on a side) or the stairs on +a.
  const side = hearth ? Math.abs(hearth.a) - S.a1 > Math.abs(hearth.b) - S.b1 - 1e-6 && Math.abs(hearth.b - S.b1) > 0.7 : false;
  const flip = side ? (hearth!.a > 0 ? -1 : 1) : stair && stair.a < 0 ? -1 : 1;
  const ha = (S.a1 - S.a0) / 2, hb = (S.b1 - S.b0) / 2, ma = (S.a1 + S.a0) / 2, mb = (S.b1 + S.b0) / 2;

  // What already stands: the stairs (and room to step off them), the hearth, the way in at the door.
  const blocked: Box[] = [];
  for (const f of kept) if (f.kind === 'stair') blocked.push({ a: f.a, b: f.b, ha: f.w / 2 + STAIR_CLEAR * 0.5, hb: f.d / 2 + STAIR_CLEAR });
  // (The doorway is the middle of the front, `doorW` either side; a single leaf stands open against one jamb.)
  blocked.push({ a: 0, b: S.b0 + DOOR_CLEAR / 2, ha: plan.doorW + 0.4, hb: DOOR_CLEAR / 2 });

  const layAt = (kind: string, a: number, bb: number, fa: number, fb: number, id: string): Thing => {
    const [x, z] = toWorldOf(b, a, bb);
    return things.create(kind, { id: `${kind}:${town}#${b.id}:${id}`, x, y: floor, z, yaw: yawOfLocal(b, fa, fb), area: room, owner: household });
  };

  // The hearth, its back to the wall where the plan has its chimney, facing the room.
  let fire: { a: number; b: number; fa: number; fb: number } | null = null;
  if (hearth) {
    const k = things.catalogue.kind('hearth');
    const alongA = hearth.w < hearth.d; // against a side wall: the fire faces along a
    const [fa, fb] = alongA ? [hearth.a < 0 ? 1 : -1, 0] : [0, hearth.b < 0 ? 1 : -1];
    const a = alongA ? (fa > 0 ? S.a0 : S.a1) + fa * (k.size!.d / 2 + WALL_GAP) : hearth.a;
    const bb = alongA ? hearth.b : (fb > 0 ? S.b0 : S.b1) + fb * (k.size!.d / 2 + WALL_GAP);
    layAt('hearth', a, bb, fa, fb, 'hearth');
    fire = { a, b: bb, fa, fb };
    // It and the floor before it (the settle faces it from there).
    const front = 1.2, box = alongA ? { a: a + fa * front / 2, b: bb, ha: k.size!.d / 2 + front / 2, hb: k.size!.w / 2 } : { a, b: bb + fb * front / 2, ha: k.size!.w / 2, hb: k.size!.d / 2 + front / 2 };
    blocked.push(box);
  }

  // The pieces laid by hand, in order; one that does not fit is left out.
  interface Placed { a: number; bb: number; fa: number; fb: number; ka: number; kb: number; alongA: boolean; need: Box; fits: boolean }
  const placePiece = (p: InnPiece): Placed | null => {
    if (p.hearth && p.hearth !== (side ? 'side' : 'back')) return null;
    const k = things.catalogue.kind(p.kind);
    if (!k.size) return null;
    let [fa, fb] = p.face === 'front' ? [0, -1] : p.face === 'back' ? [0, 1] : p.face === 'left' ? [-flip, 0] : [flip, 0];
    let a = ma + flip * (p.a[0] * ha + p.a[1]), bb = mb + p.b[0] * hb + p.b[1];
    if (p.byHearth !== undefined) {
      if (!fire) return null;
      a = fire.a + fire.fa * p.byHearth; bb = fire.b + fire.fb * p.byHearth;
      [fa, fb] = [-fire.fa, -fire.fb];
    }
    const alongA = fa !== 0;
    const ka = alongA ? k.size.d / 2 : k.size.w / 2, kb = alongA ? k.size.w / 2 : k.size.d / 2;
    // Against a wall it was laid at: its back to the wall, not through it.
    a = Math.min(S.a1 - ka - WALL_GAP, Math.max(S.a0 + ka + WALL_GAP, a));
    bb = Math.min(S.b1 - kb - WALL_GAP, Math.max(S.b0 + kb + WALL_GAP, bb));
    // Its own use's floor: before a bar its drinkers; round a table (`clear`) its benches and a way past, along its
    // sides (where the benches go) and a little at its ends.
    const front = k.place?.front ?? 0, clear = p.clear ?? 0;
    const need: Box = clear
      ? { a, b: bb, ha: ka + (alongA ? clear : END_CLEAR), hb: kb + (alongA ? END_CLEAR : clear) }
      : { a: a + fa * front / 2, b: bb + fb * front / 2, ha: ka + Math.abs(fa) * front / 2, hb: kb + Math.abs(fb) * front / 2 };
    // (A table's ends may come up to a wall; never its sides, and a bench along a side has a way behind it.)
    const slack = clear ? END_CLEAR : 0, sides = clear && p.seats ? -WALL_WAY : 0.05;
    const fits = Math.abs(need.a - ma) + need.ha <= ha + (alongA ? sides : slack) && Math.abs(need.b - mb) + need.hb <= hb + (alongA ? slack : sides) && !blocked.some((q) => meets(need, q));
    return { a, bb, fa, fb, ka, kb, alongA, need, fits };
  };
  const layPiece = (p: InnPiece, i: number, at: Placed): void => {
    const { a, bb, fa, fb, ka, kb, alongA } = at;
    layAt(p.kind, a, bb, fa, fb, `${i}`);
    blocked.push(at.need);
    // Its seats along its sides (or its front), facing it.
    if (p.seats) {
      const sk = things.catalogue.kind(p.seats.kind), off = (alongA ? ka : kb) + SEAT_GAP + sk.size!.d / 2, len = 2 * (alongA ? kb : ka);
      const n = p.seats.each ? Math.max(1, Math.floor(len / p.seats.each)) : 1;
      // Its front is (fa, fb): the sides are ±(fa, fb) from its middle.
      for (const s of p.seats.sides === 'both' ? [1, -1] : [1]) {
        for (let j = 0; j < n; j++) {
          const along = (j - (n - 1) / 2) * (p.seats.each ?? 0), [ua, ub] = [fb, -fa];
          layAt(p.seats.kind, a + s * fa * off + ua * along, bb + s * fb * off + ub * along, -s * fa, -s * fb, `${i}:${s > 0 ? 'f' : 'b'}${j}`);
        }
      }
    }
  };
  const spread: { p: InnPiece; i: number }[] = [];
  inn.lay.forEach((p: InnPiece, i) => {
    // (The pieces laid with room round them, when spread: after the rest, below.)
    if (inn.spread !== undefined && p.clear) { spread.push({ p, i }); return; }
    const at = placePiece(p);
    if (at && (at.fits || p.must)) layPiece(p, i, at);
  });
  // Spread: each next where it stands furthest from those laid before (the first: the first that fits).
  const laid: Box[] = [];
  for (let n = 0; n < (inn.spread ?? 0); n++) {
    let best: { p: InnPiece; i: number; at: Placed } | null = null, far = -1;
    for (const c of spread) {
      const at = placePiece(c.p);
      if (!at?.fits) continue;
      const d = laid.length ? Math.min(...laid.map((q) => Math.hypot(q.a - at.need.a, q.b - at.need.b))) : 0;
      if (d > far + 1e-6) { far = d; best = { ...c, at }; }
      if (!laid.length) break;
    }
    if (!best) break;
    layPiece(best.p, best.i, best.at);
    laid.push(best.at.need);
  }

  // At the foot of the stairs up, the way to the rooms above (where the household sleeps, out of sight).
  const up = plan.stairs.find((x) => x.storey === 0);
  if (up && things.catalogue.has('upstairs')) layAt('upstairs', up.a - up.da * 0.45, up.b - up.db * 0.45, up.da, up.db, 'up');

  // The rest by the kinds' rules.
  dress(things, room, inn.dress, { seed: deriveSeed(seed, 'inn', town, b.id) });

  // Every piece standing on the floor is walked round as a block; only the plan's own fittings are drawn by the plan.
  const blocksOf = (): InteriorFixture[] => {
    const out: InteriorFixture[] = [];
    for (const t of things.find({ area: room })) {
      const k = things.kindOf(t);
      if (!k.size || t.on !== undefined || k.solid === false || k.place?.stand === 'hang') continue;
      out.push(asFitting(b, t, 'table', k.size));
    }
    return out;
  };
  // A seat nobody can walk to from the door (shut in behind a bench by a keg or a stool laid after it) is not laid:
  // else whoever chose it would walk at it through the furniture, or press against it.
  const walked = { ...plan, fixtures: [...kept, ...blocksOf()] }, door: [number, number] = [0, S.b0 + 0.4];
  const shut = things.find({ area: room }).filter((t) => t.on === undefined && things.is(t, 'seat') && (things.kindOf(t).offers ?? []).some((o) =>
    offerSpots(things.kindOf(t), o).some((_, i) => { const sp = spotPose(t, things.kindOf(t), o, i); return !roomPath(walked, door, toLocalOf(b, sp.x, sp.z)); })));
  for (const t of shut) things.remove(t.id);
  return { building: b, plan: { ...plan, fixtures: [...kept, ...(shut.length ? blocksOf() : walked.fixtures.slice(kept.length))] }, drawn: { ...plan, fixtures: kept }, room, yard, household };
}
