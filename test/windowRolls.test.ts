import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BuildingMat } from '@futuremagic/settlement';
import { windowRolls } from '../src/world/townMesh';

test('each street-side window gets one roll for its four corners, and windows differ; other faces keep their tint', () => {
  // Three quads: a window, a wall, another window (four corners each).
  const mat = [...Array(4).fill(BuildingMat.Glass), ...Array(4).fill(BuildingMat.Glass + 32 * 3), ...Array(4).fill(BuildingMat.Glass)];
  const position = mat.flatMap((_, i) => [Math.floor(i / 4) * 2.5 + (i % 2) * 0.8, 1 + (i % 4 >= 2 ? 1.2 : 0), 3]);
  const tint = windowRolls(mat, position, new Float32Array(mat.length * 3).fill(0.5));
  const red = (i: number) => tint[i * 3]!;
  for (const q of [0, 8]) for (let k = 1; k < 4; k++) assert.equal(red(q + k), red(q));
  assert.notEqual(red(0), red(8));
  for (let i = 4; i < 8; i++) assert.equal(red(i), 0.5, 'a pane seen from the room keeps its tint');
  for (const i of [0, 8]) assert.ok(red(i) >= 0 && red(i) < 1);
  assert.equal(tint[1], 0.5, 'only the red carries the roll');
});
