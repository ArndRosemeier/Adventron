/**
 * The crowd check (`npm run check:crowd`, a slow check: needs `npm run packs`): the start town's people as main.ts runs
 * them (the hand-made and the cast, Residents at the sky's rate), the game loaded at hours of the day with the hero at
 * the market's well, each drawn body watched for a while. It measures, for every body drawn: how high the lowest of it is
 * over the floor under it (feet, knees, or what it lies on: nobody stands, sits or kneels on air), and how near another
 * body at an activity it stands (no two in one place), and whether it stands in the well or a stall (bodies go round
 * them, as in the game). Exits 1 when a body is over FLOAT above the floor for a second, two bodies at their
 * activities stand nearer than APART, or a body stands in a fixture for a second.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng, deriveSeed, parseSeed } from '@futuremagic/core';
import { boneIndex, cpuSearch, forward } from '@futuremagic/motion';
import { type BodyState, PersonBody, bodyRig, peopleMotion } from '../../src/people/body';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Residents, type ResidentBody } from '../../src/app/residents';

const PACK = join(process.cwd(), 'public/packs/human');
const RATE = 24 / 60;
/** The lowest of a body this far over the floor at most (m; an ankle standing is 8 cm), and two bodies at least this far apart (m). */
const FLOAT = 0.12, APART = 0.45;
/** Hours the game is loaded at, and how long each is watched (real s). */
const HOURS = (process.env.HOURS ?? '8,10,11,12,14,16').split(',').map(Number), WATCH = Number(process.env.WATCH ?? 25);
/** Bodies drawn: the nearest this many (main.ts's crowd), within this far of the hero (m). */
const DRAWN = 24, NEAR = 70;

async function main(): Promise<void> {
  const seed = parseSeed('adventron');
  const { terrain } = openLand(seed, classic);
  const town = terrain.town('town:start')!;
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  const ground = (x: number, z: number) => town.stand(x, z) ?? terrain.height(x, z);
  const people = castOf(seed, { id: town.decision.id, plan: town.plan }, classic);
  const [mx, mz] = town.plan.centre, well = town.plan.fixtures.filter((f) => f.kind === 'well').sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz))[0];
  const hero = { x: (well?.x ?? mx) + 6, y: 0, z: (well?.z ?? mz) + 6 };
  hero.y = ground(hero.x, hero.z);
  const rig = bodyRig(built.fitted), sk = rig.skeleton, feet = [boneIndex(sk, 'foot_l'), boneIndex(sk, 'foot_r')];
  const rot = new Float64Array(sk.names.length * 4), pos = new Float64Array(sk.names.length * 3);
  let worstFloat = { v: 0, what: '' }, worstNear = { v: Infinity, what: '' }, floatBad = 0, nearBad = 0, inBad = 0, worstIn = '';
  for (const h of HOURS) {
    const bodies = new Map<string, PersonBody>(), told = new Map<string, ResidentBody>(), floating = new Map<string, number>(), within = new Map<string, number>();
    const sink = {
      add: (id: string) => { bodies.set(id, new PersonBody(shared, rig, { seed: deriveSeed(seed, 'person', id), ground, blocked: (x, z, r) => town.solid(x, z, r) || town.fixtureAt(x, z, r) })); },
      remove: (id: string) => { bodies.delete(id); },
      where: (id: string) => { const b = bodies.get(id); return b ? { x: b.place.x, z: b.place.z } : null; },
      frame: (dt: number, id: string, st: ResidentBody) => { told.set(id, st); bodies.get(id)?.update(dt, st as unknown as BodyState); },
    };
    const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };
    const residents = new Residents(seed, town, people, world, sink);
    const rng = new Rng(h);
    let t = h * 60, real = 0;
    while (real < WATCH) {
      const dt = rng.range(0.016, 0.028);
      real += dt; t += dt * RATE;
      residents.update(dt, t, RATE, hero);
      // (Only the nearest are drawn, as in the game.)
      const near = [...bodies].map(([id, b]) => ({ id, b, d: Math.hypot(b.place.x - hero.x, b.place.z - hero.z) })).filter((x) => x.d < NEAR).sort((a, b) => a.d - b.d).slice(0, DRAWN);
      const atAct = near.filter((x) => x.b.mode === 'act' && told.get(x.id)?.act);
      for (const { id, b } of near) {
        // (The lowest of the body over the floor under it: the feet standing, walking or sitting on a stool, the knees
        // kneeling; lying, what it lies on.)
        forward(sk, b.pose.rotations, 0, b.pose.root, 0, rot, pos);
        const c = Math.cos(b.place.yaw), s = Math.sin(b.place.yaw), act = told.get(id)?.act ?? null;
        let lift = Infinity, low = 0;
        for (let f = 1; f < sk.names.length; f++) {
          const x = b.place.x + c * pos[f * 3] + s * pos[f * 3 + 2], z = b.place.z - s * pos[f * 3] + c * pos[f * 3 + 2];
          const under = b.mode === 'act' && b.player.posture === 'lie' && act?.surface !== undefined ? act.surface : ground(x, z);
          const l = b.place.y + pos[f * 3 + 1] - rig.soles - under;
          if (l < lift) { lift = l; low = f; }
        }
        // (Nobody stands in the well or a stall for a second.)
        const inside = town.fixtureAt(b.place.x, b.place.z, 0.05) ? (within.get(id) ?? 0) + dt : 0;
        within.set(id, inside);
        if (inside > 1 && inside - dt <= 1) { inBad++; worstIn ||= `${id} ${b.mode} at ${b.place.x.toFixed(2)}, ${b.place.z.toFixed(2)} ${h}h`; }
        const was = lift > FLOAT ? (floating.get(id) ?? 0) + dt : 0;
        floating.set(id, was);
        const what = `${id} ${b.mode}:${b.player.posture}:${act?.id ?? '-'} ${h}h (${b.player.def?.loop[0].clip})`;
        if (lift > worstFloat.v) worstFloat = { v: lift, what };
        if (was > 1 && was - dt <= 1) { floatBad++; if (floatBad <= 12) console.log(`floats ${(lift * 100).toFixed(0)} cm: ${what}`); }
      }
      for (let i = 0; i < atAct.length; i++) for (let j = i + 1; j < atAct.length; j++) {
        const a = atAct[i].b, b = atAct[j].b, d = Math.hypot(a.place.x - b.place.x, a.place.z - b.place.z);
        if (Math.abs(a.place.y - b.place.y) > 1.5) continue;
        const ta = told.get(atAct[i].id)!.act!, tb = told.get(atAct[j].id)!.act!;
        const pl = (id: string) => { const v = (residents.at(t) as unknown as { people: { get(i: string): { now(t: number): { activity: string; place: string } } } }).people.get(id).now(t); return `${v.activity}@${v.place}`; };
        if (d < worstNear.v) worstNear = { v: d, what: `${atAct[i].id} (${pl(atAct[i].id)}) and ${atAct[j].id} (${pl(atAct[j].id)}) at ${ta.id}/${tb.id} ${h}h` };
        if (d < APART) nearBad++;
      }
    }
    const tally = new Map<string, number>();
    for (const [id, b] of bodies) { const k = `${b.mode}:${told.get(id)?.act?.id ?? '-'}`; tally.set(k, (tally.get(k) ?? 0) + 1); }
    console.log(`${h}h: ${bodies.size} bodies, ${[...bodies.values()].filter((b) => b.mode === 'act').length} at an activity (${[...tally].map(([k, n]) => `${k} ${n}`).join(', ')})`);
  }
  console.log(`the most any body stood on air: ${(worstFloat.v * 100).toFixed(0)} cm (${worstFloat.what}); over ${FLOAT * 100} cm for a second ${floatBad} times`);
  console.log(`two bodies at their activities: nearest ${worstNear.v.toFixed(2)} m (${worstNear.what}); nearer than ${APART} m in ${nearBad} frames`);
  console.log(`in the well or a stall for a second: ${inBad} times${worstIn ? ` (${worstIn})` : ''}`);
  const ok = floatBad === 0 && nearBad === 0 && inBad === 0;
  console.log(ok ? 'ok' : 'MISSED');
  process.exit(ok ? 0 : 1);
}

void main();
