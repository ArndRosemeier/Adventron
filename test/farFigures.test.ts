import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FarFigures, figureColours } from '../src/render/people/farFigures';
import { lookOf, looks } from '../src/setting/classic/looks';

test('a far figure wears the colours of its clothes: coat over the body, hose or the gown below, skin and hair', () => {
  const b = figureColours(looks.brannoc);
  const worn = (g: string) => looks.brannoc.wear.find((w) => w.garment === g)!.color;
  assert.equal(b.coat, worn('med-jerkin'));
  assert.equal(b.legs, worn('med-hose'));
  assert.equal(b.head, looks.brannoc.skin);
  const w = figureColours(looks.wenna);
  assert.equal(w.legs, w.coat, 'a dress is one colour to the feet');
  for (let i = 0; i < 30; i++) for (const c of Object.values(figureColours(lookOf({ id: `p${i}`, tags: [] }, i)))) assert.match(c, /^#[0-9a-f]{6}$/i);
});

test('figures grow into view, shrink out of it when no longer shown, and their places are freed', () => {
  const f = new FarFigures(), look = looks.brannoc;
  f.standFigure('a', look, 100, 2, 50, 0);
  f.placeFigures(0.1, 0, 0);
  assert.equal(f.count, 1);
  for (let i = 0; i < 10; i++) { f.standFigure('a', look, 100, 2, 50, 0); f.placeFigures(0.1, 0, 0); }
  const legs = f.group.children[0] as unknown as { count: number };
  assert.equal(legs.count, 1);
  // Not shown: shrinks over a moment, then gone.
  f.placeFigures(0.1, 0, 0);
  assert.equal(f.count, 1);
  for (let i = 0; i < 10; i++) f.placeFigures(0.1, 0, 0);
  assert.equal(f.count, 0);
  f.standFigure('b', look, 0, 0, 0, 0, true);
  f.dropFigure('b');
  assert.equal(f.count, 0);
});
