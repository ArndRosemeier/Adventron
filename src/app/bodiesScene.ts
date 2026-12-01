/**
 * The `?bodies` look at a person's body (plan step 2f): the smith walked round his smithy by a fixed round, from the
 * anvil before the door to the forge, the table and his bed and back, a while at each, with the hero standing in
 * the street before the door looking in. Spots are the smithy's own (its things' offers, as the town's people use
 * them), and so are the ways between them (round the furniture, as the day walks them): the body is given the way
 * and steps onto a spot itself only for its last ~0.8 m. For screenshots and for watching feet and turns.
 */
import type { Town } from '../world/town';
import type { PeopleBodies, PeopleState } from '../render/people/PeopleBodies';
import { offerSpots } from '@futuremagic/things';
import { Society } from '../people/society';
import { alongWay, walkOn, wayLength } from '../world/townWays';

/** A walk's pace (m/s), and how near the spot the body is left to step onto it on its own (m). */
const PACE = 1.3, ONTO = 0.8;
import { inhabitants } from '../setting/classic/inhabitants';
import { lookOf } from '../setting/classic/looks';
import { deriveSeed } from '@futuremagic/core';

/** The round: the kind of thing, what is done there, for how long (s). */
const ROUND = [
  { kind: 'anvil', act: 'hammer', secs: 14 },
  { kind: 'forge', act: 'stoke', secs: 10 },
  { kind: 'table', act: 'eat', secs: 10 },
  { kind: 'bed', act: 'sleep', secs: 12 },
] as const;

/** Starts the round in `town`'s smithy on `people` for someone in `look` (its own rAF clock); `teleport` puts the hero (or the free camera) before the door. */
export function bodiesScene(town: Town, people: PeopleBodies, look: string, seed: number, height: (x: number, z: number) => number, teleport: (x: number, z: number, yaw: number) => void, round?: string | null): void {
  const society = new Society(seed, town, inhabitants, { rain: () => 0, light: () => 1, height }, 600);
  const house = [...town.furnished().open.values()].find((h) => h.building.kind === 'smithy');
  if (!house) { console.warn('bodies: no smithy in this town'); return; }
  const things = society.things, inside = things.find({ area: house.room }).concat(things.find({ area: house.yard }));
  // (A round given as `kind:act,...`, 12 s at each.)
  const rounds = round ? round.split(',').map((r) => { const [kind, act] = r.split(':'); return { kind, act, secs: 12 }; }) : ROUND;
  const stops = rounds.flatMap((r) => {
    const t = inside.find((x) => things.kindOf(x).id === r.kind || things.is(x, r.kind));
    if (!t) return [];
    const k = things.kindOf(t), offer = k.offers.findIndex((o) => offerSpots(k, o).length > 0);
    const place = `spot:${t.id}|${Math.max(0, offer)}|0`;
    return [{ ...r, place, at: society.placeOf(place) }];
  });
  if (!stops.length) { console.warn('bodies: no spots in the smithy'); return; }
  // The hero in the street, seven metres out from the anvil (the first stop, before the door), facing in (a house's
  // (vx, vz) points in from its door: one looking out from it faces the walker's yaw atan2(vx, vz)).
  const a = stops[0].at, b = house.building, v = Math.hypot(b.vx, b.vz) || 1;
  const hx = a.x - (b.vx / v) * 7, hz = a.z - (b.vz / v) * 7;
  teleport(hx, hz, Math.atan2(-b.vx, -b.vz));
  const id = 'bodies:smith';
  // (Someone without a look of their own gets one drawn from their tags, as in the game.)
  people.add(id, lookOf({ id: look, tags: inhabitants.find((i) => i.id === look)?.tags ?? [] }, deriveSeed(seed, 'person', look)));
  // Walking in from the street to the first stop, then from stop to stop along the day's ways.
  const street = [a.x + (hx - a.x) * 0.6, a.z + (hz - a.z) * 0.6];
  let stop = 0, left = stops[0].secs, last = performance.now();
  let way: number[] = [street[0], street[1], a.x, a.z], along = 0;
  console.info(`bodies: stops ${stops.map((x) => `${x.kind} ${x.at.x.toFixed(1)},${x.at.y.toFixed(1)},${x.at.z.toFixed(1)} ${x.at.posture}`).join(' | ')}; eye ${hx.toFixed(1)},${hz.toFixed(1)}`);
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const body = people.bodyOf(id);
    const s = stops[stop], L = wayLength(way);
    if (body && along >= L && body.mode === 'act' && (left -= dt) <= 0) {
      const next = (stop + 1) % stops.length;
      // (Two acts at one place in a row: no walk between them.)
      way = s.place === stops[next].place ? [s.at.x, s.at.z] : society.wayBetween(s.place, stops[next].place);
      along = 0;
      stop = next;
      left = stops[next].secs;
    }
    const t = stops[stop];
    const walking = along < wayLength(way);
    // The walk starts once the body has finished getting up or putting its tools down.
    if (body && walking && body.mode === 'walk') along = Math.min(wayLength(way), along + PACE * dt);
    const p = alongWay(way, along), rest = wayLength(way) - along;
    const state: PeopleState = {
      seen: true,
      x: walking ? p.x : t.at.x, y: t.at.y, z: walking ? p.z : t.at.z, yaw: walking ? Math.atan2(-p.dx, -p.dz) : t.at.yaw,
      want: walking && rest > 0.05 ? walkOn(p, PACE) : null,
      act: !walking || rest < ONTO ? { id: t.act, posture: t.at.posture, x: t.at.x, y: t.at.y, z: t.at.z, yaw: t.at.yaw, ...(t.at.surface !== undefined ? { surface: t.at.surface } : {}), ...(t.at.work ? { work: t.at.work } : {}) } : null,
      hold: t.act === 'hammer' && !walking ? 'hammer' : null,
      look: { x: hx, y: height(hx, hz) + 1.6, z: hz },
    };
    people.frame(dt, id, state);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
