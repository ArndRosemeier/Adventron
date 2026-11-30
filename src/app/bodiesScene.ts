/**
 * The `?bodies` look at a person's body (plan step 2f): the smith walked round his smithy by a fixed round, from the
 * anvil before the door to the forge, the table and his bed and back, a while at each, with the hero standing in
 * the street before the door looking in. Spots are the smithy's own (its things' offers, as the town's people use
 * them); the walking between and onto them is the body's. For screenshots and for watching feet and turns.
 */
import type { Town } from '../world/town';
import type { PeopleBodies, PeopleState } from '../render/people/PeopleBodies';
import { offerSpots } from '@futuremagic/things';
import { Society } from '../people/society';
import { inhabitants } from '../setting/classic/inhabitants';

/** The round: the kind of thing, what is done there, for how long (s). */
const ROUND = [
  { kind: 'anvil', act: 'hammer', secs: 14 },
  { kind: 'forge', act: 'stoke', secs: 10 },
  { kind: 'table', act: 'eat', secs: 10 },
  { kind: 'bed', act: 'sleep', secs: 12 },
] as const;

/** Starts the round in `town`'s smithy on `people` for someone in `look` (its own rAF clock); `teleport` puts the hero (or the free camera) before the door. */
export function bodiesScene(town: Town, people: PeopleBodies, look: string, seed: number, height: (x: number, z: number) => number, teleport: (x: number, z: number, yaw: number) => void): void {
  const society = new Society(seed, town, inhabitants, { rain: () => 0, light: () => 1, height }, 600);
  const house = [...town.furnished().open.values()].find((h) => h.building.kind === 'smithy');
  if (!house) { console.warn('bodies: no smithy in this town'); return; }
  const things = society.things, inside = things.find({ area: house.room }).concat(things.find({ area: house.yard }));
  const stops = ROUND.flatMap((r) => {
    const t = inside.find((x) => things.kindOf(x).id === r.kind || things.is(x, r.kind));
    if (!t) return [];
    const k = things.kindOf(t), offer = k.offers.findIndex((o) => offerSpots(k, o).length > 0);
    const at = society.placeOf(`spot:${t.id}|${Math.max(0, offer)}|0`);
    return [{ ...r, at }];
  });
  if (!stops.length) { console.warn('bodies: no spots in the smithy'); return; }
  // The hero in the street, seven metres out from the anvil (the first stop, before the door), facing in (a house's
  // (vx, vz) points in from its door: one looking out from it faces the walker's yaw atan2(vx, vz)).
  const a = stops[0].at, b = house.building, v = Math.hypot(b.vx, b.vz) || 1;
  const hx = a.x - (b.vx / v) * 7, hz = a.z - (b.vz / v) * 7;
  teleport(hx, hz, Math.atan2(-b.vx, -b.vz));
  const id = 'bodies:smith';
  people.add(id, look);
  let stop = 0, left = stops[0].secs, last = performance.now(), started = false;
  console.info(`bodies: stops ${stops.map((x) => `${x.kind} ${x.at.x.toFixed(1)},${x.at.y.toFixed(1)},${x.at.z.toFixed(1)} ${x.at.posture}`).join(' | ')}; eye ${hx.toFixed(1)},${hz.toFixed(1)}`);
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const body = people.bodyOf(id);
    if (body) {
      if (body.mode === 'act' && (left -= dt) <= 0) { stop = (stop + 1) % stops.length; left = stops[stop].secs; }
      const s = stops[stop], p = body.place;
      // Coming in from the street to begin with.
      const [x, z] = started ? [p.x, p.z] : [a.x + (hx - a.x) * 0.6, a.z + (hz - a.z) * 0.6];
      started = true;
      const state: PeopleState = {
        x, y: s.at.y, z, yaw: s.at.yaw,
        act: { id: s.act, posture: s.at.posture, x: s.at.x, y: s.at.y, z: s.at.z, yaw: s.at.yaw, ...(s.at.surface !== undefined ? { surface: s.at.surface } : {}) },
        hold: s.act === 'hammer' ? 'hammer' : null,
        look: { x: hx, y: height(hx, hz) + 1.6, z: hz },
      };
      people.frame(dt, id, state);
    } else {
      people.frame(dt, id, { x: a.x, y: a.y, z: a.z, yaw: a.yaw });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
