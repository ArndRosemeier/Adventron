import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTown, pointInPoly } from '@futuremagic/settlement';
import { Herds } from '../src/sim/livestock';

const plan = planTown({ seed: 5, x: 0, z: 0, radius: 72, height: (x, z) => 30 + 2 * Math.sin(x / 70) + 1.5 * Math.cos(z / 50) });

test('cattle: every paddock has its herd; they graze, wander and keep inside the fence, the same for a seed', () => {
  assert.ok(plan.paddocks.length > 0);
  const a = new Herds(plan, 5), b = new Herds(plan, 5);
  assert.equal(a.animals.length, plan.paddocks.reduce((s, p) => s + p.animals, 0));
  let walked = 0;
  for (let i = 0; i < 3000; i++) {
    a.graze(0.1); b.graze(0.1);
    for (const g of a.animals) if (g.act === 'walk') walked++;
  }
  assert.ok(walked > 0, 'nobody walked');
  for (const g of a.animals) assert.ok(pointInPoly(plan.paddocks[g.paddock].poly, g.x, g.z), `beast ${g.id} out of its paddock`);
  assert.deepEqual(a.animals.map((g) => [g.x, g.z, g.act]), b.animals.map((g) => [g.x, g.z, g.act]));
});

test('cattle: a beast steps off from someone right up against it, and does not walk into them', () => {
  const h = new Herds(plan, 7), g = h.animals[0];
  const near = { x: g.x + 0.8, z: g.z };
  h.graze(0.1, near);
  assert.equal(g.act, 'walk');
  const d0 = Math.hypot(g.x - near.x, g.z - near.z);
  for (let i = 0; i < 40; i++) h.graze(0.1, near);
  assert.ok(Math.hypot(g.x - near.x, g.z - near.z) >= d0 - 0.05, 'it walked into them');
});
