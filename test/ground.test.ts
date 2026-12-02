import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bridges, bridgesOn } from '../src/world/bridges';
import { emptyWater, type Hydrology, type WaterHere } from '../src/world/hydro';
import { Ground } from '../src/world/ground';
import { classic } from '../src/setting/classic/index';
import { OpenGround, type Land } from '../src/sim/wild';
import { Den, type Quarry } from '../src/sim/creatures';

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
  assert.equal(ground.swimDepth(0, 200), 2);
  assert.equal(ground.swimDepth(0, 4), 0);
  assert.equal(ground.swimDepth(20, 0), 0.5, 'the brook is water too');
  assert.ok(ground.underfoot(20, 0) > 0 && ground.underfoot(0, 0) === 0, 'one stands in it, but not on its bridge');
});

test('the wild on the ground: a wolf after the hero over the brook takes the bridge in its stride and never stands in the water', () => {
  const ground = new Ground({ hydro: brook, bridges, waterDepth: () => 0 });
  const bank = (_x: number, z: number) => (Math.abs(z) < 1.5 ? 0.5 : 1);
  const land: Land = { height: (x, z) => ground.standOn(x, z, bank), underfoot: (x, z) => ground.underfoot(x, z) };
  const den = new Den(new OpenGround(land, [{ x: 0, z: -12, r: 0.01 }]), [{ creature: 'wolf', room: 0 }], classic.creatures, 7), c = den.creatures[0];
  c.x = 0; c.z = -12;
  const q: Quarry = { x: 0, y: 1, z: 12, noise: 1, light: 0, alive: true, guard: { defence: 20, armour: 1, open: false } };
  den.wound(c, { damage: 0, outcome: 'miss' }, q);
  let hopped = false;
  for (let i = 0; i < 150 && c.z < 8; i++) {
    den.step(0.1, q);
    hopped ||= !!c.hop;
    assert.ok(land.underfoot(c.x, c.z) === 0 || c.hop, `never in the water (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`);
  }
  assert.ok(c.z >= 8, `over the brook (z ${c.z.toFixed(1)})`);
  assert.ok(!hopped, 'over the deck, no leap');
});
