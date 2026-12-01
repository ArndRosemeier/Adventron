import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLand } from './startLand';
import { Walker, yawTowards, type WalkIntent, type WalkWorld } from '../src/game/walker';
import { toLocalOf, toWorldOf } from '../src/world/furnish';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
const [id, inn] = [...town.furnished().open].find(([, f]) => f.building.kind === 'inn' && f.plan.stairs.length)!;
const b = inn.building, plan = inn.plan, s = plan.stairs[0], up = plan.storeys[1];

// The hero's world as the game gives it (main.ts, app/settlements.ts): the land, the town's floors and walls by the feet's height.
const world: WalkWorld = {
  height: (x, z) => terrain.height(x, z),
  rockSurface: () => null,
  waterLevel: () => null,
  floor: (x, z, y) => town.stand(x, z, y),
  wall: (x, z, r, y) => town.solid(x, z, r, -1, y),
};
const go = (o: Partial<WalkIntent>): WalkIntent => ({ forward: 0, strafe: 0, heading: 0, walk: true, up: false, down: false, ...o });
const run = (w: Walker, i: WalkIntent, s: number) => { for (let t = 0; t < s; t += 1 / 60) w.step(i, 1 / 60); };
/** The world's way along (da, db) in the building's frame, as a facing. */
const facing = (da: number, db: number) => {
  const [x0, z0] = toWorldOf(b, 0, 0), [x1, z1] = toWorldOf(b, da, db);
  return yawTowards(x1 - x0, z1 - z0);
};

test(`the inn's stairs are walked up to the rooms over the taproom and down again, not through`, () => {
  assert.ok(id >= 0 && plan.storeys.length > 1);
  // At the foot of the flight, facing up it: up the steps onto the boards of the storey above.
  const w = new Walker(world);
  const [fx, fz] = toWorldOf(b, s.a - s.da * 0.5, s.b - s.db * 0.5);
  w.place(fx, fz, b.floorY + plan.storeys[0].y);
  assert.ok(Math.abs(w.pos.y - (b.floorY + plan.storeys[0].y)) < 0.05, `on the taproom's floor: ${w.pos.y - b.floorY}`);
  const upYaw = facing(s.da, s.db);
  w.yaw = upYaw;
  let top = 0;
  for (let t = 0; t < 6; t += 1 / 60) { w.step(go({ forward: 1, heading: upYaw }), 1 / 60); top = Math.max(top, w.pos.y - b.floorY); }
  assert.ok(Math.abs(w.pos.y - (b.floorY + up.y)) < 0.05, `upstairs: feet ${(w.pos.y - b.floorY).toFixed(2)} m over the floor, the storey's at ${up.y.toFixed(2)}`);
  const [ua, ub] = toLocalOf(b, w.pos.x, w.pos.z);
  assert.ok((ub - s.b) * s.db + (ua - s.a) * s.da > s.steps * s.tread, 'off the top step');
  // Upstairs the walls of that storey hold it in (it walks into the room, and stops at its far wall).
  run(w, go({ forward: 1, heading: upYaw }), 8);
  const [ea, eb] = toLocalOf(b, w.pos.x, w.pos.z);
  assert.ok(ea > up.a0 && ea < up.a1 && eb > up.b0 && eb < up.b1, 'still inside upstairs');
  assert.ok(Math.abs(w.pos.y - (b.floorY + up.y)) < 0.05, 'on the upper floor');
  // And back down the way it came.
  const downYaw = facing(-s.da, -s.db);
  const [ta, tb] = [s.a + s.da * (s.steps * s.tread + 0.5), s.b + s.db * (s.steps * s.tread + 0.5)];
  w.place(...toWorldOf(b, ta, tb), b.floorY + up.y);
  run(w, go({ forward: 1, heading: downYaw }), 7);
  assert.ok(Math.abs(w.pos.y - (b.floorY + plan.storeys[0].y)) < 0.05, `down again: ${(w.pos.y - b.floorY).toFixed(2)}`);
  assert.ok(w.fell < 0.6, `walked down, not fallen (${w.fell.toFixed(2)} m)`);
});

test(`the inn's stairs are a block from the side, not walked through on the taproom's floor`, () => {
  // Beside the upper half of the flight, walking across it: stopped at its side.
  const w = new Walker(world);
  const along = s.steps * s.tread * 0.75, side = -Math.sign(s.a) || 1;
  const across = (a: number) => toWorldOf(b, s.a + s.da * along + Math.abs(s.db) * a, s.b + s.db * along + Math.abs(s.da) * a);
  // (Turned so that "across" runs from the room's side of the flight towards the wall it stands by.)
  const [sx, sz] = across(side * (s.w / 2 + 1.2));
  w.place(sx, sz, b.floorY + plan.storeys[0].y);
  const into = facing(-side * Math.abs(s.db), -side * Math.abs(s.da));
  run(w, go({ forward: 1, heading: into }), 4);
  const [a] = toLocalOf(b, w.pos.x, w.pos.z), [ab] = [s.a + side * (s.w / 2)];
  assert.ok(side * (a - ab) > 0.2, `stopped beside the flight (${(a - s.a).toFixed(2)} m off its middle)`);
  assert.ok(w.pos.y - b.floorY < 0.5, 'still on the floor');
});
