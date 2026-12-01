/**
 * The steps check (`npm run check:steps`, a slow check: needs `npm run packs`): the plain game's people as main.ts runs
 * them, the town's day (Residents.update at the sky's own rate, an hour a day) with frames of 16 to 28 ms, each handed to
 * a real body walking on the town's floors and steps (Town.stand, else the ground). From the smith's morning at his
 * yard anvil through the noon meal and the afternoon (the daughter's garden and chores), it measures how fast each
 * body itself rises or falls: over each metre of height (a door's flight, foot to floor) and over 0.6 m. Aim: a stair's
 * pace, about half a metre a second, also for a body left behind that walks after where the day has it.
 * Exits 1 when a body climbs a metre faster than 0.6 m/s, or 0.6 m faster than 0.8 m/s.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng, parseSeed } from '@futuremagic/core';
import { cpuSearch } from '@futuremagic/motion';
import { type BodyState, type FittedLike, PersonBody, bodyRig, peopleMotion } from '../../src/people/body';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { Residents, type ResidentBody } from '../../src/app/residents';

const PACK = join(process.cwd(), 'public/packs/human');
/** Game minutes a real second (main.ts: 24 / the day's real minutes, 60). */
const RATE = 24 / 60;
/** The game minutes watched: half past ten to half past four. */
const FROM = 630, TO = 990;
/** Rises measured, and the fastest each may be climbed (m, m/s). */
const RISES = [{ m: 1, most: 0.6 }, { m: 0.6, most: 0.8 }];

async function main(): Promise<void> {
  const t0 = performance.now();
  const seed = parseSeed('adventron');
  const { terrain } = openLand(seed, classic);
  const town = terrain.town('town:start')!;
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  // The floor under a body as main.ts gives it.
  const ground = (x: number, z: number) => town.stand(x, z) ?? terrain.height(x, z);
  const bodies = new Map<string, PersonBody>();
  const scaled = (k: number): FittedLike => ({ ...built.fitted, localPositions: built.fitted.localPositions.map((p) => Array.from(p, (v) => v * k)) });
  const sink = {
    add: (id: string) => { bodies.set(id, new PersonBody(shared, bodyRig(scaled(id === 'brannoc' ? 1.04 : 0.95)), { seed: id.length, ground })); },
    remove: (id: string) => { bodies.delete(id); },
    frame: (dt: number, id: string, st: ResidentBody) => { bodies.get(id)?.update(dt, st as unknown as BodyState); },
  };
  const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };
  const residents = new Residents(seed, town, classic.inhabitants!, world, sink);
  const rng = new Rng(5), hist = new Map<string, { real: number; y: number }[]>();
  const fastest = RISES.map(() => ({ v: 0, what: '' }));
  let t = FROM, real = 0, frames = 0;
  while (t < TO) {
    const dt = rng.range(0.016, 0.028);
    real += dt; t += dt * RATE; frames++;
    residents.update(dt, t, RATE, { x: 0, y: 0, z: 0 });
    for (const [id, b] of bodies) {
      const h = hist.get(id) ?? [];
      hist.set(id, h);
      const y = b.place.y;
      h.push({ real, y });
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
  console.log(ok ? 'ok' : 'FAILED');
  if (!ok) process.exitCode = 1;
}
void main();
