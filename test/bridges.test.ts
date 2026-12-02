import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distToPoly, pointInPoly, polyBounds } from '@futuremagic/settlement';
import { startLand } from './startLand';
import { Bridges, bridgesOn, crossedWater, deckY } from '../src/world/bridges';
import { emptyWater, type Hydrology, type WaterHere } from '../src/world/hydro';
import type { RoadSite } from '../src/world/layout';

/** A brook 3 m wide running along +x through z = 0, its water at 0 m. */
const brookAlongX = {
  brookAt(_x: number, z: number, out: WaterHere): WaterHere {
    Object.assign(out, emptyWater(), { river: true, brook: true, dist: Math.abs(z), half: 1.5, level: 0, depth: 0.5, fx: 1, fz: 0, cx: _x, cz: 0, valley: 20 });
    return out;
  },
  riverAt(_x: number, _z: number, out: WaterHere): WaterHere { return Object.assign(out, emptyWater()); },
} as unknown as Hydrology;

const road = (id: string, pts: number[]): RoadSite => ({ kind: 'road', id, way: 'track', from: 'a', to: 'b', pts });

test('a way across a brook has a bridge one walks on and the parapets one walks into; a way along it has none', () => {
  const across: number[] = [], along: number[] = [];
  for (let k = -30; k <= 30; k += 6) { across.push(0, 1, k); along.push(k, 1, 1); }
  const list = bridgesOn(road('x', across), brookAlongX, 0, 0, Infinity, () => true);
  assert.equal(list.length, 1);
  const b = list[0], bridges = new Bridges(list);
  const over = bridges.deckTop(0, 0);
  assert.ok(over !== null && over > 0.5, `the deck over the water stands clear of it (${over})`);
  assert.ok(Math.abs(deckY(b, 0) - 1) < 0.2 && Math.abs(deckY(b, 1) - 1) < 0.2, 'its ends meet the road');
  assert.equal(bridges.deckTop(b.half + 1, 0), null, 'beside it is the water');
  assert.equal(bridges.deckTop(0, 0, over - 2), null, 'under it is not on it');
  assert.ok(bridges.sideAt(b.half - 0.2, 0, 0.3, over), 'its parapet stops a walker on the deck');
  assert.ok(!bridges.sideAt(0, 0, 0.3, over), 'the middle of the deck is clear');
  assert.equal(bridgesOn(road('y', along), brookAlongX, 0, 0, Infinity, () => true).length, 0);
});

test('every settlement by running water has a bridge over it, and every bridge is a floor over its water', () => {
  const { terrain: t } = startLand();
  const w = emptyWater();
  for (const town of t.towns) {
    const edge = town.plan.farmEdge, [x0, z0, x1, z1] = polyBounds(edge);
    const by = (x: number, z: number) => pointInPoly(edge, x, z) || distToPoly(edge, x, z) < 40;
    let wet = false;
    for (let x = x0 - 40; x <= x1 + 40 && !wet; x += 8) for (let z = z0 - 40; z <= z1 + 40 && !wet; z += 8) wet = by(x, z) && crossedWater(t.hydro, x, z, w).river;
    if (wet) assert.ok(t.bridges.list.some((b) => by(b.x, b.z)), `${town.decision.id} lies by water and has a bridge`);
  }
  assert.ok(t.bridges.list.length > 0);
  for (const b of t.bridges.list) {
    const top = t.bridges.deckTop(b.x, b.z);
    assert.ok(top !== null && top > b.level, `${b.id}: its deck stands over the water`);
    const town = t.towns.find((q) => q.near(b.x, b.z, 0));
    if (town) assert.equal(town.stand(b.x, b.z), top, `${b.id}: the town's people stand on its deck`);
  }
});
