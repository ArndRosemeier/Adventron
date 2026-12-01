import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseSeed } from '@futuremagic/core';
import { audit } from '@futuremagic/mind';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { Society, type SocietyWorld } from '../src/people/society';
import { Residents } from '../src/app/residents';
import { PeopleKeeper, packPeople, unpackPeople, PEOPLE_VERSION } from '../src/app/peopleSave';
import { pack } from '@futuremagic/core';
import { SMALL } from './small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
const FOLK = classic.inhabitants!.filter((d) => d.home.building === 'smithy' || d.home.building === 'inn');
const world: SocietyWorld = {
  rain: (_x, _z, t) => (t >= 600 && t < 690 ? 0.8 : 0),
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
};
const hash = (s: Society) => createHash('sha1').update(JSON.stringify(s.snapshot())).digest('hex');

test('saved, packed and squeezed, the town goes on as if it had never been put away', async () => {
  const end = 760;
  const alone = new Society(1234, town, FOLK, world, 0);
  alone.advance(end);
  const first = new Society(1234, town, FOLK, world, 0);
  first.advance(640);
  const bytes = await packPeople('g1', { [town.decision.id]: pack(first.snapshot({ share: true })) });
  // (The shared snapshot was packed at once: the town going on afterwards does not change what was saved.)
  first.advance(end);
  const back = await unpackPeople(bytes, 'g1');
  assert.ok(back);
  const restored = new Society(1234, town, FOLK, world, 0, back[town.decision.id]);
  assert.equal(restored.now, 640);
  restored.advance(end);
  assert.equal(hash(restored), hash(alone));
  assert.equal(hash(first), hash(alone));
  assert.deepEqual(audit(restored.community).problems, []);
  assert.ok(bytes.length < JSON.stringify(alone.snapshot()).length / 8, `${bytes.length} bytes`);
});

test('people saved for another game, by another version or broken are not taken up', async () => {
  const s = new Society(1234, town, FOLK, world, 0);
  const bytes = await packPeople('g1', { t: pack(s.snapshot({ share: true })) });
  assert.equal(await unpackPeople(bytes, 'other'), null);
  assert.equal(await unpackPeople(bytes.subarray(0, bytes.length >> 1), 'g1'), null);
  const old = new Uint8Array(await new Response(new Blob([pack({ v: PEOPLE_VERSION + 1, game: 'g1', towns: {} }) as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  assert.equal(await unpackPeople(old, 'g1'), null);
});

test('a town whose day stood still since the last write is not packed again', async () => {
  let snaps = 0;
  const s = new Society(1234, town, FOLK, world, 0);
  const kept = { get now() { return s.now; }, snapshot: () => { snaps++; return s.snapshot({ share: true }); } };
  const keeper = new PeopleKeeper('test', 'g1');
  // (No IndexedDB in node: not kept, but packed all the same.)
  await keeper.keepTowns([['a', kept], ['nobody', { now: null, snapshot: () => null }]]);
  await keeper.keepTowns([['a', kept]]);
  assert.equal(snaps, 1);
  s.advance(30);
  await keeper.keepTowns([['a', kept]]);
  assert.equal(snaps, 2);
});

test('residents take up their saved day, and hand it on unchanged while nobody looked', () => {
  const s = new Society(1234, town, FOLK, world, 0);
  s.advance(500);
  const saved = JSON.parse(JSON.stringify(s.snapshot()));
  const kept = new Residents(1234, town, FOLK, world, null, saved);
  assert.equal(kept.snapshot(), saved, 'not taken up: passed on as it was');
  assert.equal(kept.now, 500);
  assert.equal(kept.at(520).now, 520);
  s.advance(520);
  assert.equal(JSON.stringify(kept.snapshot()), JSON.stringify(s.snapshot()));
});
