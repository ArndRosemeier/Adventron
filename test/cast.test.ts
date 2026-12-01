import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TownBuilding, TownPlan } from '@futuremagic/settlement';
import { classic } from '../src/setting/classic/index';
import { deriveSeed } from '@futuremagic/core';
import { lookOf, looks, type PersonLook } from '../src/setting/classic/looks';
import { castOf, temperOf } from '../src/people/cast';
import { DAYS } from '../src/people/day';
import { homeBuilding } from '../src/world/places';
import type { InhabitantDef } from '../src/setting/contract';

const hand = classic.inhabitants!;
/** The inn's household is written with the inn (plan 3b); the others may already know them by name. */
const INN = new Set(['tamsin', 'corwin', 'aldo']);

/** A plan with the buildings a start town and a village have (settle survey of several seeds), on a grid of doors. */
function planOf(kinds: readonly (readonly [string, string, number, number])[]): TownPlan {
  const buildings: TownBuilding[] = [];
  for (const [kind, trade, count, household] of kinds) for (let i = 0; i < count; i++) {
    const id = buildings.length;
    buildings.push({ id, kind, trade, household, door: [(id % 8) * 14, Math.floor(id / 8) * 14, 0] } as unknown as TownBuilding);
  }
  return { buildings } as unknown as TownPlan;
}
const TOWN = planOf([
  ['house', '', 25, 4], ['cottage', '', 8, 3], ['temple', 'keeper', 1, 2], ['hall', 'reeve', 1, 2], ['hall', 'harbourmaster', 1, 2], ['bakery', 'baker', 1, 4],
  ['inn', 'innkeeper', 1, 4], ['smithy', 'smith', 1, 2], ['stable', 'carter', 1, 3], ['workshop', 'warehouse', 3, 3], ['workshop', 'fisher', 1, 4],
  ['workshop', 'herbalist', 1, 2], ['workshop', 'weaver', 1, 3], ['workshop', 'cobbler', 1, 3], ['workshop', 'carpenter', 1, 3], ['workshop', 'cooper', 1, 3],
  ['workshop', 'potter', 1, 3], ['farmhouse', 'farmer', 3, 5], ['barn', '', 3, 0], ['stable', '', 3, 0],
]);
const VILLAGE = planOf([['house', '', 10, 4], ['cottage', '', 4, 3], ['temple', 'keeper', 1, 2], ['inn', 'innkeeper', 1, 4], ['smithy', 'smith', 1, 3], ['workshop', 'weaver', 1, 3], ['mill', 'miller', 1, 4], ['farmhouse', 'farmer', 2, 5]]);
const SEED = 1234;
/** A look is told apart by what one sees across a street: at least three of these differ for every pair. */
const seen = (l: PersonLook) => {
  const outer = l.wear.filter((w) => !['briefs', 'bra'].includes(w.garment));
  return [l.sex, Math.round(l.age / 10), l.hair ?? 'bald', l.hairColor, l.beard, l.skin, `${outer[0]?.garment}:${outer[0]?.color}`, outer.slice(1).map((w) => w.color).join(), Math.round(l.height / 0.05), Math.round(l.weight * 4)];
};
const alike = (people: readonly InhabitantDef[], lookFor: (d: InhabitantDef) => PersonLook): string[] => {
  const s = people.map((d) => seen(lookFor(d)));
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) if (s[i].filter((x, k) => x !== s[j][k]).length < 3) out.push(`${people[i].id} ~ ${people[j].id}`);
  return out;
};
const start = castOf(SEED, { id: 'town:start', plan: TOWN }, classic);
const village = castOf(SEED, { id: 'village:0', plan: VILLAGE }, classic);

/** Lines a person may speak: their sayings, topics' reasons and lines by moment. */
const lines = (d: InhabitantDef) => [...(d.voice?.sayings ?? []), ...(d.voice?.topics.flatMap((t) => [t.name, ...t.why]) ?? []), ...Object.values(d.voice?.says ?? {}).flat()];
/** Words that would step out of the world (A4, A7). */
const OUT_OF_WORLD = /\b(level|levels|quest|quests|player|game|xp|experience points|hit points|hp|mana|npc|respawn|spawn|inventory|cooldown|loot|save|reload|menu|click|stats?)\b/i;

test('the start town has 40 to 60 hand-made people, each a home, a day, a voice and a look of their own', () => {
  const all = hand.length + [...INN].filter((id) => !hand.some((d) => d.id === id)).length;
  assert.ok(all >= 40 && all <= 60, `${all} hand-made people with the inn's`);
  for (const d of hand) {
    assert.match(d.id, /^[a-z]+$/, d.id);
    assert.ok(DAYS[d.day], `${d.id}: no day "${d.day}"`);
    assert.ok(d.voice, `${d.id} has no voice`);
    assert.ok(looks[d.id], `${d.id} has no look`);
    assert.ok(d.voice!.sayings.length >= 2 && d.voice!.sayings.length <= 4, `${d.id}: two to four sayings`);
    assert.ok(d.voice!.says.greet && d.voice!.says.greetStranger && d.voice!.says.farewell && d.voice!.says.dontKnow, `${d.id}: greet, greetStranger, farewell, dontKnow`);
    assert.ok(homeBuilding(TOWN, d.home), `${d.id}: no home in a town planned like the start town`);
  }
  assert.equal(new Set(hand.map((d) => d.id)).size, hand.length, 'ids unique');
  assert.equal(new Set(hand.map((d) => d.name)).size, hand.length, 'names unique');
  const ids = new Set([...hand.map((d) => d.id), ...INN]);
  for (const d of hand) for (const k of d.knows) assert.ok(ids.has(k.other), `${d.id} knows "${k.other}", who is no one`);
});

test('no two hand-made people alike: in look, in their day and its hours, in voice', () => {
  assert.deepEqual(alike(hand.filter((d) => looks[d.id]), (d) => looks[d.id]), [], 'look too alike');
  const hours = hand.map((d) => `${d.day}@${d.keeps ?? 0}`);
  assert.equal(new Set(hours).size, hours.length, `two keep the same day at the same hours: ${hours.filter((h, i) => hours.indexOf(h) !== i)}`);
  const voices = hand.map((d) => `${d.voice!.pitch}/${d.voice!.pace}/${d.voice!.manner}`);
  assert.equal(new Set(voices).size, voices.length, 'two talk alike');
  const sayings = hand.flatMap((d) => d.voice!.sayings);
  assert.equal(new Set(sayings).size, sayings.length, `a saying is two people's: ${sayings.filter((s, i) => sayings.indexOf(s) !== i)}`);
  const own = hand.flatMap((d) => Object.values(d.voice!.says).flat().filter((l) => !l!.includes('{')));
  const twice = own.filter((l, i) => own.indexOf(l) !== i && l!.length > 12);
  assert.deepEqual(twice, [], 'a line of their own is someone else\'s too');
  // A spread of natures: every temperament is somebody's.
  const tempers = new Set(hand.map((d) => temperOf(d.traits)));
  assert.ok(tempers.size >= 6, `only ${[...tempers]}`);
});

test('every house of a town and a village gets its people: households from the house, its trade and the seed', () => {
  assert.ok(start.length > hand.length + 60, `${start.length} in the town`);
  assert.ok(village.length >= 30, `${village.length} in the village`);
  // The hand-made people keep their houses; nobody is made for those.
  const handHomes = new Set(hand.map((d) => homeBuilding(TOWN, d.home)!.id));
  for (const d of start.slice(hand.length)) assert.ok(!handHomes.has(homeBuilding(TOWN, d.home)!.id), `${d.id} made for a hand-made person's house`);
  // Each one lives in the house they were made for, keeps a day there is, and the trades of the houses are kept.
  for (const [plan, people] of [[TOWN, start], [VILLAGE, village]] as const) {
    for (const d of people) {
      const b = homeBuilding(plan, d.home)!;
      assert.ok(b, `${d.id}: no home`);
      if (d.id.includes('/')) assert.equal(String(b.id), d.id.split('/')[1], `${d.id} lives elsewhere`);
      assert.ok(DAYS[d.day], `${d.id}: day ${d.day}`);
    }
    assert.ok(people.some((d) => d.known === 'the miller') === (plan === VILLAGE), 'the mill has its miller');
    assert.ok(people.some((d) => d.known === 'the smith' && d.tags.includes('smith')), 'a smith at the smithy');
    assert.ok(people.some((d) => d.known.endsWith("'s wife") || d.known.endsWith("'s husband")), 'married folk');
  }
  // Nobody in the barns or the farm stables.
  assert.ok(!start.some((d) => d.home.building === 'barn' || (d.home.building === 'stable' && d.home.trade === '')));
});

test('no two made people of a settlement alike in name, manner, oath, or day kept at the same hours; each knows real people', () => {
  for (const people of [start, village]) {
    const ids = new Set(people.map((d) => d.id));
    assert.equal(ids.size, people.length, 'ids unique');
    const names = people.map((d) => d.name);
    assert.equal(new Set(names).size, names.length, `a name twice: ${names.filter((n, i) => names.indexOf(n) !== i)}`);
    const manners = people.map((d) => d.voice!.manner);
    assert.equal(new Set(manners).size, manners.length, 'two talk alike');
    const hours = people.map((d) => `${d.day}@${d.keeps ?? 0}`);
    assert.equal(new Set(hours).size, hours.length, 'two keep the same day at the same hours');
    const oaths = people.filter((d) => d.id.includes('/')).map((d) => d.voice!.sayings[0]);
    assert.equal(new Set(oaths).size, oaths.length, 'an oath twice');
    for (const d of people) {
      for (const k of d.knows) assert.ok(ids.has(k.other) || INN.has(k.other), `${d.id} knows "${k.other}", who is not here`);
      if (d.id.includes('/')) assert.ok(d.knows.some((k) => k.ties.includes('neighbour')), `${d.id} has no neighbours`);
      assert.ok(d.tags.includes(d.id.includes('/') ? (d.tags.includes('man') ? 'man' : 'woman') : d.tags[0]), `${d.id}: sex in tags`);
    }
  }
  // Their looks (dressed by trade, age and build from the seed the game gives them) differ as much as the hand-made ones'.
  for (const people of [start, village]) {
    const made = people.filter((d) => d.id.includes('/'));
    assert.deepEqual(alike(made, (d) => lookOf(d, deriveSeed(SEED, 'person', d.id))), [], 'made people look too alike');
  }
  // The same seed makes the same people; another seed others.
  assert.deepEqual(castOf(SEED, { id: 'village:0', plan: VILLAGE }, classic), village);
  assert.notDeepEqual(castOf(SEED + 1, { id: 'village:0', plan: VILLAGE }, classic).map((d) => d.name), village.map((d) => d.name));
});

test('every word anyone says stays in the world and is a short sentence or two', () => {
  const trades = Object.values(classic.cast!.trades);
  const all = [
    ...[...start, ...village].flatMap(lines),
    ...trades.flatMap((t) => [...t.sayings, ...t.topics.flatMap((x) => x.why), ...Object.values(t.says).flat()]),
    ...classic.cast!.sayings,
  ] as string[];
  for (const l of all) {
    assert.doesNotMatch(l, OUT_OF_WORLD, `steps out of the world: "${l}"`);
    for (const s of l.split(/(?<=[.!?])\s+/)) assert.ok(s.length <= 90, `too long: "${s}"`);
  }
});

test('made people speak nearly as fully as the hand-made: their work, their kin, friends, dealings and sweethearts, by name', () => {
  for (const people of [start, village]) {
    const byId = new Map(people.map((d) => [d.id, d]));
    const made = people.filter((d) => d.id.includes('/'));
    for (const d of made) {
      const says = d.voice!.says;
      for (const when of ['greet', 'greetStranger', 'wellGood', 'wellLow', 'farewell', 'busy', 'musing'] as const) assert.ok(says[when]?.length, `${d.id}: nothing to say for ${when}`);
      for (const l of lines(d)) assert.doesNotMatch(l, /\[\w+\]/, `${d.id}: a slot left unfilled: "${l}"`);
      // A topic named after someone is someone they are tied to.
      const named = d.voice!.topics.filter((t) => people.some((p) => p.name === t.name));
      assert.ok(named.length >= 1, `${d.id} talks of no one`);
      for (const t of named) assert.ok(d.knows.some((k) => byId.get(k.other)?.name === t.name), `${d.id} talks of ${t.name}, whom they do not know`);
      for (const k of d.knows) {
        const o = byId.get(k.other);
        // Friendship, rivalry, sweethearts and dealings go both ways among the made.
        for (const [tie, back] of [['friend', 'friend'], ['rival', 'rival'], ['sweetheart', 'sweetheart'], ['supplier', 'customer']] as const) {
          if (k.ties.includes(tie) && o && o.id.includes('/')) assert.ok(o.knows.some((x) => x.other === d.id && x.ties.includes(back)), `${d.id} ${tie} of ${o.id}, not back`);
        }
        if (k.ties.includes('sweetheart')) {
          const house = (x: InhabitantDef) => x.id.split('/').slice(0, 2).join('/');
          assert.ok(!d.tags.some((t) => t === 'old' || t === 'elder') && !o!.tags.some((t) => t === 'old' || t === 'elder') && house(d) !== house(o!), `${d.id} and ${o!.id}: young, of two houses`);
          assert.notEqual(d.tags.includes('man'), o!.tags.includes('man'));
        }
      }
    }
    const ties = made.flatMap((d) => d.knows.flatMap((k) => k.ties));
    for (const t of ['friend', 'sweetheart']) assert.ok(ties.includes(t), `no ${t} in ${people[people.length - 1].home.town}`);
    // Kin married into another house of the place: someone speaks of them.
    assert.ok(made.some((d) => d.voice!.topics.some((t) => t.why.some((w) => /married into|when (he|she) wed|family now/.test(w)))), 'no one married into another house');
  }
  // In the town, trades buy from one another: the baker from the miller, the weaver from the shepherd...
  const deals = start.filter((d) => d.id.includes('/')).flatMap((d) => d.knows.filter((k) => k.ties.includes('supplier')).map((k) => k.other));
  assert.ok(deals.length >= 3, `${deals.length} dealings in the town`);
});
