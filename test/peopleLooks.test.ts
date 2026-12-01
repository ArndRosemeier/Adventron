import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveSeed } from '@futuremagic/core';
import { AGE_TAGS, heldThings } from '@futuremagic/body';
import { ACTS, PersonBody, THINGS, actOf, bodyRig } from '../src/people/body';
import { inhabitants } from '../src/setting/classic/inhabitants';
import { lookOf, looks } from '../src/setting/classic/looks';
import { TRADES } from '../src/setting/classic/wardrobe';
import { classic } from '../src/setting/classic/index';
import { fitted, synthMotion } from './bodySynth';

const DT = 1 / 60;

test('everyone has a look: their own written one, else one drawn from their tags, the same every time', () => {
  for (const d of inhabitants) assert.ok(lookOf(d, 1), d.id);
  assert.equal(lookOf({ id: 'brannoc', tags: [] }, 1), looks.brannoc);
  const baker = (seed: number) => lookOf({ id: 'nobody', tags: ['baker', 'woman', 'old'] }, seed);
  assert.deepEqual(baker(5), baker(5));
  assert.equal(baker(5).sex, 'woman');
  assert.ok(baker(5).age >= 55);
  // Forty people of every trade: no two alike.
  const many = Array.from({ length: 40 }, (_, i) => lookOf({ id: `p${i}`, tags: [TRADES[i % TRADES.length]] }, deriveSeed(3, 'person', `p${i}`)));
  assert.equal(new Set(many.map((l) => JSON.stringify(l))).size, 40);
});

test('every trade the people of the land follow has clothes of its own in the wardrobe', () => {
  // (An elder's days of work are behind them: ordinary clothes.)
  for (const [id, t] of Object.entries(classic.cast!.trades)) if (!t.tags.every((g) => g in AGE_TAGS)) assert.ok(t.tags.some((g) => TRADES.includes(g)), `${id} (${t.tags.join(', ')}) has no wardrobe row`);
});

test('every thing an act holds is one the catalogue has, drawn by a model the arms know', () => {
  const arms = readFileSync(new URL('../src/render/hero/arms.ts', import.meta.url), 'utf8');
  const shapes = arms.slice(arms.indexOf('ARM_SHAPES'), arms.indexOf('};', arms.indexOf('ARM_SHAPES')));
  for (const id of heldThings(ACTS)) assert.ok(THINGS[id], `${id} is in no catalogue`);
  for (const t of Object.values(THINGS)) assert.match(shapes, new RegExp(`['\\s]${t.model.replace('.', '\\.')}'?:`), `no model ${t.model}`);
});

test('an activity with no act of its own is played as the one it is like, else standing about', () => {
  assert.equal(actOf('knead', 'stand').def, ACTS.bench.stand);
  assert.equal(actOf('wash', 'kneel').def, ACTS.scrub.kneel);
  assert.equal(actOf('juggle', 'stand').def, ACTS.idle.stand);
  assert.equal(actOf('juggle', 'sit').def, ACTS.idle.sit);
});

test('a thing carried to the work is in hand while at it, and not before or after', () => {
  const body = new PersonBody(synthMotion(), bodyRig(fitted()), { seed: 3 });
  const seen: (string | null)[] = [];
  for (let t = 0; t < 9; t += DT) {
    body.update(DT, { x: 0, y: 0, z: 0, yaw: 0, act: t > 0.5 && t < 6 ? { id: 'sweep', posture: 'stand', x: 0, y: 0, z: 0, yaw: 0 } : null });
    if (seen[seen.length - 1] !== body.holding) seen.push(body.holding);
  }
  assert.deepEqual(seen, [null, 'broom', null]);
  assert.equal(body.holdingLeft, null);
});
