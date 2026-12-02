import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixtureBlocks, polyCentroid } from '@futuremagic/settlement';
import { startLand } from './startLand';
import { heroStart } from '../src/world/town';
import { townPlaces } from '../src/world/places';
import { classic } from '../src/setting/classic/index';

const { terrain } = startLand();
const plan = terrain.town('town:start')!.plan;
const first = townPlaces([{ id: 'town:start', plan }], classic.inhabitants!).find((p) => p.kind === 'home')!;

test('a new hero stands a few steps out from the market looking down an open road towards the first home, the well behind', () => {
  const s = heroStart(plan, first), [cx, cz] = polyCentroid(plan.market);
  const out = Math.hypot(s.x - cx, s.z - cz);
  assert.ok(out >= 6 && out <= 13, `${out.toFixed(1)} m from the market's middle`);
  const [lx, lz] = s.look!, l = Math.hypot(first.x - s.x, first.z - s.z);
  // Looking out, away from the middle, and more towards the first home than away from it.
  assert.ok(lx * (s.x - cx) + lz * (s.z - cz) > 0, 'looking out of the market');
  assert.ok(lx * (first.x - s.x) / l + lz * (first.z - s.z) / l > 0.5, 'looking towards the first home');
  // Nothing in town stands in the first 14 m ahead (W walks the hero down the road, not into the well).
  for (let d = 0; d <= 14; d += 0.5) {
    const x = s.x + lx * d, z = s.z + lz * d;
    assert.ok(!plan.fixtures.some((f) => fixtureBlocks(f, x, z, 0.4)), `something stands ${d} m ahead`);
  }
});

test('behind a new hero, where the camera stands, nothing in town is in the way', () => {
  const s = heroStart(plan, first), [lx, lz] = s.look!;
  for (let d = 1; d <= 5; d += 0.5) {
    const x = s.x - lx * d, z = s.z - lz * d;
    assert.ok(!plan.fixtures.some((f) => fixtureBlocks(f, x, z, 0.4)), `something stands ${d} m behind`);
  }
});
