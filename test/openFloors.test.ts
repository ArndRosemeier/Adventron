import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawnOf } from '../src/world/drawnGround';
import { startLand } from './startLand';

const { terrain } = startLand();
const town = terrain.town('town:start')!;

test('the ground as drawn never comes up through the floor of a building one walks into (the grown inn, the smithy)', () => {
  const ground = drawnOf(terrain);
  const open = town.plan.buildings.filter((b) => town.openHouse(b.id));
  assert.ok(open.some((b) => b.kind === 'inn') && open.some((b) => b.kind === 'smithy'));
  const ux = (a: number) => Math.cos(a), uz = (a: number) => Math.sin(a);
  for (const b of open) {
    let worst = -Infinity, at = '';
    // Every quarter metre over the floor, out to the inside of its walls.
    for (let u = -b.hu; u <= b.hu; u += 0.25) for (let v = -b.hv; v <= b.hv; v += 0.25) {
      const x = b.cx + ux(b.angle) * u + b.vx * v, z = b.cz + uz(b.angle) * u + b.vz * v;
      const over = ground.footing(x, z) - b.floorY;
      if (over > worst) { worst = over; at = `${u.toFixed(1)}, ${v.toFixed(1)}`; }
    }
    assert.ok(worst < -0.05, `${b.kind} #${b.id}: the ground is ${worst.toFixed(2)} m over its floor at (${at})`);
  }
});
