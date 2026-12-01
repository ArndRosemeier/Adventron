/**
 * The whole town's check (`npm run check:town`, a slow check, review P10/P11): the start town's people as the game makes
 * them (the hand-made and the cast, about 190), not the handful the unit tests take.
 *
 * - The follow test at full size: the day from midnight to the next noon worked out in one go, in uneven steps as frames
 *   cut it, and saved half way and taken up again, ends byte for byte the same.
 * - The knowledge audit over everyone: nothing is known that was not perceived.
 * - A simulated day's cost: real seconds of CPU for a whole day (fails past DAY_BUDGET).
 * - A frame's cost: Residents.update with the hero at the market's well by day and in the inn at night, at hours of the
 *   day, its 95th percentile (fails past FRAME_BUDGET ms).
 * - Nobody popping: the crowd weighed as PeopleBodies weighs it (render/people/tiers.ts), nobody out in the open within
 *   SEEN_NEAR of the hero is drawn as nothing, neither whole nor a figure (fails on any person-second of it).
 *
 * Prints what it measured; exits 1 on any failure.
 */
import { createHash } from 'node:crypto';
import { parseSeed, Rng } from '@futuremagic/core';
import { audit } from '@futuremagic/mind';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Society, type SocietyWorld } from '../../src/people/society';
import { fetchFrom } from '../../src/world/fetchFrom';
import { Residents, type ResidentBody } from '../../src/app/residents';
import { figureAt, weighCrowd } from '../../src/render/people/tiers';

const DAY = 1440;
/** A whole day of the town worked out in at most this many real seconds (the cloud's CPU; a desktop is about twice as fast). */
const DAY_BUDGET = Number(process.env.DAY_BUDGET ?? 30);
/** The 95th percentile of a frame's Residents.update, ms, at most. */
const FRAME_BUDGET = Number(process.env.FRAME_BUDGET ?? 2);
const HOURS = (process.env.HOURS ?? '8,12,18,21').split(',').map(Number);
/** Nobody standing within this of the hero (m) is drawn as nothing (they are whole, or a figure). */
const SEEN_NEAR = 40;
/** How long one may stand drawn as nothing before it counts, s (the crowd is weighed every half second). */
const GRACE = 1;

const fails: string[] = [];
const seed = parseSeed('adventron');
const { terrain } = openLand(seed, classic);
const town = terrain.town('town:start')!;
const people = castOf(seed, { id: town.decision.id, plan: town.plan }, classic);
const world: SocietyWorld = {
  rain: (_x, _z, t) => ((t % DAY) > 600 && (t % DAY) < 680 ? 1 : 0),
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
  whereFrom: fetchFrom(terrain),
};
const make = (t = 0) => new Society(seed, town, people, world, t);
const hash = (s: Society) => createHash('sha1').update(JSON.stringify(s.snapshot())).digest('hex');
console.log(`start town: ${people.length} people`);

// A day's cost and the follow test.
const end = DAY + 720;
let t0 = performance.now();
const alone = make();
alone.advance(DAY);
const daySec = (performance.now() - t0) / 1000;
alone.advance(end);
console.log(`a simulated day: ${daySec.toFixed(1)} s (budget ${DAY_BUDGET} s)`);
if (daySec > DAY_BUDGET) fails.push(`a day took ${daySec.toFixed(1)} s`);

const cut = make(), rng = new Rng(7);
for (let t = 0; t < end;) { t = Math.min(end, t + 0.2 + rng.float() * 9); cut.advance(t); }
const first = make();
first.advance(DAY + 333.5);
const restored = new Society(seed, town, people, world, 0, JSON.parse(JSON.stringify(first.snapshot())));
restored.advance(end);
const h = hash(alone);
if (hash(cut) !== h) fails.push('the day cut into uneven frames ends otherwise than worked out in one go');
if (hash(restored) !== h) fails.push('the day saved and taken up again ends otherwise');
const problems = audit(alone.community).problems;
if (problems.length) fails.push(`audit: ${problems.length} things known unperceived, e.g. ${JSON.stringify(problems.slice(0, 3))}`);
console.log(`follow test: ${fails.some((f) => /ends otherwise/.test(f)) ? 'FAILED' : 'same'}; audit: ${problems.length} problems`);

// A frame's cost, and who near the hero is drawn as nothing: at the market's well by day, in the inn's taproom at night.
const [mx, mz] = town.plan.centre;
const well = town.plan.fixtures.filter((f) => f.kind === 'well').sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz))[0];
const inn = town.plan.buildings.find((b) => b.kind === 'inn');
const atWell = { x: (well?.x ?? mx) + 6, z: (well?.z ?? mz) + 6 }, inInn = inn ? { x: inn.cx, z: inn.cz } : atWell;
const rate = 24 / 60, dt = 1 / 60;
for (const hour of HOURS) {
  const spot = hour >= 19 && hour < 23 ? inInn : atWell, hero = { ...spot, y: town.stand(spot.x, spot.z) ?? terrain.height(spot.x, spot.z) };
  // The game's crowd as PeopleBodies weighs it (a body is made at once here, as the game's takes a moment).
  const known = new Map<string, { x: number; z: number; hidden: boolean }>(), whole = new Set<string>();
  let framed = 0;
  const bodies = {
    add: (id: string) => void known.set(id, { x: NaN, z: NaN, hidden: false }),
    frame: (_dt: number, id: string, s: ResidentBody) => { framed++; const k = known.get(id)!; k.x = s.x; k.z = s.z; k.hidden = false; },
    remove: (id: string) => { known.delete(id); whole.delete(id); },
    whole: (id: string) => whole.has(id),
  };
  const r = new Residents(seed, town, people, world, bodies);
  r.at(hour * 60);
  const times: number[] = [];
  let t = hour * 60, unseen = 0, mostUnseen = 0;
  const since = new Map<string, number>();
  // (A minute of play: the first frames warm the code.)
  for (let i = 0; i < 3600; i++) {
    t += dt * rate;
    t0 = performance.now();
    r.update(dt, t, rate, hero);
    if (i >= 600) times.push(performance.now() - t0);
    if (i % 30 === 0) {
      const { start, drop } = weighCrowd(known, hero.x, hero.z, (id) => whole.has(id));
      for (const id of start) whole.add(id);
      for (const id of drop) whole.delete(id);
    }
    for (const [id, k] of known) {
      const d = Math.hypot(k.x - hero.x, k.z - hero.z);
      if (d < SEEN_NEAR && !whole.has(id) && !figureAt(d)) since.set(id, (since.get(id) ?? 0) + dt);
      else since.delete(id);
    }
    // (One just come out of a door is made whole at the next weighing: a moment, not counted.)
    let none = 0;
    for (const s of since.values()) if (s > GRACE) { none++; unseen += dt; }
    mostUnseen = Math.max(mostUnseen, none);
  }
  times.sort((a, b) => a - b);
  const p = (q: number) => times[Math.floor(q * (times.length - 1))];
  console.log(`${hour}:00 ${spot === inInn ? 'in the inn' : 'at the well'}: frame median ${p(0.5).toFixed(2)} ms, p95 ${p(0.95).toFixed(2)} ms, max ${p(1).toFixed(1)} ms; ${(framed / 3600).toFixed(0)} people told a frame, ${whole.size} whole; within ${SEEN_NEAR} m drawn as nothing: ${unseen.toFixed(1)} person-seconds (at most ${mostUnseen} at once)`);
  if (p(0.95) > FRAME_BUDGET) fails.push(`${hour}:00: a frame's p95 ${p(0.95).toFixed(2)} ms`);
  if (unseen > 0) fails.push(`${hour}:00: people within ${SEEN_NEAR} m drawn as nothing for ${unseen.toFixed(1)} person-seconds`);
}

for (const f of fails) console.error(`FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
