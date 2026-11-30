import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, rowsOf, shadersIn } from './shaders.mjs';

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shaders-fx-'));
  for (const [f, src] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), src);
  }
  return root;
}

test('shader registry: kinds and material builders are found, a kind\'s own material is not counted twice', () => {
  const root = fixture({
    'src/a.ts': "export const ROCK = defineKind('rock', ['position'], () => {\n  return new MeshStandardNodeMaterial();\n});\nexport function createMistMaterial() {\n  return new MeshBasicNodeMaterial();\n}\n// new FakeMaterial() in a comment\n",
  });
  assert.deepEqual(shadersIn(root, ['src/a.ts']).map((s) => s.name), ['rock', 'createMistMaterial()']);
});

test('shader registry: an unlisted shader and a stale row are reported', () => {
  const root = fixture({ 'src/a.ts': "export const ROCK = defineKind('rock', ['position'], () => m);\nexport const SKY = defineKind('sky', [], () => m);\n" });
  const reg = '| Shader |\n| --- |\n| `rock` | x |\n| `gone` | y |\n';
  const p = check(root, ['src/a.ts'], reg);
  assert.equal(p.length, 2);
  assert.match(p[0], /"sky", which .* does not list/);
  assert.match(p[1], /lists "gone", which the code no longer builds/);
  assert.deepEqual(rowsOf(reg), ['rock', 'gone']);
});

test('shader registry: every shader Adventron builds is in docs/SHADER_REGISTRY.md, and every row is still built', () => {
  assert.deepEqual(check(), []);
});
