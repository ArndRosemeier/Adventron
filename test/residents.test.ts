import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { Residents, type ResidentBody } from '../src/app/residents';
import { SMALL } from './small';
import { PeopleNear } from '../src/app/peopleNear';
import { castOf } from '../src/people/cast';
import { homeBuilding } from '../src/world/places';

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

test('every settlement has its people: the start town, each village and each farmstead', () => {
  for (const t of terrain.towns) {
    const folk = castOf(1234, { id: t.decision.id, plan: t.plan }, classic);
    assert.ok(folk.length > 0, `nobody lives in ${t.decision.id}`);
    for (const d of folk) assert.ok(d.home.town === t.decision.id && homeBuilding(t.plan, d.home), `${d.id} has no home in ${t.decision.id}`);
  }
});

test('a far village costs nothing; coming near, its day is brought on a little each frame to the day it had all along', () => {
  const village = terrain.towns.filter((t) => t.decision.id.startsWith('village:')).sort((a, b) => a.plan.buildings.length - b.plan.buildings.length)[0];
  const shown = new Set<string>();
  const bodies = { add: (id: string) => void shown.add(id), frame: () => {}, remove: (id: string) => void shown.delete(id) };
  // A clock a millisecond on each time it is read: a few game minutes a frame.
  let ms = 0;
  const near = new PeopleNear(1234, [village], classic, world, bodies, () => ms++);
  const [cx, cz] = village.plan.centre, rate = 24 / 60, t = 7 * 60;
  const far = { x: cx + 5000, y: 0, z: cz }, there = { x: cx, y: 0, z: cz };
  near.update(0.016, t, rate, far);
  assert.equal(near.societyOf(village), null, 'nothing worked out far off');
  assert.equal(near.nearest, null);
  // The hero comes: frame by frame the day is brought on, nobody shown till it is there.
  let frames = 0;
  while (!near.societyOf(village) && frames < 1000) { near.update(0.016, t, rate, there); frames++; if (!near.societyOf(village)) assert.equal(shown.size, 0); }
  assert.ok(frames > 3 && frames < 1000, `${frames} frames`);
  assert.ok(shown.size > 0, 'its people are shown once their day is there');
  // The same day as worked out at once from the day's start.
  const s = near.societyOf(village)!, all = new Residents(1234, village, castOf(1234, { id: village.decision.id, plan: village.plan }, classic), world).at(t);
  assert.ok(s.residents.size > 0);
  for (const id of s.residents.keys()) {
    const a = s.whereabouts(id, t), b = all.whereabouts(id, t);
    assert.deepEqual([a.activity, a.walking, a.x.toFixed(3), a.z.toFixed(3)], [b.activity, b.walking, b.x.toFixed(3), b.z.toFixed(3)], id);
  }
  // The hero leaves: the bodies go, the day stops being worked out.
  near.update(0.016, t + 1, rate, far);
  assert.equal(near.societyOf(village), null);
  assert.equal(shown.size, 0);
});

test('a village saved and taken up again goes on from where it was: nothing it knew is lost', () => {
  const village = terrain.towns.filter((t) => t.decision.id.startsWith('village:')).sort((a, b) => a.plan.buildings.length - b.plan.buildings.length)[0];
  const folk = castOf(1234, { id: village.decision.id, plan: village.plan }, classic), id = village.decision.id;
  const before = new Residents(1234, village, folk, world);
  before.at(300);
  const saved = JSON.parse(JSON.stringify(before.snapshot()));
  const nobody = { add: () => {}, frame: () => {}, remove: () => {} };
  const near = new PeopleNear(1234, [village], classic, world, nobody, () => 0, { [id]: saved });
  // Not met yet this time: handed on as it was saved.
  assert.deepEqual([...near.keptTowns()].map(([k, r]) => [k, r.now]), [[id, 300]]);
  // Back later: the same day as never put away.
  const t = 300 + 120;
  const [cx, cz] = village.plan.centre;
  let ms = 0;
  const later = new PeopleNear(1234, [village], classic, world, nobody, () => ms++, { [id]: saved });
  let frames = 0;
  // (Coming near, not yet among them: nobody sees a stranger.)
  const coming = { x: cx + 350, y: 0, z: cz };
  while (!later.societyOf(village) && frames < 20000) { later.update(0.016, t, 0.4, coming); frames++; }
  const s = later.societyOf(village)!;
  const all = new Residents(1234, village, folk, world).at(t);
  assert.ok(JSON.stringify(s.snapshot()) === JSON.stringify(all.snapshot()), 'the same day as never put away');
  assert.equal([...later.keptTowns()][0][1].now, t);
});
