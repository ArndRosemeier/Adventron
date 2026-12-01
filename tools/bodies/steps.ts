/**
 * The steps check (`npm run check:steps`, a slow check: needs `npm run packs`): the plain game's people as main.ts runs
 * them, the town's day (Residents.update at the sky's own rate, an hour a day) with frames of 16 to 28 ms, each handed to
 * a real body walking on the town's floors and steps (Town.stand, else the ground). From the smith's morning at his
 * yard anvil through the noon meal and the afternoon (the daughter's garden and chores) to his evening at the yard anvil,
 * it measures how fast each body itself rises or falls: over each metre of height (a door's flight, foot to floor) and over 0.6 m. Aim: a stair's
 * pace, about half a metre a second, also for a body left behind that walks after where the day has it.
 * Also how fast a foot down goes along the floor (walking, and going into and out of an activity: at most 0.3 m/s, standing
 * as a watcher sees it), and that no body comes into a house through its wall, only through its door.
 * Exits 1 when a body climbs a metre faster than 0.6 m/s, or 0.6 m faster than 0.8 m/s, a foot down slides, or a body
 * goes through a wall.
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

const PACK = join(process.cwd(), 'public/packs/human');
/** Game minutes a real second (main.ts: 24 / the day's real minutes, 60). */
const RATE = 24 / 60;
/**
 * The game minutes watched: half past eight (the daughter in from the garden at nine) to ten past six (the smith at the
 * yard anvil by the door in the evening).
 */
const FROM = Number(process.env.FROM ?? 510), TO = Number(process.env.TO ?? 1090);
/** A body comes into a house only through its door: within this of the doorway's middle (m, along the wall). */
const DOORWAY = 0.7;
/** Rises measured, and the fastest each may be climbed (m, m/s). */
const RISES = [{ m: 1, most: 0.6 }, { m: 0.6, most: 0.8 }];
/**
 * A foot down: the motion has it so (or the body is going into or out of an activity) and it is within this of the
 * floor (m); and the fastest it may go along the floor (m/s): what a watcher sees as standing, not a step lifting off.
 */
const ON_FLOOR = 0.01, FOOT_SLIDE = 0.3;

async function main(): Promise<void> {
  const t0 = performance.now();
  const seed = parseSeed('adventron');
  const { terrain } = openLand(seed, classic);
  const town = terrain.town('town:start')!;
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  // The floor under a body, and what it may not walk into, as main.ts gives them.
  const ground = (x: number, z: number) => town.stand(x, z) ?? terrain.height(x, z);
  const bodies = new Map<string, PersonBody>();
  const scaled = (k: number): FittedLike => ({ ...built.fitted, localPositions: built.fitted.localPositions.map((p) => Array.from(p, (v) => v * k)) });
  const sink = {
    add: (id: string) => { bodies.set(id, new PersonBody(shared, bodyRig(scaled(id === 'brannoc' ? 1.04 : Number(process.env.WENNA ?? 0.95))), { seed: deriveSeed(seed, 'person', id), ground, blocked: (x, z, r) => town.solid(x, z, r) })); },
    remove: (id: string) => { bodies.delete(id); },
    frame: (dt: number, id: string, st: ResidentBody) => { bodies.get(id)?.update(dt, st as unknown as BodyState); },
  };
  const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };
  const residents = new Residents(seed, town, classic.inhabitants!, world, sink);
  const rng = new Rng(5), hist = new Map<string, { real: number; y: number }[]>();
  const fastest = RISES.map(() => ({ v: 0, what: '' }));
  // Which house each body is in (its walls' footprint), and every way in that was not through the door.
  const inHouse = new Map<string, number>(), walls: string[] = [];
  const houseAt = (x: number, z: number): number => {
    for (const b of town.plan.buildings) {
      if (Math.abs(x - b.cx) > b.hu + b.hv || Math.abs(z - b.cz) > b.hu + b.hv) continue;
      const [u, v] = toLocalOf(b, x, z);
      if (Math.abs(u) < b.hu && Math.abs(v) < b.hv) return b.id;
    }
    return -1;
  };
  // The hero watching from the street before the smithy: everyone in view, walking after where the day has them
  // (unseen, a body far behind is put there at once).
  const smithy = town.plan.buildings.find((b) => b.kind === 'smithy')!, hv = Math.hypot(smithy.vx, smithy.vz) || 1;
  const hx = smithy.door[0] - (smithy.vx / hv) * 10, hz = smithy.door[1] - (smithy.vz / hv) * 10, hero = { x: hx, y: ground(hx, hz), z: hz };
  // A foot down (the motion has it so, and it is on the floor): how fast it went along the floor at most.
  // (Each body on its own skeleton; the ankle's height standing is the bind pose's.)
  const sk0 = built.rig.skeleton, feet = [boneIndex(sk0, 'foot_l'), boneIndex(sk0, 'foot_r')], wr = new Float64Array(sk0.names.length * 4), wp = new Float64Array(sk0.names.length * 3);
  const footWas = new Map<string, (number[] | null)[]>();
  let slid = { v: 0, what: '' };
  let t = FROM, real = 0, frames = 0;
  while (t < TO) {
    const dt = rng.range(0.016, 0.028);
    real += dt; t += dt * RATE; frames++;
    residents.update(dt, t, RATE, hero);
    for (const [id, b] of bodies) {
      const h = hist.get(id) ?? [];
      hist.set(id, h);
      const y = b.place.y;
      h.push({ real, y });
      const now = houseAt(b.place.x, b.place.z), was = inHouse.get(id) ?? now;
      if (now >= 0 && now !== was) {
        const hb = town.plan.buildings[now], [u, v] = toLocalOf(hb, b.place.x, b.place.z);
        if (Math.abs(u) > DOORWAY || v > -hb.hv + 0.5) walls.push(`${id} at ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} into ${hb.kind} ${hb.id} through its wall (${u.toFixed(2)}, ${v.toFixed(2)} from its middle; the door at 0, ${(-hb.hv).toFixed(2)})`);
      }
      inHouse.set(id, now);
      const sk = b.rig.skeleton;
      forward(sk, sk.rotations, 0, sk.offsets.subarray(sk.root * 3, sk.root * 3 + 3), 0, wr, wp);
      const ankle = wp[feet[0] * 3 + 1];
      forward(sk, b.pose.rotations, 0, b.pose.root, 0, wr, wp);
      const c = Math.cos(b.place.yaw), sn = Math.sin(b.place.yaw), fw = footWas.get(id) ?? [null, null];
      footWas.set(id, fw);
      feet.forEach((f, k) => {
        const x = b.place.x + c * wp[f * 3] + sn * wp[f * 3 + 2], z = b.place.z - sn * wp[f * 3] + c * wp[f * 3 + 2], fy = b.place.y + wp[f * 3 + 1];
        const down = (b.footPlanted(k) || (b.mode === 'act' && !b.player.loopsNow)) && fy - ground(x, z) < ankle + ON_FLOOR, p = fw[k];
        if (down && p) {
          const v = Math.hypot(x - p[0], z - p[1]) / dt;
          if (v > slid.v) slid = { v, what: `${id} at ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} (${b.mode}: ${b.playing})` };
        }
        fw[k] = down ? [x, z] : null;
      });
      RISES.forEach((r, i) => {
        // The latest frame this much higher or lower within the last few seconds: the rise's time.
        for (let j = h.length - 1; j >= 0 && real - h[j].real < 5; j--) {
          const d = Math.abs(y - h[j].y);
          if (d < r.m) continue;
          const v = d / (real - h[j].real);
          if (v > fastest[i].v) fastest[i] = { v, what: `${id} at ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}: ${d.toFixed(2)} m in ${(real - h[j].real).toFixed(2)} s` };
          break;
        }
      });
      if (h.length > 600) h.splice(0, 300);
    }
  }
  console.log(`${frames} frames, ${real.toFixed(0)} s of the game, in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  let ok = true;
  RISES.forEach((r, i) => {
    const f = fastest[i], good = f.v <= r.most;
    ok &&= good;
    console.log(`  ${r.m} m up or down at most ${f.v.toFixed(2)} m/s (${f.what || 'none'}; aim ${r.most} at most)${good ? '' : ' -- too fast'}`);
  });
  console.log(`  a foot down slid along the floor at most ${slid.v.toFixed(2)} m/s (${slid.what || 'none'}; aim ${FOOT_SLIDE} at most)`);
  ok &&= slid.v <= FOOT_SLIDE;
  console.log(`  into a house other than through its door: ${walls.length ? walls.join('; ') : 'never'}`);
  ok &&= walls.length === 0;
  console.log(ok ? 'ok' : 'FAILED');
  if (!ok) process.exitCode = 1;
}
void main();
