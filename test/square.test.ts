import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { offerSpots } from '@futuremagic/things';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { Society, type SocietyWorld } from '../src/people/society';
import { squareOf } from '../src/world/furnish';
import { SMALL } from './small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) };

test('the market and the well are things of the town, each spot one person\'s, the market\'s in small circles facing in', () => {
  const things = town.furnished().things, square = things.find({ area: squareOf(town.decision.id) });
  const market = square.find((t) => things.is(t, 'market'))!, well = square.find((t) => things.is(t, 'well'))!;
  assert.ok(market && well, 'a market and a well');
  // The circles: each spot has a neighbour of its own circle beside it (0.5 to 1.5 m off), and faces into its circle.
  const k = things.kindOf(market), spots = k.offers.flatMap((o) => offerSpots(k, o));
  assert.ok(spots.length >= 40 && spots.length <= 64, `${spots.length} spots`);
  for (const [i, s] of spots.entries()) {
    const others = spots.filter((_, j) => j !== i).map((o) => Math.hypot(o.x - s.x, o.z - s.z));
    assert.ok(Math.min(...others) > 0.5 && Math.min(...others) < 1.5, `spot ${i}: nearest ${Math.min(...others).toFixed(2)} m`);
  }
  // The first two of the first circle face each other.
  const [a, b] = spots, ya = a.yaw!, yb = b.yaw!;
  assert.ok(Math.abs(Math.cos(ya - yb) + 1) < 0.01, 'a pair face each other');
});

test('at the busiest hours of the market nobody stands on anybody, at the well or about the market, and few stand alone', () => {
  // Everyone of the start town from ten in the morning to half past one.
  const s = new Society(77, town, classic.inhabitants!, world, 600);
  const bad: string[] = [];
  let most = 0;
  for (let t = 615; t <= 810; t += 15) {
    s.advance(t);
    const here: { id: string; x: number; z: number }[] = [];
    for (const id of s.residents.keys()) {
      const w = s.whereabouts(id, t);
      if (w.walking || w.hidden || !/^spot:(well|market):/.test(w.view.place)) continue;
      for (const o of here) if (Math.hypot(o.x - w.x, o.z - w.z) < 0.45) bad.push(`${(t / 60).toFixed(2)}: ${o.id} and ${id}`);
      here.push({ id, x: w.x, z: w.z });
    }
    most = Math.max(most, here.length);
    // At the market in groups: few stand alone in a circle of their own, nobody there or on their way to it.
    const circles = new Map<string, number>();
    for (const id of s.residents.keys()) {
      const w = s.whereabouts(id, t), m = /^spot:market:[^|]+\|(\d+)\|/.exec(w.view.place);
      if (m) circles.set(m[1], (circles.get(m[1]) ?? 0) + 1);
    }
    const at = [...circles.values()].reduce((a, b) => a + b, 0), alone = [...circles.values()].filter((n) => n === 1).length;
    if (alone > Math.max(1, at / 3)) bad.push(`${(t / 60).toFixed(2)}: ${alone} of ${at} at the market alone`);
  }
  assert.ok(most >= 6, `${most} at the market and the well at once`);
  assert.deepEqual(bad, []);
});
