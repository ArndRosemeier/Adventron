/**
 * Troubles that grow into deeds (plan 4d, gate 3; src/people/goals.ts): someone dear taken becomes a goal of those who
 * love them, chosen by their nature (go after them, ask for help), carried out as a plan over what they believe (take
 * up arms, look where their takers were seen, free them), passed on (word brought home, a friend asked who stands by
 * them), noticed when nobody saw it (an empty bed), and given up when talked out of it. Nothing here is written for one
 * person: the same rules for the smith's house, the inn's, anyone's. Each test seeds its trouble (A2: the raids that
 * take people come with plan 5a).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { Society } from '../src/people/society';
import { Talks } from '../src/people/talk/talks';
import { concernsOf, type Troubled } from '../src/people/goals';
import type { InhabitantDef } from '../src/setting/contract';
import { SMALL } from './small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };
/** The open houses' people and one in three of the rest. */
const FOLK = classic.inhabitants!.filter((d, i) => d.home.building === 'smithy' || d.home.building === 'inn' || i % 3 === 0);
const [cx, cz] = town.plan.centre;
/** A goblin camp in the fields a few hundred metres out (as a place: `at:x,z`). */
const CAMP = { x: cx + 260, z: cz + 140 };
const CAMP_AT = `at:${CAMP.x.toFixed(2)},${CAMP.z.toFixed(2)}`;
const BOLD = { openness: 0.5, conscientiousness: 0.6, extraversion: 0.75, agreeableness: 0.2, neuroticism: 0.1 };
const CAUTIOUS = { openness: 0.4, conscientiousness: 0.6, extraversion: 0.35, agreeableness: 0.8, neuroticism: 0.9 };
const as = (id: string, traits: InhabitantDef['traits']) => FOLK.map((d) => (d.id === id ? { ...d, traits } : d));
const H = (h: number) => h * 60;
const logOf = (s: Society, id: string, from: number) => s.people.get(id).snapshot().log.filter((e) => e.t >= from);

/** The smith's house at ten in the morning, the smith of the given nature; he once saw goblins at the camp. */
function smithy(traits: InhabitantDef['traits'], seenCamp: boolean): Society {
  const s = new Society(1234, town, as('brannoc', traits), world, H(9));
  if (seenCamp) {
    s.community.record({ id: 'goblins seen', time: H(9), atoms: [{ predicate: 'foes_at', args: { foe: 'goblin', place: CAMP_AT } }], kind: 'foes', place: 'town:start' });
    s.community.witness('brannoc', 'goblins seen', { time: H(9) });
  }
  s.advance(H(10));
  return s;
}

test('someone dear taken before their eyes becomes their goal, and their nature decides which: the bold go, the cautious ask for help', () => {
  for (const [traits, goal] of [[BOLD, 'go_after:wenna'], [CAUTIOUS, 'seek_help:wenna']] as const) {
    const s = smithy(traits, false);
    assert.deepEqual(s.concerns('brannoc', s.now), [], 'no trouble, no goal');
    s.take('wenna', 'goblin', CAMP.x, CAMP.z, H(10));
    s.advance(H(10) + 5);
    const c = s.concerns('brannoc', s.now);
    assert.ok(c.some((x) => x.kind === 'taken' && x.key === 'wenna' && x.stake > 0.8), JSON.stringify(c));
    assert.equal(s.people.get('brannoc').now().aim, goal);
    // She is held where she was taken to, out of town, until someone frees her.
    assert.equal(s.whereabouts('wenna').view.place, CAMP_AT);
  }
});

test('knowing where their kind was seen, the bold take up arms, look there, find her and fight to free her; she goes home', () => {
  const s = smithy(BOLD, true);
  s.take('wenna', 'goblin', CAMP.x, CAMP.z, H(10));
  for (let t = H(10); t <= H(17); t += 30) s.advance(t);
  const did = logOf(s, 'brannoc', H(10)).filter((e) => e.aim === 'go_after:wenna').map((e) => `${e.what} ${e.activity ?? ''}`.trim());
  assert.deepEqual(did.slice(0, 4), ['plan', 'do arm', 'do search', 'do free'], did.join(', '));
  assert.ok(did.includes('achieved'), did.join(', '));
  assert.equal(s.captive('wenna'), null);
  // Both know she is free; she is on her way home or there.
  for (const id of ['brannoc', 'wenna']) assert.equal(s.community.belief(id, { predicate: 'taken', args: { who: 'wenna' } }, s.now)?.atom.polarity, false, id);
  assert.notEqual(s.whereabouts('wenna').view.place, CAMP_AT);
});

test('talked out of it, they drop the goal and go back to their day; a day later it may move them again', () => {
  const s = smithy(BOLD, true);
  s.take('wenna', 'goblin', CAMP.x, CAMP.z, H(10));
  s.advance(H(10) + 2);
  assert.equal(s.people.get('brannoc').now().aim, 'go_after:wenna');
  let t = H(10) + 2, held = false;
  // (Whether it holds is his nature and whom he hears it from: an old friend he trusts, tried until it does.)
  s.community.acquaint('brannoc', { other: 'tamsin', ties: ['friend'], liking: 0.7, trust: 0.95, familiarity: 0.9 }, t);
  for (let i = 0; i < 24 && !held; i++) held = s.dissuade('brannoc', 'wenna', 'tamsin', t += 1);
  assert.ok(held, 'someone talked him out of it');
  s.advance(t + 1);
  assert.notEqual(s.people.get('brannoc').now().source, 'aim');
  assert.ok(logOf(s, 'brannoc', H(10)).some((e) => e.what === 'dropped' && e.aim === 'go_after:wenna'));
  assert.equal(s.concerns('brannoc', t + 1).find((c) => c.kind === 'taken')?.data?.persuaded, true);
  assert.equal(s.concerns('brannoc', t + 1500).find((c) => c.kind === 'taken')?.data?.persuaded, false);
});

test('taken where nobody of theirs saw: an empty bed at night, and they go asking after him', () => {
  const s = new Society(1234, town, FOLK, world, H(9));
  s.advance(H(10));
  // The cook, from the inn's kitchen fire, while the innkeeper and the potboy are at the well.
  s.take('corwin', 'goblin', CAMP.x, CAMP.z, H(10));
  assert.equal(s.community.belief('tamsin', { predicate: 'taken', args: { who: 'corwin' } }, s.now), null);
  for (let t = H(10); t <= H(25.5); t += 60) s.advance(t);
  const looked = ['tamsin', 'aldo'].filter((id) => s.community.belief(id, { predicate: 'missing', args: { who: 'corwin' } }, s.now) && logOf(s, id, H(10)).some((e) => e.aim === 'look_for:corwin' && e.activity === 'ask'));
  assert.ok(looked.length >= 1, 'his house missed him and asked after him');
});

test('asked for help by someone dear to them, a friend stands by them: goes to them, then goes along', () => {
  const s = new Society(1234, town, FOLK, world, H(15));
  s.advance(H(16));
  s.take('corwin', 'goblin', CAMP.x, CAMP.z, H(16));
  // The innkeeper's plea, heard by those who come to her inn (her friends among them).
  s.community.record({ id: 'plea', time: H(16), atoms: [{ predicate: 'asked_help', args: { asker: 'tamsin', who: 'corwin', by: 'goblin' } }, { predicate: 'taken', args: { who: 'corwin', by: 'goblin' } }], kind: 'asked_help', place: 'inn' });
  const friends = ['bram', 'leofric', 'hale', 'finch'];
  for (const id of friends) { s.community.witness(id, 'plea', { sense: 'hearing', time: H(16) }); s.people.get(id).notice({ id: `plea:${id}`, kind: 'news', t: H(16) }); }
  for (let t = H(16); t <= H(19); t += 30) s.advance(t);
  const stood = friends.filter((id) => logOf(s, id, H(16)).some((e) => e.aim === 'stand_by:tamsin/corwin' && e.what === 'plan'));
  assert.ok(stood.length >= 1, 'someone stood by her');
  const went = stood.find((id) => logOf(s, id, H(16)).some((e) => e.aim === 'stand_by:tamsin/corwin' && e.activity === 'offer'));
  assert.ok(went, 'went to her house to offer');
});

test('concerns are read from beliefs alone, and the same for anyone: whom it touches and how dear they are', () => {
  const m = (over: Partial<Troubled>): Troubled => ({
    taken: [], asked: [], missing: [], home: 'home:1', care: () => 0, askedAbout: () => null, talkedOut: () => null, goneAfter: () => 0,
    dread: () => 0.5, broughtWord: () => false, askedRound: () => false, ...over,
  });
  const taken = [{ who: 'b', by: 'wolf', since: 0, home: 'home:2', others: 1 }];
  assert.deepEqual(concernsOf('a', m({ taken }), 10).map((c) => c.kind), [], 'a stranger\'s trouble is not theirs');
  assert.deepEqual(concernsOf('a', m({ taken, care: () => 0.9 }), 10).map((c) => c.kind).sort(), ['taken', 'word']);
  assert.deepEqual(concernsOf('a', m({ taken, care: () => 0.2 }), 10).map((c) => c.kind), ['word'], 'a neighbour brings word, no more');
  assert.deepEqual(concernsOf('b', m({ taken, care: () => 0.9 }), 10), [], 'the one taken has no goal about themselves');
  const asked = [{ asker: 'c', who: 'b', by: 'wolf', home: 'home:3' }];
  assert.deepEqual(concernsOf('a', m({ taken, asked, care: (o) => (o === 'c' ? 0.8 : 0) }), 10).map((c) => c.kind).sort(), ['asked']);
  const asked1 = concernsOf('a', m({ taken, care: () => 0.9, askedAbout: () => 0 }), 1440)[0];
  assert.equal(asked1.data?.asked, true);
  assert.ok(Number(asked1.data?.waited) > 0.4, 'waited half of two days');
});

test('a trouble under way ends the same advanced every few minutes, hourly, or saved and restored on the way', () => {
  const run = (step: number, saveAt: number | null) => {
    let s = smithy(BOLD, true);
    s.take('wenna', 'goblin', CAMP.x, CAMP.z, H(10));
    for (let t = H(10); t < H(13); ) {
      t = Math.min(H(13), t + step);
      s.advance(t);
      if (saveAt !== null && t === saveAt) s = new Society(1234, town, as('brannoc', BOLD), world, 0, JSON.parse(JSON.stringify(s.snapshot())));
    }
    return JSON.stringify(s.snapshot());
  };
  const hourly = run(60, null);
  assert.equal(run(7.5, null), hourly);
  assert.equal(run(60, H(11)), hourly);
});

test('the hero can offer to go after one taken: those who love them believe it, and wait on it', () => {
  const s = smithy(CAUTIOUS, false);
  s.take('wenna', 'goblin', CAMP.x, CAMP.z, H(10));
  s.advance(H(10) + 5);
  const h = new Talks(s, classic.talk!, 5).withHero('brannoc', s.now);
  const topic = h.topics(s.now).find((o) => o.deed?.kind === 'help' && o.deed.about === 'wenna');
  assert.ok(topic, h.topics(s.now).map((o) => o.label).join(' | '));
  assert.equal(h.choose(topic, s.now).moment, 'helpThanks');
  assert.ok(s.community.beliefs('brannoc', { predicate: 'going_after', args: { who: 'hero', about: 'wenna' } }, s.now).length);
});
