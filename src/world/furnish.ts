/**
 * Homes and workshops as tagged things (plan step 2b): a building's rooms and yard become areas of a
 * @futuremagic/things store, its plan's own fittings (the forge, the anvil, the beds; the anvil before the door, the
 * woodpile behind) are laid as things where the plan put them, and the rest of what the setting furnishes it with
 * (a daughter's bed, a table and its stools, shelves) is placed by the kinds' own rules. Every one is a thing in the
 * ground truth with an owner, a state and offers, so a person learns what it is for from its tags alone.
 *
 * What is drawn of them is drawn from the same place: the added furniture goes into the building's interior plan as
 * its fittings, so the mesh, the walls a body walks round and the things are one and the same. Pure; the same in
 * every worker, since it is laid out from the seed.
 *
 * Frames: the building's own (a across the front, b from the front to the back; `Town.local`), the world's (x, z),
 * and a thing's yaw as @futuremagic/things has it (yaw 0 faces +z).
 */
import { Catalogue, dress, offerSpots, spotPose, type KindSpec, type Thing, type Things } from '@futuremagic/things';
import { storeyAt, type Fixture, type InteriorFixture, type InteriorFixtureKind, type InteriorPlan, type TownBuilding } from '@futuremagic/settlement';
import { deriveSeed, hashToFloat } from '@futuremagic/core';
import type { HomesDef } from '../setting/contract';

/** A building furnished: its plan with the furniture added, its areas in the store. */
export interface Furnished {
  readonly building: TownBuilding;
  /** The interior plan, the setting's furniture added as fittings (drawn and walked round like the plan's own). */
  readonly plan: InteriorPlan;
  /** Its ground-floor room and the yard before its door (area ids in the store). */
  readonly room: string;
  readonly yard: string;
  /** The household its things belong to (a group people are in). */
  readonly household: string;
  /** What is drawn of the plan, where things drawn by their own models stand in it as blocks only (the inn); else `plan`. */
  readonly drawn?: InteriorPlan;
}

/** The household of building `b` of town `town` (a group: who lives there owns its things). */
export const householdOf = (town: string, b: TownBuilding): string => `household:${town}#${b.id}`;

/** A catalogue of the setting's home kinds (and `more` extending them: the inn's). */
export function homeCatalogue(homes: HomesDef, more: readonly KindSpec[] = []): Catalogue {
  return new Catalogue([...homes.kinds.map((k) => k.kind), ...more]);
}

/** Building-local (a, b) to world (x, z). */
export function toWorldOf(b: TownBuilding, a: number, bb: number): [number, number] {
  return [b.cx + a * Math.cos(b.angle) + bb * b.vx, b.cz + a * Math.sin(b.angle) + bb * b.vz];
}

/** World (x, z) to building-local (a, b). */
export function toLocalOf(b: TownBuilding, x: number, z: number): [number, number] {
  const dx = x - b.cx, dz = z - b.cz;
  return [dx * Math.cos(b.angle) + dz * Math.sin(b.angle), dx * b.vx + dz * b.vz];
}

/** The things' yaw of a building-local direction (da, db). */
export function yawOfLocal(b: TownBuilding, da: number, db: number): number {
  const dx = da * Math.cos(b.angle) + db * b.vx, dz = da * Math.sin(b.angle) + db * b.vz;
  return Math.atan2(dx, dz);
}

/** The building-local direction a thing's front faces. */
function localFront(b: TownBuilding, yaw: number): [number, number] {
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  return [dx * Math.cos(b.angle) + dz * Math.sin(b.angle), dx * b.vx + dz * b.vz];
}

/**
 * The way one of the plan's fittings faces, square to the walls: turned so its kind's box (width across its front)
 * lies as the plan's does, towards where its user stands (`toward`), else away from the wall it is nearest.
 */
function facing(f: InteriorFixture, size: { w: number; d: number }, S: InteriorPlan['storeys'][number], toward: [number, number] | null): [number, number] {
  let best: [number, number] = [0, 1], score = Infinity;
  for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    // Facing along a, its width lies along b.
    const [across, deep] = da !== 0 ? [f.d, f.w] : [f.w, f.d];
    const fit = Math.abs(size.w - across) + Math.abs(size.d - deep);
    const room = da > 0 ? S.a1 - f.a : da < 0 ? f.a - S.a0 : db > 0 ? S.b1 - f.b : f.b - S.b0;
    const want = toward ? -(da * toward[0] + db * toward[1]) / Math.hypot(toward[0], toward[1]) : -room / 100;
    const sc = fit * 10 + want;
    if (sc < score - 1e-9) [best, score] = [[da, db], sc];
  }
  return best;
}

/** Where a user of each of the plan's fittings stands (the plan's spot kind): the fitting faces it. */
const SPOT_OF: Readonly<Record<string, string>> = { forge: 'stoke', anvil: 'smith', tub: 'quench', bed: 'sleep' };

/**
 * Furnish building `b` (its interior `plan`; `outside`: the plan's fixtures out of doors that are its own) into
 * `things`: its room and yard as areas, its fittings laid by hand, the setting's furniture by the rules.
 * `height`: the ground out of doors. The returned plan is a copy with the furniture as fittings.
 */
export function furnish(
  things: Things, town: string, b: TownBuilding, plan: InteriorPlan, outside: readonly Fixture[], homes: HomesDef,
  height: (x: number, z: number) => number, seed: number,
): Furnished {
  const { household, room, yard, floor } = houseAreas(things, town, b, plan, height, [b.kind, 'indoors', 'home']);
  const S = plan.storeys[0];

  // The plan's fittings, where it put them, each facing where its user stands.
  const layFitting = (kind: string, x: number, y: number, z: number, yaw: number, area: string) =>
    things.create(kind, { id: `${kind}:${town}#${b.id}:${Math.round(x * 10)},${Math.round(z * 10)}`, x, y, z, yaw, area, owner: household });
  for (const f of plan.fixtures) {
    const kind = homes.fittings.inside[f.kind];
    if (!kind || f.storey !== 0) continue;
    const size = things.catalogue.kind(kind).size;
    if (!size) continue;
    const spot = plan.spots.find((s) => s.kind === SPOT_OF[f.kind] && s.storey === 0 && Math.hypot(s.a - f.a, s.b - f.b) < 2.5);
    const [x, z] = toWorldOf(b, f.a, f.b);
    const [fa, fb] = facing(f, size, S, spot && Math.hypot(spot.a - f.a, spot.b - f.b) > 0.2 ? [spot.a - f.a, spot.b - f.b] : null);
    layFitting(kind, x, floor, z, yawOfLocal(b, fa, fb), room);
  }
  for (const f of outside) {
    const kind = homes.fittings.outside[f.kind];
    if (!kind) continue;
    // A fixture's yaw is where its user looks (cos, sin); the thing's front faces the user.
    layFitting(kind, f.x, height(f.x, f.z), f.z, Math.atan2(-Math.cos(f.yaw), -Math.sin(f.yaw)), yard);
  }

  // The setting's furniture by the kinds' rules, then drawn as the plan's fittings.
  const items = homes.furnish[b.kind] ?? [];
  const placed = items.length ? dress(things, room, items, { seed: deriveSeed(seed, 'furnish', town, b.id) }).placed : [];
  const added: InteriorFixture[] = [];
  for (const id of placed) {
    const t = things.get(id), k = things.kindOf(t);
    const drawn = drawnInside(homes, [k.id, ...k.lineage]);
    if (!drawn || !k.size || t.on !== undefined) continue;
    added.push(asFitting(b, t, drawn, k.size));
  }
  return { building: b, plan: { ...plan, fixtures: [...plan.fixtures, ...added] }, room, yard, household };
}

/**
 * Building `b`'s ground-floor room and the yard before its door, as areas of `things` (`tags`: the room's). The room's
 * doorway is the middle of its front wall, `doorW` either side (a workshop's wide enough for a double door).
 */
export function houseAreas(
  things: Things, town: string, b: TownBuilding, plan: InteriorPlan, height: (x: number, z: number) => number, tags: readonly string[],
): { household: string; room: string; yard: string; floor: number } {
  const household = householdOf(town, b);
  const S = plan.storeys[0], floor = b.floorY + S.y;
  const room = `${b.kind}:${town}#${b.id}`, yard = `${room}:yard`;
  // The doorway: the middle of the front wall, `doorW` either side (not where a leaf stands open against a jamb).
  const width = 2 * plan.doorW;
  const [dx, dz] = toWorldOf(b, 0, S.b0), inward = yawOfLocal(b, 0, 1);
  things.addArea({
    id: room, outline: boxOf(b, S.a0, S.a1, S.b0, S.b1), floor, height: S.height, owner: household, noun: b.kind,
    tags: [...tags], doors: [{ id: `${room}:door`, x: dx, z: dz, width, yaw: inward, to: yard }],
  });
  // The yard: the plot round the house, a few steps before its front and its garden behind.
  things.addArea({
    id: yard, outline: yardOutline(b), floor: height(dx, dz), height: Infinity, owner: household,
    noun: 'yard', tags: [b.kind, 'outdoors', 'yard'], doors: [{ id: `${yard}:door`, x: dx, z: dz, width, yaw: inward + Math.PI, to: room }],
  });
  return { household, room, yard, floor };
}

/** A box of building `b`'s frame (a0..a1 across, b0..b1 front to back) as a world outline. */
const boxOf = (b: TownBuilding, a0: number, a1: number, b0: number, b1: number) => [toWorldOf(b, a0, b0), toWorldOf(b, a1, b0), toWorldOf(b, a1, b1), toWorldOf(b, a0, b1)];
/** The plot round building `b`: a few steps before its front and its garden behind. */
const yardOutline = (b: TownBuilding) => boxOf(b, -b.hu - 2, b.hu + 2, -b.hv - 4, b.hv + 7);

/**
 * A shut house's yard (P5): the plot round building `b` as an area of `things` (the open house's yard, `houseAreas`),
 * and its fixtures out of doors (`outside`: the weaver's bench before the door, the hens behind it, the nets on the
 * quay, a farm's strips in the fields) as things of its household where the plan put them, each the kind the setting's
 * `fittings.yard` makes it. Nothing is laid where the setting names none of them. The yard's id, or null.
 */
export function layYard(
  things: Things, town: string, b: TownBuilding, outside: readonly Fixture[], homes: HomesDef, height: (x: number, z: number) => number,
  clear: (x: number, z: number) => boolean = () => true,
): string | null {
  const kinds = homes.fittings.yard ?? {}, fixtures = outside.filter((f) => kinds[f.kind] && things.catalogue.has(kinds[f.kind]));
  if (!fixtures.length) return null;
  const household = householdOf(town, b), yard = `${b.kind}:${town}#${b.id}:yard`;
  things.addArea({
    id: yard, outline: yardOutline(b), floor: height(b.door[0], b.door[1]), height: Infinity, owner: household,
    noun: 'yard', tags: [b.kind, 'outdoors', 'yard'], doors: [],
  });
  for (const f of fixtures) {
    const kind = kinds[f.kind];
    // A fixture's yaw is where its user looks (cos, sin); the thing's front faces the user.
    const t = things.create(kind, {
      id: `${kind}:${town}#${b.id}:${Math.round(f.x * 10)},${Math.round(f.z * 10)}`, x: f.x, y: height(f.x, f.z), z: f.z,
      yaw: Math.atan2(-Math.cos(f.yaw), -Math.sin(f.yaw)), area: yard, owner: household,
    });
    // (One whose user would stand in a wall, as the plan squeezed it in behind a house, is only drawn.)
    const k = things.kindOf(t);
    if (k.offers.some((o, i) => offerSpots(k, o).some((_, j) => { const p = spotPose(t, k, k.offers[i], j); return !clear(p.x, p.z); }))) things.remove(t.id);
  }
  return yard;
}

/** The interior fitting a kind (or the nearest kind it extends) is drawn as. */
function drawnInside(homes: HomesDef, lineage: readonly string[]): InteriorFixtureKind | null {
  for (const id of lineage) {
    const d = homes.kinds.find((k) => k.kind.id === id)?.drawn;
    if (d && 'inside' in d) return d.inside as InteriorFixtureKind;
  }
  return null;
}

/** A placed thing as an interior fitting: its box in the building's frame (a thing turned square to the walls). */
export function asFitting(b: TownBuilding, t: Thing, kind: InteriorFixtureKind, size: { w: number; d: number; h: number }): InteriorFixture {
  const [a, bb] = toLocalOf(b, t.x, t.z), [fa, fb] = localFront(b, t.yaw);
  const alongA = Math.abs(fa) > Math.abs(fb);
  return { kind, storey: 0, a, b: bb, w: alongA ? size.d : size.w, d: alongA ? size.w : size.d, h: size.h };
}

/** The town's square (the market about its middle and the well at it) as an area of the store (`square:<town>`). */
export const squareOf = (town: string): string => `square:${town}`;

/**
 * The town's own places as things (P4): the market's open ground about the town's middle and the well nearest it,
 * each a thing with the spots people stand at and so a room of its own: one to a spot, taken and given back like a
 * stool's (`begin`, `release`). Laid only when the setting has their kinds (`town-well`, `market-square`).
 * `height`: the land there (a spot's own floor is looked up where it is).
 */
export function laySquare(things: Things, town: string, centre: readonly [number, number], fixtures: readonly Fixture[], height: (x: number, z: number) => number, seed: number): void {
  const cat = things.catalogue;
  if (!cat.has('market-square') && !cat.has('town-well')) return;
  const [mx, mz] = centre, R = 16, area = squareOf(town);
  things.addArea({
    id: area, outline: [[mx - R, mz - R], [mx + R, mz - R], [mx + R, mz + R], [mx - R, mz + R]], floor: height(mx, mz), height: Infinity,
    noun: 'market', tags: ['square', 'market', 'outdoors'], doors: [],
  });
  if (cat.has('market-square')) {
    // (Turned by the town's seed, so that no two markets' circles lie alike.)
    const yaw = hashToFloat(deriveSeed(seed, 'market', town)) * Math.PI * 2;
    things.create('market-square', { id: `market:${town}`, x: mx, y: height(mx, mz), z: mz, yaw, area });
  }
  const well = fixtures.filter((f) => f.kind === 'well').sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz))[0];
  // A fixture's yaw is where its user looks (cos, sin); the well's front faces the first of them.
  if (well && cat.has('town-well')) things.create('town-well', { id: `well:${town}`, x: well.x, y: height(well.x, well.z), z: well.z, yaw: Math.atan2(-Math.cos(well.yaw), -Math.sin(well.yaw)), area });
}

/**
 * The doorway of open house `h` as a thing (P4), just inside its door, its front to the door: where its household
 * stands looking out when there is trouble in the street, one to a spot. Laid only when the setting has `doorway`.
 */
export function layDoorway(things: Things, h: Furnished): void {
  if (!things.catalogue.has('doorway')) return;
  const b = h.building, S = h.plan.storeys[0], [x, z] = toWorldOf(b, 0, S.b0 + 0.55);
  things.create('doorway', { id: `doorway:${h.room}`, x, y: b.floorY + S.y, z, yaw: yawOfLocal(b, 0, -1), area: h.room, owner: h.household });
}

/**
 * How far (m) the point (x, y, z) is from what closes in a camera standing in room `h` on the storey of feet at `feetY`:
 * its walls (the doorway shut), floor and ceiling, and the hearth with its chimney breast, a forge or an oven standing
 * in it (0: in or past them). The trailing camera keeps this far off them.
 */
export function roomClearance(h: Furnished, x: number, y: number, z: number, feetY: number): number {
  const b = h.building, P = h.plan, k = storeyAt(P, feetY - b.floorY), S = P.storeys[k];
  const [u, v] = toLocalOf(b, x, z), ly = y - b.floorY;
  let m = Math.min(u - S.a0, S.a1 - u, v - S.b0, S.b1 - v, ly - S.y, ceilingIn(P, k, u, v) - ly);
  if (m <= 0) return 0;
  for (const f of P.fixtures) {
    if (f.storey !== k || !(f.kind === 'hearth' || f.kind === 'flue' || f.kind === 'forge' || f.kind === 'oven')) continue;
    // (A breast goes up to the ceiling.)
    const top = f.kind === 'hearth' ? S.y + Math.min(f.h, S.height) : S.y + S.height;
    const da = Math.max(f.a - f.w / 2 - u, 0, u - f.a - f.w / 2), db = Math.max(f.b - f.d / 2 - v, 0, v - f.b - f.d / 2), dy = Math.max(S.y - ly, 0, ly - top);
    m = Math.min(m, Math.hypot(da, db, dy));
    if (m <= 0) return 0;
  }
  return m;
}

/**
 * The underside of the ceiling over the storey of feet at `feetY` in room `h` (world y); at (x, z) under the hole the
 * stairs go up through, the ceiling of the storey above.
 */
export function roomCeiling(h: Furnished, feetY: number, x?: number, z?: number): number {
  const b = h.building, P = h.plan, k = storeyAt(P, feetY - b.floorY);
  const [u, v] = x === undefined || z === undefined ? [NaN, NaN] : toLocalOf(b, x, z);
  return b.floorY + ceilingIn(P, k, u, v);
}

/** The floor of that storey (world y). */
export function roomFloor(h: Furnished, feetY: number): number {
  const b = h.building, P = h.plan;
  return b.floorY + P.storeys[storeyAt(P, feetY - b.floorY)].y;
}

/** Feet this far under a storey's floor or higher (m, over the building's floor) may stand on it: off the stairs' top step. */
const ON_STOREY = 1.2;

/** Is (a, b) over the hole in storey `k`'s floor that the stairs from below come up through? */
function overWell(P: InteriorPlan, k: number, a: number, b: number): boolean {
  for (const f of P.fixtures) if (f.storey === k && f.kind === 'well' && Math.abs(a - f.a) <= f.w / 2 && Math.abs(b - f.b) <= f.d / 2) return true;
  return false;
}

/** The ceiling over storey `k` at (a, b) (over the building's floor): the storey above's own over the stairs' hole. */
function ceilingIn(P: InteriorPlan, k: number, a: number, b: number): number {
  const S = P.storeys[k], up = P.storeys[k + 1];
  return up && overWell(P, k + 1, a, b) ? up.y + up.height : S.y + S.height;
}

/**
 * What one stands on at (a, b) inside (the building's frame; y over its floor): the ground floor; a flight's tread
 * (a flight is solid down to its floor, so on its footprint the tread is what is under the feet, and a high one is a
 * wall to walk round); with the feet at `ly`, an upper storey's boards once the feet come near them (off the stairs'
 * top step), not over the hole the stairs come up through. Without `ly`: the ground floor and its flight (people below).
 */
export function floorIn(P: InteriorPlan, a: number, b: number, ly?: number): number {
  let top = P.storeys[0].y;
  const on = (k: number) => (ly === undefined ? k === 0 : k === 0 || ly >= P.storeys[k].y - ON_STOREY);
  for (const s of P.stairs) {
    if (!on(s.storey)) continue;
    const t = (a - s.a) * s.da + (b - s.b) * s.db, c = (a - s.a) * s.db - (b - s.b) * s.da;
    if (t < 0 || Math.abs(c) > s.w / 2) continue;
    const i = Math.floor(t / s.tread);
    if (i < s.steps) top = Math.max(top, P.storeys[s.storey].y + (i + 1) * s.riser);
  }
  for (let k = 1; k < P.storeys.length; k++) if (ly !== undefined && on(k) && !overWell(P, k, a, b)) top = Math.max(top, P.storeys[k].y);
  return top;
}

/**
 * Does a body of radius `r` at (a, b), its feet at `ly` (over the building's floor), press into the side of a flight
 * of stairs: a tread within its reach higher than a step over its feet (it walks up the flight from its foot, or onto
 * its low end from the side, never into it under the high end)?
 */
export function stairBlocks(P: InteriorPlan, a: number, b: number, r: number, ly: number): boolean {
  for (const s of P.stairs) {
    const run = s.steps * s.tread;
    const t = (a - s.a) * s.da + (b - s.b) * s.db, c = (a - s.a) * s.db - (b - s.b) * s.da;
    if (t < -r || t > run + r || Math.abs(c) > s.w / 2 + r) continue;
    // (The highest tread the body's round reaches: the nearest point of the flight along it and as far up as it reaches.)
    const tc = Math.max(0, t), dc = Math.max(0, Math.abs(c) - s.w / 2);
    if (tc - t > r || dc > r) continue;
    const reach = Math.min(run - 1e-6, tc + Math.sqrt(Math.max(0, r * r - dc * dc - (tc - t) * (tc - t))));
    if (P.storeys[s.storey].y + (Math.floor(reach / s.tread) + 1) * s.riser > ly + STAIR_SIDE) return true;
  }
  return false;
}

/** A tread higher than this over the feet (m) is the flight's side, not a step onto it. */
const STAIR_SIDE = 0.45;

/** The storey a body with its feet at `ly` (over the building's floor) is walled in on; without `ly`, the ground floor. */
export const storeyOf = (P: InteriorPlan, ly?: number): number => (ly === undefined ? 0 : storeyAt(P, ly));

/** Is fixture `f` a stall (the market's or the quay's fish stall)? */
export const isStall = (f: { readonly kind: string }): boolean => f.kind === 'stall' || f.kind === 'fishstall';

/** The town's market stalls as an area of the store (`stalls:<town>`). */
export const stallsOf = (town: string): string => `stalls:${town}`;

/** The id of the thing that is the stall of the plan's fixture `fixture` (`market-stall`). */
export const stallId = (town: string, fixture: number): string => `stall:${town}#${fixture}`;

/**
 * The town's market stalls and the quay's fish stalls as things (`market-stall`, laid where the plan put each): what
 * their keepers and buyers do at them. The stall is the plan's fixture, drawn with the town; its thing stands at its
 * middle, its front to its buyers (+z), and knows which fixture it is (`state.fixture`) and what kind (`state.on`). Who
 * keeps it and what it sells are dealt out with the town's people (people/stalls.ts). A stall whose keeper or every
 * buyer would stand in a wall is only drawn. Laid only when the setting has `market-stall`.
 */
export function layStalls(things: Things, town: string, fixtures: readonly Fixture[], height: (x: number, z: number) => number, clear: (x: number, z: number) => boolean): void {
  if (!things.catalogue.has('market-stall')) return;
  const stalls = fixtures.filter(isStall);
  if (!stalls.length) return;
  const xs = stalls.map((f) => f.x), zs = stalls.map((f) => f.z), area = stallsOf(town);
  const [x0, x1, z0, z1] = [Math.min(...xs) - 4, Math.max(...xs) + 4, Math.min(...zs) - 4, Math.max(...zs) + 4];
  things.addArea({
    id: area, outline: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], floor: Math.min(...stalls.map((f) => height(f.x, f.z))), height: Infinity,
    noun: 'market', tags: ['stalls', 'market', 'outdoors'], doors: [],
  });
  for (const f of stalls) {
    // A fixture's yaw is where its keeper looks (cos, sin): to its buyers, the thing's front.
    const t = things.create('market-stall', {
      id: stallId(town, f.id), x: f.x, y: height(f.x, f.z), z: f.z, yaw: Math.atan2(Math.cos(f.yaw), Math.sin(f.yaw)), area, state: { fixture: f.id, on: f.kind },
    });
    const k = things.kindOf(t), spots = (i: number) => offerSpots(k, k.offers[i]).map((_, j) => spotPose(t, k, k.offers[i], j));
    if (!spots(0).every((p) => clear(p.x, p.z)) || !spots(1).some((p) => clear(p.x, p.z))) things.remove(t.id);
  }
}
