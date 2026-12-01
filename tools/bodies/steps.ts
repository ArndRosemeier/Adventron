/**
 * The steps check (`npm run check:steps`, a slow check: needs `npm run packs`): the plain game's people as main.ts runs
 * them, the town's day (Residents.update at the sky's own rate, an hour a day) with frames of 16 to 28 ms, each handed to
 * a real body walking on the town's floors and steps (Town.stand, else the ground). Three watches of it:
 * - from the street before the smithy, from the smith's morning at his yard anvil through the noon meal and the
 *   afternoon (the daughter's garden and chores) to his evening at the yard anvil;
 * - from nine, meeting the daughter as she comes to the end of a walk (greeted there: her walk in from the garden cut
 *   short, the day has her at its end or back at its start);
 * - beside the smith at the hours a day's review looks in on (the game loaded at each, the game's own weather): his
 *   sleep, meals, the forge and both anvils, the walk to the harbour inn and home at night.
 * In each it measures how fast each body itself rises or falls: over each metre of height (a door's flight, foot to
 * floor) and over 0.6 m (aim: a stair's pace, about half a metre a second, also for a body left behind that walks after
 * where the day has it); how fast a foot down goes along the floor (walking, and going into and out of an activity: at
 * most 0.3 m/s, standing as a watcher sees it); that no body comes into a house through its wall, only through its door;
 * and that no body stays stuck short of where the day has it standing.
 * Exits 1 when a body climbs a metre faster than 0.6 m/s, or 0.6 m faster than 0.8 m/s, a foot down slides, a body
 * goes through a wall or is stuck.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng, deriveSeed, parseSeed } from '@futuremagic/core';
import { boneIndex, cpuSearch, forward } from '@futuremagic/motion';
import { type BodyState, type FittedLike, PersonBody, bodyRig, peopleMotion } from '../../src/people/body';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { Residents, type ResidentBody } from '../../src/app/residents';
import { toLocalOf } from '../../src/world/furnish';
import { Weather } from '../../src/world/weather';
import { nearestAlong, wayLength } from '../../src/world/townWays';

const PACK = join(process.cwd(), 'public/packs/human');
/** Game minutes a real second (main.ts: 24 / the day's real minutes, 60). */
const RATE = 24 / 60;
/** A body comes into a house only through its door: within this of the doorway's middle (m, along the wall). */
const DOORWAY = 0.7;
/** Rises measured, and the fastest each may be climbed (m, m/s). */
const RISES = [{ m: 1, most: 0.6 }, { m: 0.6, most: 0.8 }];
/**
 * A foot down: the motion has it so (or the body is going into or out of an activity) and it is within this of the
 * floor (m); and the fastest it may go along the floor (m/s): what a watcher sees as standing, not a step lifting off.
 */
const ON_FLOOR = 0.01, FOOT_SLIDE = 0.3;
/** Stuck: further than this from where the day has the body standing (m), not moving off half a metre, for longer than this (real s). */
const STUCK_OFF = 1.5, STUCK_FOR = 15;
/** Each of the review's moments is watched this long (real s). */
const MOMENT = 20;

/** A watch of the day: the game minutes watched (or the moments the clock is put on to), whom the hero stands by, and the weather. */
interface Watch {
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly moments?: readonly number[];
  readonly beside?: string;
  /** Only as the one watched comes to the last this many metres of a walk (m): greeted there, the walk cut short. */
  readonly ending?: number;
  readonly weather?: boolean;
}

const WATCHES: readonly Watch[] = [
  { name: 'from the street before the smithy', from: Number(process.env.FROM ?? 510), to: Number(process.env.TO ?? 1090) },
  { name: 'meeting the daughter from nine on her way in', from: 530, to: 600, beside: 'wenna', ending: 12 },
  { name: 'beside the smith at the review\'s hours', from: 0, to: 0, moments: [4.5, 5.6, 6.2, 7.2, 9, 12, 13.2, 15, 17.8, 18.6, 20, 21.4, 22.4].map((h) => h * 60), beside: 'brannoc', weather: true },
];

async function main(): Promise<void> {
  const t0 = performance.now();
  const seed = parseSeed('adventron');
  const { terrain } = openLand(seed, classic);
  const town = terrain.town('town:start')!;
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  // The floor under a body, and what it may not walk into, as main.ts gives them; the sky's weather as main.ts has it.
  const ground = (x: number, z: number) => town.stand(x, z) ?? terrain.height(x, z);
  const scaled = (k: number): FittedLike => ({ ...built.fitted, localPositions: built.fitted.localPositions.map((p) => Array.from(p, (v) => v * k)) });
  const weather = new Weather(seed, classic.world.weather, (x, z) => terrain.skeleton.sample(x, z));
  // Which house a point is in (its walls' footprint).
  const houseAt = (x: number, z: number): number => {
    for (const b of town.plan.buildings) {
      if (Math.abs(x - b.cx) > b.hu + b.hv || Math.abs(z - b.cz) > b.hu + b.hv) continue;
      const [u, v] = toLocalOf(b, x, z);
      if (Math.abs(u) < b.hu && Math.abs(v) < b.hv) return b.id;
    }
    return -1;
  };
  const smithy = town.plan.buildings.find((b) => b.kind === 'smithy')!, hv = Math.hypot(smithy.vx, smithy.vz) || 1;
  // (Each body on its own skeleton; the ankle's height standing is the bind pose's.)
  const sk0 = built.rig.skeleton, feet = [boneIndex(sk0, 'foot_l'), boneIndex(sk0, 'foot_r')], wr = new Float64Array(sk0.names.length * 4), wp = new Float64Array(sk0.names.length * 3);
  const clock = (t: number) => `${Math.floor((t / 60) % 24)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  let ok = true, frames = 0, real = 0;

  for (const watch of WATCHES) {
    const bodies = new Map<string, PersonBody>(), told = new Map<string, ResidentBody>();
    const sink = {
      add: (id: string) => { bodies.set(id, new PersonBody(shared, bodyRig(scaled(id === 'brannoc' ? 1.04 : 0.95)), { seed: deriveSeed(seed, 'person', id), ground, blocked: (x, z, r) => town.solid(x, z, r) })); },
      remove: (id: string) => { bodies.delete(id); },
      where: (id: string) => { const b = bodies.get(id); return b ? { x: b.place.x, z: b.place.z } : null; },
      frame: (dt: number, id: string, st: ResidentBody) => { told.set(id, st); bodies.get(id)?.update(dt, st as unknown as BodyState); },
    };
    const world = {
      rain: watch.weather ? (x: number, z: number, t: number) => weather.state(x, z, t / 60).rain : () => 0,
      light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z),
    };
    let residents = new Residents(seed, town, classic.inhabitants!, world, sink);
    const rng = new Rng(5), hist = new Map<string, { real: number; y: number }[]>();
    const fastest = RISES.map(() => ({ v: 0, what: '' }));
    const inHouse = new Map<string, number>(), walls: string[] = [];
    const footWas = new Map<string, (number[] | null)[]>(), placeWas = new Map<string, number[]>();
    let slid = { v: 0, what: '' }, stuck = { s: 0, what: '' };
    const off = new Map<string, number>(), stay = new Map<string, number[]>();
    // The hero: on the street ten metres before the smithy's door, or a few steps from the one watched.
    const hero = { x: smithy.door[0] - (smithy.vx / hv) * 10, y: 0, z: smithy.door[1] - (smithy.vz / hv) * 10 };
    hero.y = ground(hero.x, hero.z);
    const moments = watch.moments ?? [watch.from];
    for (const start of moments) {
      let t = start, watched = 0;
      const end = watch.moments ? start + MOMENT * RATE : watch.to;
      footWas.clear(); placeWas.clear(); off.clear(); stay.clear();
      // (Each of the review's moments as the game loaded at that hour: the day laid out afresh, the bodies new.)
      if (watch.moments) { bodies.clear(); told.clear(); hist.clear(); residents = new Residents(seed, town, classic.inhabitants!, world, sink); }
      while (t < end) {
        const dt = rng.range(0.016, 0.028);
        real += dt; watched += dt; t += dt * RATE; frames++;
        const by = watch.beside ? bodies.get(watch.beside) : undefined, way = watch.beside ? told.get(watch.beside)?.way : null;
        const left = way && by ? wayLength(way) - nearestAlong(way, by.place.x, by.place.z) : Infinity;
        if (by && (watch.ending === undefined || left < watch.ending)) { hero.x = by.place.x + 2.5; hero.z = by.place.z + 1.5; hero.y = ground(hero.x, hero.z); }
        residents.update(dt, t, RATE, hero);
        for (const [id, b] of bodies) {
          const h = hist.get(id) ?? [];
          hist.set(id, h);
          const y = b.place.y;
          // (A body put where the day has it at once, the clock put on: no step of it measured.)
          const pw = placeWas.get(id), jumped = !pw || Math.hypot(b.place.x - pw[0], b.place.z - pw[1]) > 0.5;
          placeWas.set(id, [b.place.x, b.place.z]);
          if (jumped) { h.length = 0; footWas.delete(id); inHouse.delete(id); }
          h.push({ real, y });
          const now = houseAt(b.place.x, b.place.z), was = inHouse.get(id) ?? now;
          if (now >= 0 && now !== was) {
            const hb = town.plan.buildings[now], [u, v] = toLocalOf(hb, b.place.x, b.place.z);
            if (Math.abs(u) > DOORWAY || v > -hb.hv + 0.5) walls.push(`${id} at ${clock(t)} into ${hb.kind} ${hb.id} through its wall (${u.toFixed(2)}, ${v.toFixed(2)} from its middle; the door at 0, ${(-hb.hv).toFixed(2)})`);
          }
          inHouse.set(id, now);
          // Stuck: the day has it standing somewhere (not walking) and the body stays well short of it.
          const st = told.get(id);
          const short = st && !st.want ? Math.hypot(st.x - b.place.x, st.z - b.place.z) : 0;
          // (Stuck, not on its way: it stays within half a metre of where it was.)
          const ref = stay.get(id), moved = !ref || Math.hypot(b.place.x - ref[0], b.place.z - ref[1]) > 0.5;
          if (moved) stay.set(id, [b.place.x, b.place.z]);
          const long = short > STUCK_OFF && !moved ? (off.get(id) ?? 0) + dt : 0;
          off.set(id, long);
          if (long > stuck.s) stuck = { s: long, what: `${id} at ${clock(t)}, ${short.toFixed(1)} m short (${b.mode}: ${b.playing})` };
          const sk = b.rig.skeleton;
          forward(sk, sk.rotations, 0, sk.offsets.subarray(sk.root * 3, sk.root * 3 + 3), 0, wr, wp);
          const ankle = wp[feet[0] * 3 + 1];
          forward(sk, b.pose.rotations, 0, b.pose.root, 0, wr, wp);
          const c = Math.cos(b.place.yaw), sn = Math.sin(b.place.yaw), fw = footWas.get(id) ?? [null, null];
          footWas.set(id, fw);
          feet.forEach((f, k) => {
            const x = b.place.x + c * wp[f * 3] + sn * wp[f * 3 + 2], z = b.place.z - sn * wp[f * 3] + c * wp[f * 3 + 2], fy = b.place.y + wp[f * 3 + 1];
            const down = (b.footPlanted(k) || (b.mode === 'act' && !b.player.loopsNow)) && fy - ground(x, z) < ankle + ON_FLOOR, p = fw[k];
            if (down && p && watched > 1) {
              const v = Math.hypot(x - p[0], z - p[1]) / dt;
              if (v > slid.v) slid = { v, what: `${id} at ${clock(t)} (${b.mode}: ${b.playing})` };
            }
            fw[k] = down ? [x, z] : null;
          });
          RISES.forEach((r, i) => {
            // The latest frame this much higher or lower within the last few seconds: the rise's time.
            for (let j = h.length - 1; j >= 0 && real - h[j].real < 5; j--) {
              const d = Math.abs(y - h[j].y);
              if (d < r.m) continue;
              const v = d / (real - h[j].real);
              if (v > fastest[i].v) fastest[i] = { v, what: `${id} at ${clock(t)}: ${d.toFixed(2)} m in ${(real - h[j].real).toFixed(2)} s` };
              break;
            }
          });
          if (h.length > 600) h.splice(0, 300);
        }
      }
    }
    console.log(`${watch.name}:`);
    RISES.forEach((r, i) => {
      const f = fastest[i], good = f.v <= r.most;
      ok &&= good;
      console.log(`  ${r.m} m up or down at most ${f.v.toFixed(2)} m/s (${f.what || 'none'}; aim ${r.most} at most)${good ? '' : ' -- too fast'}`);
    });
    console.log(`  a foot down slid along the floor at most ${slid.v.toFixed(2)} m/s (${slid.what || 'none'}; aim ${FOOT_SLIDE} at most)`);
    ok &&= slid.v <= FOOT_SLIDE;
    console.log(`  into a house other than through its door: ${walls.length ? walls.join('; ') : 'never'}`);
    ok &&= walls.length === 0;
    console.log(`  short of where the day has them standing at most ${stuck.s.toFixed(0)} s (${stuck.what || 'never'}; aim under ${STUCK_FOR})`);
    ok &&= stuck.s < STUCK_FOR;
  }
  console.log(`${frames} frames, ${real.toFixed(0)} s of the game, in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  console.log(ok ? 'ok' : 'FAILED');
  if (!ok) process.exitCode = 1;
}
void main();
