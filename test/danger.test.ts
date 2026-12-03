/**
 * One scale of danger (setting/danger.ts): what people make of a camp is reckoned from the same numbers the fight's
 * foes are made of. Two foes of the hero's own level are a fight one comes through alone; three are too many for one;
 * five are death (the play-throughs of rounds 10 to 22).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classic } from '../src/setting/classic/index';
import { evenDanger, levelAlone } from '../src/setting/danger';
import { campRisk } from '../src/world/wilds';

const g = classic.growth;
const band = (posts: number[]) => ({ level: posts[posts.length - 1], alone: levelAlone(g, posts.reduce((a, l) => a + evenDanger(g, l), 0)) });

test('a camp is sized up on the fight\'s own scale: a leader and one, alone; with two more, company; a warren, death', () => {
  assert.ok(campRisk(band([2, 1]), 1) <= 0, 'a leader and one goblin: a few, for one alone');
  assert.equal(campRisk(band([2, 1, 1]), 1), 1, 'a leader and two: too many for one');
  assert.ok(campRisk(band([2, 1, 1, 1, 1]), 1) >= 2, 'a leader and four: death');
  assert.ok(campRisk(band([2, 1, 1]), 3) <= 0, 'grown, the three are a few');
});
