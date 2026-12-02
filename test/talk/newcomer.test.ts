/**
 * What a newcomer types is answered in the world (review 2 Dec: "Where is the inn?" -> "I don't follow."): the way to a
 * place from where the one asked stands, who they are, what this place is called, who might have work, a room of the
 * inn's keepers and mending of the smith's (the game's dealings); and people do not say the same words one after another.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Talks, type Dealings } from '../../src/people/talk/talks';
import { errand } from '../../src/people/talk/words';
import { castOf } from '../../src/people/cast';
import { SMALL } from '../small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) };
const T = 10 * 60;
const people = castOf(77, { id: town.decision.id, plan: town.plan }, classic);
const society = () => { const s = new Society(77, town, people, world, T - 20); s.advance(T); return s; };
const seek = classic.talk!.seek!;

test('typed errands are read: the way somewhere, who, where, work, a room, mending, wares', () => {
  const people = [{ id: 'wenna', name: 'Wenna' }];
  const read = (s: string) => errand(s, seek, people);
  assert.deepEqual(read('Where is the inn?'), { kind: 'way', place: 'inn', word: 'inn' });
  assert.equal(read('A room for the night, please')?.kind, 'way');
  assert.equal((read('A room for the night, please') as { wants?: string }).wants, 'room');
  assert.equal(read('What town is this?')?.kind, 'town');
  assert.equal(read('where am I')?.kind, 'town');
  assert.equal(read('Who are you?')?.kind, 'who');
  assert.equal(read('I need work')?.kind, 'work');
  assert.equal(read('What is your work?'), null, 'asking after their work is not asking for work');
  assert.deepEqual(read('Where is Wenna?'), { kind: 'person', id: 'wenna' });
  assert.equal((read('Can you fix my sword?') as { place?: string }).place, 'smithy');
  assert.equal((read('Where can I buy bread?') as { place?: string }).place, 'bakery');
  assert.equal((read('I want to sell this') as { wants?: string }).wants, 'trade');
  assert.equal(read('Any trouble about? Goblins?'), null, 'news is the parser\'s');
  assert.equal(read('How are you keeping?'), null);
});

test('a newcomer\'s typed questions get answers in the world, not "I don\'t follow"', () => {
  const s = society(), talks = new Talks(s, classic.talk!, 5);
  const name = talks.townName();
  assert.match(name, /^[A-Z][a-z]+$/);
  const ids = [...s.residents.keys()].filter((id) => !('road' in s.residents.get(id)!.home)).slice(0, 12);
  for (const id of ids) {
    const h = talks.withHero(id, T);
    h.open(T);
    const inn = h.hear('Where is the inn?', T + 0.1);
    assert.ok(['pointWay', 'pointNear', 'pointHere'].includes(inn.moment ?? ''), `${id}: "${inn.text}" (${inn.moment})`);
    assert.match(inn.text, /inn|north|south|east|west/i);
    const town = h.hear('What town is this?', T + 0.2);
    assert.equal(town.moment, 'townIs');
    assert.ok(town.text.includes(name), `${id}: "${town.text}"`);
    const who = h.hear('Who are you?', T + 0.3);
    assert.ok(who.text.includes(s.residents.get(id)!.def.name), `${id}: "${who.text}"`);
    const work = h.hear('I need work', T + 0.4);
    assert.notEqual(work.moment, 'notFollowing', `${id}: "${work.text}"`);
    for (const said of [inn, town, who, work]) assert.doesNotMatch(said.text, /\{\w+\}/, `a slot left in "${said.text}"`);
  }
});

test('a room of the inn\'s keepers and mending of the smith\'s are the game\'s dealings; others point the way', () => {
  const s = society(), talks = new Talks(s, classic.talk!, 5);
  const did: string[] = [];
  const deals: Dealings = {
    roomTopic: 'A room and supper', mendTopic: 'Can you mend my gear?',
    room: (townId, b) => { did.push(`room ${townId} ${b}`); return { text: 'The room is yours.', then: () => did.push('slept') }; },
    mend: () => { did.push('mend'); return 'There.'; },
    supper: () => 'Supper comes with a room.',
  };
  const tamsin = talks.withHero('tamsin', T);
  tamsin.deals = deals;
  tamsin.open(T);
  assert.ok(tamsin.topics(T).some((x) => x.label === 'A room and supper'), 'the innkeeper offers a room');
  const room = tamsin.hear('A room for the night, please', T + 0.1);
  assert.equal(room.text, 'The room is yours.');
  room.then?.();
  assert.deepEqual(did.slice(0, 2), [`room town:start ${talks.houseOf('tamsin')!.id}`, 'slept']);
  assert.ok(tamsin.ended, 'taking the room ends the talk');
  const brannoc = talks.withHero('brannoc', T);
  brannoc.deals = deals;
  brannoc.open(T);
  assert.ok(brannoc.topics(T).some((x) => x.label === 'Can you mend my gear?'));
  assert.equal(brannoc.hear('Can you mend my sword?', T + 0.1).text, 'There.');
  // Someone else asked for a room shows the way to the inn.
  const other = [...s.residents.keys()].find((id) => !talks.keeps(id, 'inn') && !('road' in s.residents.get(id)!.home))!;
  const o = talks.withHero(other, T);
  o.deals = deals;
  o.open(T);
  const way = o.hear('I need a room for the night', T + 0.1);
  assert.ok(['pointWay', 'pointNear', 'pointHere'].includes(way.moment ?? ''), `"${way.text}"`);
});

test('words the hero heard from one are not said again by another who has others to say', () => {
  const s = society(), talks = new Talks(s, classic.talk!, 5);
  const ids = [...s.residents.keys()].filter((id) => !('road' in s.residents.get(id)!.home));
  let pairs = 0, t = T;
  for (const a of ids) for (const b of ids) {
    if (a >= b || pairs >= 6) continue;
    const la = s.residents.get(a)!.def.voice?.says.wellGood ?? [], lb = s.residents.get(b)!.def.voice?.says.wellGood ?? [];
    const shared = la.find((l) => lb.includes(l) && !l.includes('{'));
    if (!shared) continue;
    pairs++;
    talks.hear(shared, t);
    const h = talks.withHero(b, t + 1);
    h.open(t + 1);
    const said = h.choose({ label: 'How are you keeping?', act: { function: 'social', topic: 'wellbeing' } as never }, t + 1.1);
    assert.ok(!said.text.includes(shared), `${b} says "${shared}" again, heard from ${a}`);
    t += 5;
  }
  assert.ok(pairs > 0, 'some share a line about their work');
});

test('people do not say the same words one after another to the hero', () => {
  const s = society(), talks = new Talks(s, classic.talk!, 5);
  const ids = [...s.residents.keys()].filter((id) => !('road' in s.residents.get(id)!.home));
  const heard = new Map<string, string>();
  let t = T;
  for (const id of ids.slice(0, 60)) {
    const h = talks.withHero(id, t);
    h.open(t);
    const said = h.choose({ label: 'How are you keeping?', act: { function: 'social', topic: 'wellbeing' } as never }, t + 0.1);
    talks.hear(said.text, t + 0.1);
    for (const line of said.text.split(/(?<=[.!?])\s+/)) {
      // (A short turn of speech, "And you?", may well come from two.)
      if (line.length < 20) continue;
      assert.ok(!heard.has(line), `"${line}" from ${id}, already heard from ${heard.get(line)}`);
      heard.set(line, id);
    }
    t += 2;
  }
});

test('typing one of the things on offer, or asking how they are, is understood', () => {
  const s = society(), talks = new Talks(s, classic.talk!, 5);
  const id = [...s.residents.keys()].find((x) => !('road' in s.residents.get(x)!.home))!;
  const h = talks.withHero(id, T);
  h.open(T);
  const lost = new Set(Object.values(classic.talk!.lines).flatMap((l) => l.notFollowing ?? []));
  for (const line of ['How are you keeping?', 'how are you', 'Are you well?']) {
    const said = h.hear(line, T + 0.1);
    assert.ok(said.moment !== 'notFollowing' && !lost.has(said.text), `${line}: "${said.text}"`);
  }
});
