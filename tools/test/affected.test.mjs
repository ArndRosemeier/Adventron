import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affected, readsOf } from './affected.mjs';

test('affected: docs and dev tools run nothing; a render-only file only the tests that reach it', async () => {
  const docs = await affected(['docs/CHECKS.md', 'tools/shot/shot.mjs', 'shots/x.png']);
  assert.deepEqual([docs.full, docs.tests, docs.sims], [false, [], []]);
  const jolt = await affected(['src/render/jolt.ts']);
  assert.equal(jolt.full, false);
  assert.ok(jolt.tests.includes('test/jolt.test.ts') && jolt.tests.length < 20 && !jolt.sims.length, jolt.tests.join());
});

test('affected: the land runs the world tests; a test file runs itself', async () => {
  const land = await affected(['src/world/terrain.ts']);
  assert.ok(land.tests.includes('test/terrain.test.ts') && land.tests.includes('test/water.test.ts'));
  const own = await affected(['test/jolt.test.ts']);
  assert.deepEqual(own.tests, ['test/jolt.test.ts']);
});

test('affected: what it cannot place runs everything', async () => {
  for (const f of ['vendor/assetgenerator', 'package-lock.json', '.github/workflows/ci.yml', 'public/props/cellar.fmpk', 'tools/test/run.mjs', 'Dockerfile']) {
    const r = await affected([f]);
    assert.equal(r.full, true, f);
    assert.ok(r.tests.length > 50, f);
  }
  assert.equal((await affected(null)).full, true);
});

test('affected: a test that reads source files depends on what it reads', async () => {
  assert.deepEqual(readsOf("readFileSync(new URL('../src/main.ts', import.meta.url))"), ['src/main.ts']);
  assert.deepEqual(readsOf('readdirSync(new URL(`../src/${d}/`, import.meta.url))'), ['src/']);
  assert.deepEqual(readsOf("import x from '../src/world/a'"), []);
  const sound = await affected(['src/app/soundDirector.ts']);
  assert.ok(sound.tests.includes('test/soundscape.test.ts'));
});
