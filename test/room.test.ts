import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomFrom } from '../src/people/body/room';

test('two standing in one another step apart, each half the way; the hero is given room; one on another floor is not', () => {
  const a = { x: 0, y: 0, z: 0 };
  const half = roomFrom(a, [{ x: 0.3, y: 0, z: 0, room: 0.75, share: 0.5 }], 0);
  assert.ok(Math.abs(half.x + 0.225) < 1e-9 && Math.abs(half.z) < 1e-9, JSON.stringify(half));
  const hero = roomFrom(a, [{ x: 0, y: 0, z: 0.5, room: 1.2, share: 1 }], 0);
  assert.ok(Math.abs(hero.z + 0.7) < 1e-9, JSON.stringify(hero));
  const on = roomFrom(a, [{ x: 0, y: 0, z: 0, room: 0.75, share: 1 }], Math.PI / 2);
  assert.ok(Math.abs(on.z - 0.75) < 1e-9, JSON.stringify(on));
  assert.deepEqual(roomFrom(a, [{ x: 0.2, y: 3, z: 0, room: 0.75, share: 1 }, { x: 2, y: 0, z: 0, room: 0.75, share: 1 }], 0), { x: 0, z: 0 });
});
