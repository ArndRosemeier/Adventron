import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bridges, bridgesOn } from '../src/world/bridges';
import { emptyWater, type Hydrology, type WaterHere } from '../src/world/hydro';
import { Ground } from '../src/world/ground';

/** A brook 3 m wide running along +x through z = 0, its water at 0 m, and a track over it at x = 0. */
const brook = {
  brookAt(x: number, z: number, out: WaterHere): WaterHere {
    return Object.assign(out, emptyWater(), { river: true, brook: true, dist: Math.abs(z), half: 1.5, level: 0, depth: 0.5, fx: 1, fz: 0, cx: x, cz: 0, valley: 20 });
  },
  riverAt(_x: number, _z: number, out: WaterHere): WaterHere { return Object.assign(out, emptyWater()); },
} as unknown as Hydrology;
const across: number[] = [];
for (let k = -30; k <= 30; k += 6) across.push(0, 1, k);
const bridges = new Bridges(bridgesOn({ kind: 'road', id: 'x', way: 'track', from: 'a', to: 'b', pts: across }, brook, 0, 0, Infinity, () => true));

test('the ground: in the brook one wades, on its bridge one walks dry, on the bank too; open water is the land\'s', () => {
  const ground = new Ground({ hydro: brook, bridges, waterDepth: (_x, z) => (z > 100 ? 2 : 0) });
  assert.ok(ground.wading(20, 0), 'in the brook');
  assert.ok(ground.wading(20, 2, 1) && !ground.wading(20, 2), 'beside it: only within the margin asked');
  assert.ok(!ground.wading(20, 4), 'on the bank');
  assert.ok(!ground.wading(0, 0), 'on the bridge');
  assert.ok(ground.deck(0, 0) !== null && ground.deck(20, 0) === null, 'the deck is a floor over the water, and only there');
  assert.equal(ground.depth(0, 200), 2);
  assert.equal(ground.depth(0, 4), 0);
});
