/**
 * The idle-hero check (`npm run check:idle`): the start town's people as main.ts runs them, the hero standing still at
 * the market well, at the start and on the quay, for game hours of the day. Counts who comes up to the hero (within
 * CLOSE), who greets them or asks them for help unbidden, and who looks at them, per game hour. A stranger standing
 * about is mostly let be: the townsfolk answer them with a look, and only a few with a word (Arnd, 2026-12-02).
 * Exits 1 when more than GREETS_MAX greet or ask a standing stranger in an hour. (The nearest two places the day has near
 * the hero are shown too: the bodies drawn there step apart, src/render/people/PeopleBodies.ts makeRoom.)
 */
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Residents, type ResidentBody } from '../../src/app/residents';
import { heroStart } from '../../src/world/town';

const RATE = 24 / 60, DT = 1 / 10;
const CLOSE = 2.5, GREETS_MAX = Number(process.env.GREETS_MAX ?? 4);
const HOURS = (process.env.HOURS ?? '9,12,17,20').split(',').map(Number);

const seed = parseSeed('adventron');
const { terrain } = openLand(seed, classic);
const town = terrain.town('town:start')!;
const ground = (x: number, z: number) => town.stand(x, z) ?? terrain.height(x, z);
const people = castOf(seed, { id: town.decision.id, plan: town.plan }, classic);
const [mx, mz] = town.plan.centre, well = town.plan.fixtures.filter((f) => f.kind === 'well').sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz))[0];
const start = heroStart(town.plan, null);
const crane = town.plan.fixtures.find((f) => /crane|cargo/.test(f.kind));
const SPOTS: Record<string, { x: number; z: number }> = { well: { x: (well?.x ?? mx) + 4, z: (well?.z ?? mz) + 4 }, start, ...(crane ? { quay: { x: crane.x + 5, z: crane.z } } : {}) };
let bad = 0;
for (const [name, at] of Object.entries(SPOTS)) for (const h of HOURS) {
  const told = new Map<string, ResidentBody>();
  const sink = { add: () => {}, remove: (id: string) => void told.delete(id), frame: (_dt: number, id: string, st: ResidentBody) => void told.set(id, st) };
  const r = new Residents(seed, town, people, { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) }, sink);
  const hero = { x: at.x, y: ground(at.x, at.z), z: at.z };
  const came = new Set<string>(), greeted = new Set<string>(), asked = new Set<string>(), looked = new Set<string>();
  let lookFrames = 0, frames = 0, worstPair = Infinity;
  for (let t = h * 60; t < (h + 1) * 60; t += DT * RATE) {
    r.update(DT, t, RATE, hero);
    const s = r.societyNow!;
    const near: ResidentBody[] = [];
    for (const [id, b] of told) {
      const w = s.whereabouts(id, t);
      if (w.hidden) continue;
      const d = Math.hypot(b.x - hero.x, b.z - hero.z);
      if (d < CLOSE) { came.add(id); near.push(b); }
      if (w.activity === 'greet') greeted.add(id);
      if (w.activity === 'ask_hero') asked.add(id);
      if (b.look && d < 8) { looked.add(id); lookFrames++; }
    }
    frames++;
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) worstPair = Math.min(worstPair, Math.hypot(near[i].x - near[j].x, near[i].z - near[j].z));
  }
  const fail = greeted.size + asked.size > GREETS_MAX;
  if (fail) bad++;
  console.log(`${name.padEnd(6)} ${String(h).padStart(2)}h  came ${came.size}  greeted ${greeted.size}  asked ${asked.size}  looked ${looked.size} (${(lookFrames / frames).toFixed(1)} at once)  nearest pair ${worstPair === Infinity ? '-' : worstPair.toFixed(2)}${fail ? '  TOO MANY' : ''}`);
}
process.exit(bad ? 1 : 0);
