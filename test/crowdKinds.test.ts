import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CROWD_KINDS, crowdClipFor, crowdFigureOf } from '../src/render/people/crowdKinds';
import { lookOf, looks } from '../src/setting/classic/looks';

test('a far figure is a kind baked for its dress, in the colours of its clothes, skin and hair', () => {
  const b = crowdFigureOf(looks.brannoc);
  const worn = (g: string) => looks.brannoc.wear.find((w) => w.garment === g)!.color;
  assert.equal(b.kind, 'man');
  assert.deepEqual(b.tints, [worn('med-tunic'), worn('med-hose'), worn('med-jerkin')]);
  assert.ok(b.show.includes('med-jerkin'));
  assert.equal(b.skin, looks.brannoc.skin);
  const w = crowdFigureOf(looks.wenna);
  assert.equal(w.kind, 'woman-dress');
  assert.equal(w.tints[0], looks.wenna.wear.find((x) => x.garment === 'medieval-dress')!.color);
  assert.ok(w.show.includes('hair-braid01'), 'her braid, as the kind keeps it');
});

test('everyone is drawn as a kind there is, showing only pieces that kind has, at most four hairstyles a kind', () => {
  const kinds = new Map(CROWD_KINDS.map((k) => [k.id, k]));
  for (const k of CROWD_KINDS) {
    assert.ok(k.options.filter((o) => o.startsWith('hair-')).length <= 4, k.id);
    assert.ok(k.tints.length <= 3, k.id);
  }
  for (let i = 0; i < 200; i++) {
    const c = crowdFigureOf(lookOf({ id: `p${i}`, tags: [i % 2 ? 'man' : 'woman'] }, i));
    const k = kinds.get(c.kind);
    assert.ok(k, c.kind);
    for (const s of c.show) assert.ok(k.options.includes(s), `${c.kind} shows ${s}`);
    assert.equal(c.tints.length, k.tints.length);
    for (const t of [...c.tints, c.skin, c.hair]) assert.match(t, /^#[0-9a-f]{6}$/i);
    assert.ok(c.girth > 0.7 && c.girth < 1.3);
  }
});

test('a figure walks at its pace (the clip quicker for the shorter), stands still, or sits', () => {
  assert.equal(crowdClipFor(0, 1.75, false).clip, 'idle');
  assert.equal(crowdClipFor(0.1, 1.75, true).clip, 'sit');
  const w = crowdClipFor(1.4, 1.75, false);
  assert.equal(w.clip, 'walk');
  assert.ok(Math.abs(w.speed - 1) < 1e-9);
  assert.ok(crowdClipFor(1.4, 1.5, false).speed > w.speed);
});
