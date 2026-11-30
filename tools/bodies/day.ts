/**
 * The body's day check (`npm run check:bodies`, a slow check: needs `npm run packs`): the people's motion database
 * built from the real pack, then a smith and a daughter of their own sizes taken through a day at a smithy: to the
 * anvil and hammering, the forge and its bellows, the tub, the table to eat, a stool, the bed, the garden on their
 * knees, the woodpile, fetching, talking, and walks between, at the pace and with the turns a day has. Prints how far
 * a planted foot slid (aim: at most about 2 cm) and the fastest a joint turned against the fastest the motion capture
 * itself turns (aim: no worse than the data). Exits 1 when either is missed by far.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '@futuremagic/core';
import { type BodyState, type FittedLike, PersonBody, SlideMeter, SnapMeter, bodyRig, dataSlide, dataTurnRate, peopleMotion } from '../../src/people/body';
import { cpuSearch } from '@futuremagic/motion';

const PACK = join(process.cwd(), 'public/packs/human');
const DT = 1 / 60;

/** The smithy as the day check lays it out: spots (walker yaw: 0 faces -z) and how long each is kept. */
const DAY: { act: string; posture: 'stand' | 'sit' | 'lie' | 'kneel'; x: number; z: number; yaw: number; secs: number }[] = [
  { act: 'hammer', posture: 'stand', x: 4, z: 1, yaw: Math.PI / 2, secs: 40 },
  { act: 'stoke', posture: 'stand', x: 6.5, z: 3, yaw: 0, secs: 20 },
  { act: 'hammer', posture: 'stand', x: 4, z: 1, yaw: Math.PI / 2, secs: 30 },
  { act: 'quench', posture: 'stand', x: 3, z: 3.2, yaw: Math.PI, secs: 6 },
  { act: 'eat', posture: 'sit', x: -2, z: 4, yaw: -Math.PI / 2, secs: 25 },
  { act: 'talk', posture: 'stand', x: -1, z: 1, yaw: Math.PI, secs: 15 },
  { act: 'fetch', posture: 'stand', x: -5, z: -2, yaw: 0, secs: 10 },
  { act: 'chop', posture: 'stand', x: -6, z: -4, yaw: -Math.PI / 2, secs: 20 },
  { act: 'tend', posture: 'kneel', x: -3, z: -7, yaw: 0, secs: 20 },
  { act: 'sit', posture: 'sit', x: 2, z: 5, yaw: Math.PI, secs: 15 },
  { act: 'idle', posture: 'stand', x: 0, z: 0, yaw: 0, secs: 10 },
  { act: 'sleep', posture: 'lie', x: 5, z: 6, yaw: Math.PI / 2, secs: 30 },
];

async function main(): Promise<void> {
  const t0 = performance.now();
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig };
  console.log(`database: ${built.db.frames} frames of ${built.db.clips.length} clips, built in ${(performance.now() - t0).toFixed(0)} ms`);
  const data = dataTurnRate(built.db, 1), data999 = dataTurnRate(built.db, 0.999), own = dataSlide(built.db);
  let worstHeld = 0, worstSnap = 0, worstShare = 0;
  for (const [who, scale, seed] of [['smith', 1.04, 11], ['daughter', 0.93, 12]] as const) {
    const rig = bodyRig(scaled(built.fitted, scale));
    const body = new PersonBody(shared, rig, { seed });
    const slide = new SlideMeter(rig.skeleton), held = new SlideMeter(rig.skeleton), snap = new SnapMeter(rig.skeleton);
    const rng = new Rng(seed);
    let frames = 0, walking = 0, snapWhat = '';
    const tick = (st: BodyState) => {
      body.update(DT, st);
      slide.see(body.pose, body.place, [body.footPlanted(0), body.footPlanted(1)], body.playing);
      held.see(body.pose, body.place, [body.footLocked(0), body.footLocked(1)], body.playing);
      const was = snap.worst;
      snap.see(body.pose, DT);
      if (snap.worst > was) snapWhat = `${body.playing}, ${body.mode}`;
      frames++;
    };
    for (const step of DAY) {
      // The game walks the person to within a stride of the spot, its own way (the walker's facing and speed)...
      const pace = rng.range(1.1, 1.45);
      for (let guard = 0; guard < 60 * 40; guard++) {
        const dx = step.x - body.place.x, dz = step.z - body.place.z, d = Math.hypot(dx, dz);
        if (d < 1.2) break;
        const v = Math.min(pace, d), yaw = Math.atan2(-dx, -dz);
        tick({ x: body.place.x + (dx / d) * v * DT, y: 0, z: body.place.z + (dz / d) * v * DT, yaw, want: { vx: (dx / d) * v, vz: (dz / d) * v, yaw } });
        walking++;
      }
      // ... and hands it the spot: it walks on, goes in and stays.
      const act = { id: step.act, posture: step.posture, x: step.x, y: 0, z: step.z, yaw: step.yaw };
      let went = false;
      for (let t = 0; t < step.secs; t += DT) {
        if (!went && body.mode === 'act') { went = true; if (process.env.ARRIVALS) console.log(`    ${who} at ${step.act}: ${(body.arrivedOff * 100).toFixed(0)} cm off`); }
        tick({ x: body.place.x, y: 0, z: body.place.z, yaw: step.yaw, act, hold: step.act === 'hammer' ? 'hammer' : null, look: { x: step.x - Math.sin(step.yaw) * 2, y: 1.2, z: step.z - Math.cos(step.yaw) * 2 } });
      }
      const off = Math.hypot(body.place.x - step.x, body.place.z - step.z);
      if (body.mode !== 'act' || off > 0.1) console.log(`  ${who}: ${step.act} not reached (${body.mode}, ${off.toFixed(2)} m off)`);
    }
    for (let t = 0; t < 3; t += DT) tick({ x: body.place.x, y: 0, z: body.place.z, yaw: 0 });
    slide.close(); held.close();
    console.log(`${who} (x${scale}): ${(frames * DT / 60).toFixed(1)} min, ${(walking * DT).toFixed(0)} s walking`);
    console.log(`  feet held by the foot lock: ${held.contacts} contacts, slid at most ${(held.worst * 100).toFixed(1)} cm`);
    console.log(`  feet the motion has down: ${slide.contacts} contacts, ${share(slide)} over 2 cm, at most ${(slide.worst * 100).toFixed(1)} cm (${slide.where})`);
    console.log(`  fastest joint ${snap.worst.toFixed(1)} rad/s (${snap.where}, ${snapWhat})`);
    const by = new Map<string, number[]>();
    for (const sl of slide.slides) { const k = sl.what.replace(/ \(mirrored\)/, ''); by.set(k, [...(by.get(k) ?? []), sl.far]); }
    for (const [k, v] of [...by].sort((a, b) => Math.max(...b[1]) - Math.max(...a[1]))) console.log(`    ${v.length} x up to ${(Math.max(...v) * 100).toFixed(1)} cm: ${k}`);
    worstHeld = Math.max(worstHeld, held.worst); worstSnap = Math.max(worstSnap, snap.worst); worstShare = Math.max(worstShare, slide.over2cm / Math.max(1, slide.contacts));
  }
  console.log(`the motion capture itself: fastest joint ${data.toFixed(1)} rad/s (99.9th percentile ${data999.toFixed(1)}); its feet down: ${own.contacts} contacts, ${share(own)} over 2 cm, at most ${(own.worst * 100).toFixed(1)} cm (${own.where})`);
  // Held feet do not slide; joints turn no faster than the capture's; feet slip no more often than the capture's.
  const ok = worstHeld < 0.02 && worstSnap <= data * 1.05 && worstShare <= own.over2cm / Math.max(1, own.contacts);
  console.log(ok ? 'ok' : 'MISSED');
  process.exit(ok ? 0 : 1);
}

/** The share of contacts whose foot moved over 2 cm. */
function share(m: SlideMeter): string {
  return `${((100 * m.over2cm) / Math.max(1, m.contacts)).toFixed(0)}%`;
}

/** The fitted skeleton `k` times its size (a taller or shorter person). */
function scaled(f: FittedLike, k: number): FittedLike {
  return { ...f, localPositions: f.localPositions.map((p) => Array.from(p, (v) => v * k)) };
}

void main();
