import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { Residents, type ResidentBody } from '../src/app/residents';
import { SMALL } from './small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
/** Those who live in the smithy and the inn (the houses that are open): everyone else's day is the same, unseen. */
const FOLK = classic.inhabitants!.filter((d) => d.home.building === 'smithy' || d.home.building === 'inn');
const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };

test('the bodies follow the day: at the anvil with his hammer, a walk with its pace and looking at a stranger who comes close', () => {
  const frames = new Map<string, ResidentBody>(), gone: string[] = [];
  const anvils: { x: number; z: number; work: { y: number } }[] = [];
  const bodies = { add: () => {}, frame: (_dt: number, id: string, s: ResidentBody) => void frames.set(id, s), remove: (id: string) => void gone.push(id), anvil: (spot: { x: number; z: number }, work: { x: number; y: number; z: number }) => void anvils.push({ ...spot, work }) };
  const r = new Residents(1234, town, FOLK, world, bodies);
  const far = { x: 0, y: 0, z: 0 }, rate = 24 / 60; // a game day in an hour: 0.4 game minutes a second
  // Ten in the morning: the smith at work, his hammer in hand, nobody to look at.
  r.update(0.016, 600, rate, far);
  const b = frames.get('brannoc')!;
  // His tools lie on the anvils (inside and in the yard) before he takes them up.
  assert.ok(anvils.length >= 1, JSON.stringify(anvils));
  assert.ok(b.act && /hammer|stoke|quench/.test(b.act.id), JSON.stringify(b.act));
  assert.equal(b.look, null);
  // The hero steps up to him: he looks, and he may greet them (the day knows of a stranger).
  r.update(0.016, 600.5, rate, { x: b.x + 2, y: b.y, z: b.z });
  assert.ok(frames.get('brannoc')!.look, 'he looks up at the stranger');
  const s = r.at(600.5);
  assert.ok(s.community.beliefs('brannoc', { predicate: 'stranger_at' }, 600.5).length > 0, 'he knows a stranger came by');
  // Somewhere in the day each walks, at a body's pace.
  let walked = false;
  for (let t = 600; t < 1440 && !walked; t += 5) {
    r.update(0.016, t, rate, far);
    // (A flat walk's pace, slower only up and down steps.)
    for (const f of frames.values()) if (f.want) { walked = true; assert.ok(Math.hypot(f.want.vx, f.want.vz) <= 1.3 * 2.5 * rate + 1e-6); }
  }
  assert.ok(walked, 'someone walks');
});

test('up the smithy\'s steps a body is given a stair\'s pace, on the level a walk\'s', () => {
  const frames = new Map<string, ResidentBody>();
  const bodies = { add: () => {}, frame: (_dt: number, id: string, s: ResidentBody) => void frames.set(id, s), remove: () => {} };
  const r = new Residents(1234, town, FOLK, world, bodies);
  // A game minute a game minute: the pace handed over is the body's in metres a second (a flat walk 1.3 m/s).
  const rate = 1 / 2.5, far = { x: 0, y: 0, z: 0 };
  let onSteps = 0, onLevel = 0, fastest = 0;
  // The day watched every half second (game minutes in fifths): how fast the ground under the pace given rises or falls.
  for (let t = 300; t < 1300 && (onSteps < 10 || onLevel < 10); t += 0.2) {
    r.update(0.016, t, rate, far);
    for (const f of frames.values()) {
      if (!f.want) continue;
      const v = Math.hypot(f.want.vx, f.want.vz), d = 0.6, nx = f.x + (f.want.vx / v) * d, nz = f.z + (f.want.vz / v) * d;
      const px = f.x - (f.want.vx / v) * d, pz = f.z - (f.want.vz / v) * d;
      const rise = Math.abs((town.stand(nx, nz) ?? terrain.height(nx, nz)) - (town.stand(px, pz) ?? terrain.height(px, pz)));
      // (Over a stride either way: on the flight when the ground rises 30 cm and more in it.)
      if (rise > 0.3) { onSteps++; fastest = Math.max(fastest, (v * rise) / (2 * d)); }
      else if (Math.abs(v - 1.3) < 1e-6) onLevel++;
    }
  }
  assert.ok(onSteps > 0 && onLevel > 0, `${onSteps} looks on steps, ${onLevel} on the level`);
  assert.ok(fastest < 0.6, `up or down the steps at ${fastest.toFixed(2)} m/s`);
});
