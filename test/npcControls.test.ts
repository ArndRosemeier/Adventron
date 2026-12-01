import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Controls, along, wishOf } from '../src/game/controls';
import { walkOn } from '../src/world/townWays';

test('a person\'s mind steers their body through Controls as the hero\'s keys do: along a way at its pace, or standing', () => {
  for (const [dx, dz, pace] of [[1, 0, 1], [0, -1, 0.5], [Math.SQRT1_2, Math.SQRT1_2, 0.8]] as const) {
    const c = new Controls();
    c.steer(along(dx, dz, pace));
    const got = wishOf(c.move, 3), was = walkOn({ dx, dz }, 3 * pace);
    assert.ok(Math.abs(got.vx - was.vx) < 1e-12 && Math.abs(got.vz - was.vz) < 1e-12, `${dx},${dz}`);
  }
  const c = new Controls();
  c.halt(1.2);
  const still = wishOf(c.move, 3);
  assert.ok(Math.hypot(still.vx, still.vz) === 0);
});
