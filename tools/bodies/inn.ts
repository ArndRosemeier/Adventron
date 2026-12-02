/**
 * The inn check (`npm run check:inn`, a slow check: needs `npm run packs`): the start town's people as main.ts runs them,
 * the game loaded at evening hours with the hero in the taproom, each drawn body in the inn watched for a while. It
 * measures, for every body walking there: whether it goes through a table, a bench or the stairs (its middle inside one,
 * away from the seat it is sitting down on), whether it stands pressed against one (it means to go on and does not get
 * anywhere for a second), and, for each that sits down, how long it took from coming near its seat to sitting (aim: a
 * few seconds; given up waiting, it goes in from wherever it stands, which reads as running into the table and then
 * sitting), whether two at their activities are on one place at the end of each watch, and whether one stands in
 * the air over the floor (a thing hung on the wall taken for where one stands). Exits 1 when a body goes
 * through furniture, stands pressed against it, sits down only after giving up, two share a place, or one floats.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng, deriveSeed, parseSeed } from '@futuremagic/core';
import { cpuSearch } from '@futuremagic/motion';
import { type BodyState, PersonBody, bodyRig, peopleMotion } from '../../src/people/body';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Residents, type ResidentBody } from '../../src/app/residents';
import { toLocalOf, toWorldOf } from '../../src/world/furnish';

const PACK = join(process.cwd(), 'public/packs/human');
const RATE = 24 / 60;
const HOURS = (process.env.HOURS ?? '18.5,19.5,20.5,22').split(',').map(Number), WATCH = Number(process.env.WATCH ?? 40);
const DRAWN = 24, NEAR = 70;
/** Inside furniture this long (s) is going through it; not getting anywhere this long while meaning to, pressed against it. */
const THROUGH = 0.25, PRESSED = 1;
/** A body this near (m) the spot of what it is doing may be on its seat (sitting down onto it, getting up off it). */
const ON_SEAT = 0.7;
/** Coming near its seat (body.ts APPROACH) to sitting: more than this (s) reads as fumbling. */
const SLOW_SIT = 5;
/** Two at their activities nearer than this (m) are on one place. */
const APART = 0.45;
/** Feet this far (m) over the floor with only the floor under them: standing in the air. */
const AIR = 0.25;

async function main(): Promise<void> {
  const seed = parseSeed('adventron');
  const { terrain } = openLand(seed, classic);
  const town = terrain.town('town:start')!;
  const inn = [...town.furnished().open.values()].find((f) => f.building.kind === 'inn')!, B = inn.building, S = inn.plan.storeys[0];
  const inInn = (x: number, z: number) => { const [a, b] = toLocalOf(B, x, z); return a > S.a0 && a < S.a1 && b > S.b0 && b < S.b1; };
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  const ground = (x: number, z: number) => town.stand(x, z) ?? terrain.height(x, z);
  const people = castOf(seed, { id: town.decision.id, plan: town.plan }, classic);
  const [hx, hz] = toWorldOf(B, 0, 0), hero = { x: hx, y: ground(hx, hz), z: hz };
  const rig = bodyRig(built.fitted);
  let air = 0, twoOnOne = 0, through = 0, pressed = 0, sat = 0, slow = 0, gaveUp = 0, worstThrough = '', worstPress = '';
  const sitTimes: number[] = [];
  for (const h of HOURS) {
    const bodies = new Map<string, PersonBody>(), told = new Map<string, ResidentBody>();
    const aloft = new Set<string>(), lastSeat = new Map<string, readonly [number, number]>(), inside = new Map<string, number>(), still = new Map<string, number>(), near = new Map<string, number>(), mode = new Map<string, string>();
    const sink = {
      add: (id: string) => { bodies.set(id, new PersonBody(shared, rig, { seed: deriveSeed(seed, 'person', id), ground, blocked: (x, z, r) => town.solid(x, z, r) || town.fixtureAt(x, z, r) })); },
      remove: (id: string) => { bodies.delete(id); },
      where: (id: string) => { const b = bodies.get(id); return b ? { x: b.place.x, z: b.place.z } : null; },
      frame: (dt: number, id: string, st: ResidentBody) => { told.set(id, st); bodies.get(id)?.update(dt, st as unknown as BodyState); },
    };
    const world = { rain: () => 0, light: () => 0, height: (x: number, z: number) => terrain.height(x, z) };
    const residents = new Residents(seed, town, people, world, sink);
    const rng = new Rng(h * 7);
    let t = h * 60, real = 0;
    while (real < WATCH) {
      const dt = rng.range(0.016, 0.028);
      real += dt; t += dt * RATE;
      const was = new Map([...bodies].map(([id, b]) => [id, [b.place.x, b.place.z] as const]));
      residents.update(dt, t, RATE, hero);
      const drawn = [...bodies].map(([id, b]) => ({ id, b, d: Math.hypot(b.place.x - hero.x, b.place.z - hero.z) })).filter((x) => x.d < NEAR).sort((a, b) => a.d - b.d).slice(0, DRAWN);
      for (const { id, b } of drawn) {
        const st = told.get(id), act = st?.act ?? null, p = b.place;
        const before = mode.get(id);
        mode.set(id, b.mode);
        if (!inInn(p.x, p.z)) { inside.delete(id); still.delete(id); near.delete(id); continue; }
        // In the air: feet over the taproom's floor where nothing is under them but the floor (not on the stairs' treads).
        const lift = p.y - B.floorY - S.y;
        if (lift > AIR && (town.stand(p.x, p.z) ?? 0) - B.floorY - S.y < 0.05 && !aloft.has(id)) {
          aloft.add(id); air++;
          console.log(`in the air (${lift.toFixed(2)} m): ${id} ${b.mode} ${act?.id ?? '-'} at ${toLocalOf(B, p.x, p.z).map((v) => v.toFixed(2)).join(', ')} ${h}h`);
        }
        if (process.env.TRACE === id) console.log(`${real.toFixed(2)} ${b.mode} ${toLocalOf(B, p.x, p.z).map((v) => v.toFixed(2))} act ${act?.id ?? '-'} ${act ? toLocalOf(B, act.x, act.z).map((v) => v.toFixed(2)) : ''} in ${town.solid(p.x, p.z, 0.02)} depth ${(b as unknown as { depthIn(x: number, z: number): number }).depthIn(p.x, p.z).toFixed(2)} place ${toLocalOf(B, st!.x, st!.z).map((v) => v.toFixed(2))} ap ${(() => { const ap = (b as unknown as { approach: { x: number; z: number; yaw: number } | null }).approach; return ap ? toLocalOf(B, ap.x, ap.z).map((v) => v.toFixed(2)) + ' yaw ' + ap.yaw.toFixed(2) : '-'; })()} trying ${(b as unknown as { trying: number }).trying.toFixed(1)} way0 ${st?.way ? toLocalOf(B, st.way[0], st.way[1]).map((v) => v.toFixed(2)) + ' ' + toLocalOf(B, st.way[2], st.way[3]).map((v) => v.toFixed(2)) : '-'}`);
        const what = `${id} ${b.mode} ${act ? `${act.id}:${act.posture}` : '-'} at ${toLocalOf(B, p.x, p.z).map((v) => v.toFixed(2)).join(', ')} ${h}h`;
        if (b.mode === 'act' && b.player.spot) lastSeat.set(id, [b.player.spot.x, b.player.spot.z]);
        if (b.mode === 'walk') {
          // Through furniture: its middle inside a block, away from its seat.
          // (Or just up from one: at the start of the way off it, or by where it last sat, stepping off the bench.)
          const w0 = st?.way, sat0 = lastSeat.get(id), onSeat = (act && Math.hypot(p.x - act.x, p.z - act.z) < ON_SEAT) || (w0 && Math.hypot(p.x - w0[0], p.z - w0[1]) < ON_SEAT) || (sat0 && Math.hypot(p.x - sat0[0], p.z - sat0[1]) < ON_SEAT);
          const inIt = !onSeat && town.solid(p.x, p.z, 0.02);
          const tIn = inIt ? (inside.get(id) ?? 0) + dt : 0;
          inside.set(id, tIn);
          if (tIn > THROUGH && tIn - dt <= THROUGH) {
            through++; worstThrough ||= what;
            if (through <= 10) console.log(`through: ${what}`);
            if (process.env.WHY) console.log(`   place ${toLocalOf(B, st!.x, st!.z).map((v) => v.toFixed(2))} in solid ${town.solid(st!.x, st!.z, 0.02)} want ${!!st!.want} way ${st!.way ? (st!.way.length / 2) + ' pts: ' + Array.from({ length: st!.way.length / 2 }, (_, i) => toLocalOf(B, st!.way![2 * i], st!.way![2 * i + 1]).map((v) => v.toFixed(1)).join(',')).join(' ') : 'none'}${act ? ` seat ${toLocalOf(B, act.x, act.z).map((v) => v.toFixed(2))}` : ''}`);
          }
          // Pressed: meaning to go on (the game's place off from it, or its seat not reached) and not moving.
          const w = was.get(id), moved = w ? Math.hypot(p.x - w[0], p.z - w[1]) / dt : 1;
          const off = act ? Math.hypot(p.x - act.x, p.z - act.z) : Math.hypot(p.x - (st?.x ?? p.x), p.z - (st?.z ?? p.z));
          const tStill = moved < 0.05 && off > 0.35 ? (still.get(id) ?? 0) + dt : 0;
          still.set(id, tStill);
          if (tStill > PRESSED && tStill - dt <= PRESSED) {
            pressed++; worstPress ||= what;
            if (pressed <= 10) console.log(`pressed (${off.toFixed(2)} m off): ${what}`);
            const ap = (b as unknown as { approach: { x: number; z: number; yaw: number } | null }).approach;
            if (process.env.WHY && act) console.log(`   seat ${toLocalOf(B, act.x, act.z).map((v) => v.toFixed(2))} yaw ${act.yaw.toFixed(2)} approach ${ap ? toLocalOf(B, ap.x, ap.z).map((v) => v.toFixed(2)) + ' blocked ' + town.solid(ap.x, ap.z, 0.18) : '-'} place ${toLocalOf(B, st!.x, st!.z).map((v) => v.toFixed(2))}`);
          }
          if (act && act.posture === 'sit' && Math.hypot(p.x - act.x, p.z - act.z) < 1.6) near.set(id, (near.get(id) ?? 0) + dt);
        } else if (before === 'walk' && act?.posture === 'sit') {
          const took = near.get(id) ?? 0;
          sat++; sitTimes.push(took);
          if (took > SLOW_SIT) { slow++; console.log(`slow to sit (${took.toFixed(1)} s, ${b.arrivedOff.toFixed(2)} m off): ${what}`); }
          if (took > 11.9) gaveUp++;
          near.delete(id);
        }
      }
    }
    const inside0 = [...bodies.values()].filter((b) => inInn(b.place.x, b.place.z));
    // (Two at their activities on one place: one seat given to both.)
    const sitting = [...bodies].filter(([, b]) => b.mode === 'act' && inInn(b.place.x, b.place.z));
    for (let i = 0; i < sitting.length; i++) for (let j = i + 1; j < sitting.length; j++) {
      const [ia, a] = sitting[i], [ib, c] = sitting[j];
      if (Math.hypot(a.place.x - c.place.x, a.place.z - c.place.z) < APART && Math.abs(a.place.y - c.place.y) < 1) { twoOnOne++; console.log(`one place for two: ${ia} and ${ib} at ${toLocalOf(B, a.place.x, a.place.z).map((v) => v.toFixed(2))} ${h}h`); }
    }
    console.log(`${h}h: ${inside0.length} in the inn, ${inside0.filter((b) => b.mode === 'act').length} at an activity`);
  }
  sitTimes.sort((a, b) => a - b);
  const q = (k: number) => sitTimes.length ? sitTimes[Math.min(sitTimes.length - 1, Math.floor(k * sitTimes.length))].toFixed(1) : '-';
  console.log(`through furniture: ${through} times${worstThrough ? ` (first: ${worstThrough})` : ''}`);
  console.log(`pressed against it for a second: ${pressed} times${worstPress ? ` (first: ${worstPress})` : ''}`);
  console.log(`sat down ${sat} times: near the seat to sitting median ${q(0.5)} s, 90% ${q(0.9)} s, most ${q(1)} s; over ${SLOW_SIT} s ${slow}, given up ${gaveUp}`);
  console.log(`two at one place at the end of an hour's watch: ${twoOnOne} times`);
  console.log(`standing in the air: ${air} people`);
  const ok = air === 0 && through === 0 && pressed === 0 && gaveUp === 0 && twoOnOne === 0;
  console.log(ok ? 'ok' : 'MISSED');
  process.exit(ok ? 0 : 1);
}

void main();
