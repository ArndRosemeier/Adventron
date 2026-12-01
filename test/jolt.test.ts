import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three/webgpu';
import { JOLT_TIME, Jolt, joltAt, joltOf, joltRoot } from '../src/render/jolt';

test('jolt: up at once, strongest early, gone by its end', () => {
  assert.equal(joltAt(0), 0);
  assert.equal(joltAt(-1), 0);
  assert.ok(joltAt(0.07) > 0.99 && joltAt(0.07) <= 1);
  assert.ok(joltAt(0.03) > 0.5, 'shows within two frames');
  assert.ok(joltAt(0.3) < 0.2);
  assert.equal(joltAt(JOLT_TIME), 0);
  assert.ok(joltOf('crit') > joltOf('hit') && joltOf('hit') > joltOf('block'));
});

test('jolt: a struck body is pushed and tipped away from the blow, then stands as before', () => {
  const j = new Jolt();
  const o = new Group();
  j.hit(3, 0);
  j.step(0.07);
  joltRoot(o, j, 0.1, 0.2);
  assert.ok(o.position.x > 0.09 && Math.abs(o.position.z) < 1e-9, 'pushed along the blow');
  // Tipped away: its up leans along +x.
  const up = o.up.clone().applyQuaternion(o.quaternion);
  assert.ok(up.x > 0.15, `leans away: ${up.x}`);
  j.step(JOLT_TIME);
  const still = new Group();
  joltRoot(still, j, 0.1, 0.2);
  assert.equal(still.position.x, 0);
});
