import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO, listFiles } from './guards.mjs';
import { checkCopied, checkNames, checkPaths, fingerprint, makeFingerprints, readFingerprints, scanned } from './cleanCut.mjs';

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cleancut-fx-'));
  for (const [f, src] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), src);
  }
  return root;
}

// ---- the tripwires themselves ----------------------------------------------------------------

test('clean cut: a MasterWorld NPC file, or an import of one, is reported', () => {
  const root = fixture({ 'src/vgm/director.ts': 'export const x = 1;\n', 'src/sim/townLife.ts': '', 'src/game/a.ts': "import { x } from '../vgm/director';\nimport { y } from '../talk/folk';\n" });
  const p = checkPaths(root, listFiles(root, 'src'));
  assert.ok(p.some((l) => l.startsWith('src/vgm/director.ts  is one of')));
  assert.ok(p.some((l) => l.startsWith('src/sim/townLife.ts  is one of')));
  assert.ok(p.some((l) => l.includes('imports src/vgm/director')));
  assert.ok(p.some((l) => l.includes('imports src/talk/folk')));
});

test('clean cut: tell-tale names are found in code and comments, look-alikes are not', () => {
  const root = fixture({ 'src/a.ts': '// The VGM decides.\nconst life = new TownLife();\nconst s = new SoundDirector();\nconst r = routines;\n' });
  const p = checkNames(root, ['src/a.ts']);
  assert.deepEqual(p.map((l) => l.split('  ')[0]), ['src/a.ts:1', 'src/a.ts:2', 'src/a.ts:4']);
});

test('clean cut: a file holding enough lines found only in MasterWorld NPC files is reported, a stray line is not', () => {
  const mw = fixture({
    'src/vgm/x.ts': 'const alpha = computeTheVeryFirstLongNameHere(1);\nconst beta = computeTheVerySecondLongNameHere(2);\nconst gamma = computeTheVeryThirdLongNameHere(3);\nimport { shared } from "./a-long-shared-module-name-here";\n',
    'src/world/y.ts': 'import { shared } from "./a-long-shared-module-name-here";\n',
  });
  const fp = makeFingerprints(mw, ['src/vgm/']);
  assert.equal(Object.keys(fp.lines).length, 3, 'a line other files share is no fingerprint');
  const prints = Object.fromEntries(Object.entries(fp.lines).map(([h, i]) => [h, fp.files[i]]));
  const root = fixture({
    'src/copy.ts': '  const alpha  =  computeTheVeryFirstLongNameHere(1);\nconst beta = computeTheVerySecondLongNameHere(2);\nconst gamma = computeTheVeryThirdLongNameHere(3);\n',
    'src/stray.ts': 'const alpha = computeTheVeryFirstLongNameHere(1);\n',
  });
  assert.deepEqual(checkCopied(root, ['src/copy.ts', 'src/stray.ts'], prints, 3).map((l) => l.split('  ')[0]), ['src/copy.ts']);
  assert.equal(fingerprint('short;'), null);
});

// ---- the repository ---------------------------------------------------------------------------

test('clean cut: Adventron holds no MasterWorld NPC file and imports none', () => {
  assert.deepEqual(checkPaths(REPO, scanned()), []);
});

test('clean cut: no MasterWorld NPC name appears in src or test', () => {
  assert.deepEqual(checkNames(REPO, scanned()), []);
});

test('clean cut: no file holds lines copied from MasterWorld NPC code', () => {
  const prints = readFingerprints();
  assert.ok(Object.keys(prints).length > 1000, 'the fingerprints are there');
  assert.deepEqual(checkCopied(REPO, scanned(), prints), []);
});
