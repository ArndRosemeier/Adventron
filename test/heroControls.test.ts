import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Controls, still } from '../src/game/controls';
import { Walker, WALK, type WalkWorld } from '../src/game/walker';

const flat: WalkWorld = { height: () => 0, rockSurface: () => null, waterLevel: () => null };

test('controls: what is steered moves the walker, a halt stops it', () => {
  const c = new Controls(), w = new Walker(flat);
  w.place(0, 0);
  c.steer({ ...still(0), forward: 1, walk: true });
  for (let i = 0; i < 120; i++) w.step(c.move, 1 / 60);
  assert.ok(w.pos.z < -2 && Math.abs(Math.hypot(w.vel.x, w.vel.z) - WALK.walk) < 0.05, `z ${w.pos.z}`);
  c.halt();
  for (let i = 0; i < 60; i++) w.step(c.move, 1 / 60);
  assert.ok(Math.hypot(w.vel.x, w.vel.z) < 0.01);
});

test('controls: deeds are taken once, oldest first', () => {
  const c = new Controls();
  c.ask({ kind: 'target' });
  c.ask({ kind: 'ability', id: 'strike' });
  assert.deepEqual(c.take(), [{ kind: 'target' }, { kind: 'ability', id: 'strike' }]);
  assert.deepEqual(c.take(), []);
});
