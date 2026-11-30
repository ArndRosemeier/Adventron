import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Community, audit } from '@futuremagic/mind';
import { perceivers, sightReach, type SenseWorld } from '../src/people/senses';
import { PEOPLE_SCHEMA } from '../src/people/schema';
import { inhabitants } from '../src/setting/classic/inhabitants';

// A wall along x = 10 from z = -5 to 5: the eye does not pass it.
const walled: SenseWorld = {
  light: 1,
  clear: (ax, az, bx, bz) => {
    if ((ax - 10) * (bx - 10) >= 0) return true;
    const t = (10 - ax) / (bx - ax), z = az + (bz - az) * t;
    return Math.abs(z) > 5;
  },
};
const at = (id: string, x: number, z: number, asleep = false) => ({ id, x, y: 0, z, asleep });

test('senses: seen within reach past no wall, heard through one, nothing from far off', () => {
  const fight = { x: 15, y: 0, z: 0, loud: 60, size: 3 };
  const got = perceivers([at('near', 14, 2), at('behind', 5, 0), at('far', -150, 0), at('round', 5, 14)], fight, walled);
  const by = Object.fromEntries(got.map((p) => [p.holder, p]));
  assert.equal(by.near.sense, 'sight');
  assert.equal(by.behind.sense, 'hearing', 'the wall hides it, its noise comes through');
  assert.equal(by.round.sense, 'sight', 'round the end of the wall');
  assert.equal(by.far, undefined);
});

test('senses: the dark shortens sight; a sleeper sees nothing and wakes only to a loud sound near', () => {
  assert.ok(sightReach(0) < sightReach(0.3) && sightReach(0.3) < sightReach(1));
  const night: SenseWorld = { ...walled, light: 0 };
  assert.equal(perceivers([at('a', 0, 30)], { x: 0, y: 0, z: 0 }, night).length, 0, 'a quiet figure 30 m off in the dark');
  assert.equal(perceivers([at('a', 0, 30)], { x: 0, y: 0, z: 0 }, walled).length, 1, 'by day it is seen');
  assert.equal(perceivers([at('s', 0, 1, true)], { x: 0, y: 0, z: 0, loud: 0 }, walled).length, 0);
  assert.equal(perceivers([at('s', 0, 30, true)], { x: 0, y: 0, z: 0, loud: 60 }, walled).length, 0, 'a fight 30 m off does not wake her');
  assert.equal(perceivers([at('s', 0, 10, true)], { x: 0, y: 0, z: 0, loud: 60 }, walled)[0]?.sense, 'hearing', 'one 10 m off does');
});

test('nobody knows what they could not perceive: the daughter learns of the fight only when her father tells her', () => {
  const town = new Community({ seed: 7, schema: PEOPLE_SCHEMA });
  for (const p of inhabitants) town.addPerson({ id: p.id, traits: p.traits, acquaintances: p.knows.map((k) => ({ ...k, ties: [...k.ties] })) });
  // Wolves fight the hero in the lane behind the smithy; the smith is at his anvil, his daughter at the market.
  town.record({ id: 'h1', time: 600, kind: 'fight', place: 'lane', atoms: [{ predicate: 'fight_at', args: { who: 'hero', foe: 'wolf', place: 'lane' } }] });
  for (const p of perceivers([at('brannoc', 14, 2), at('wenna', -150, 0)], { x: 15, y: 0, z: 0, loud: 60, size: 3 }, walled)) {
    town.witness(p.holder, 'h1', { sense: p.sense, clarity: p.clarity, time: 600 });
  }
  const q = { predicate: 'fight_at', args: { who: 'hero' } };
  assert.ok(town.belief('brannoc', q, 605)?.firstHand, 'he saw it');
  assert.equal(town.belief('wenna', q, 700), null, 'she was not there');
  assert.ok((town.affect('brannoc', 605).feelings ?? []).some((f) => f.kind === 'fear'), 'and it frightened him');
  town.meet({ a: 'brannoc', b: 'wenna', time: 720, minutes: 25, place: 'smithy' });
  const told = town.belief('wenna', q, 730);
  assert.ok(told && !told.firstHand && told.evidence[0].source.kind === 'told', 'at supper he tells her');
  assert.deepEqual(audit(town).problems, []);
});
