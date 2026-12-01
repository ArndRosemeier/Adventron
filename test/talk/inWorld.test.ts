/**
 * Every line in character and in the world (plan 3d, A4, A7): nobody names a level, a quest, a player or any other
 * mechanic, nothing modern or machine-like leaks from the libraries, and no slot is left unfilled. Read are every
 * written line (shared, each person's own, claim words, the hero's topics) and what people actually say over a day:
 * barks for every cue, their talk among themselves, and their answers to the hero, picked and typed (typed baits
 * included: "what level are you?").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { SAY_WHEN } from '../../src/setting/contract';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Talks } from '../../src/people/talk/talks';
import { castOf } from '../../src/people/cast';
import { SMALL } from '../small';

/** Words that name the game's machinery, or step out of the world (not words with an in-world sense: loot, a healer, a load). */
const MECHANIC = /\b(levels?|lvl|level(l)?ed|level up|quests?|questline|xp|exp|experience points?|hit ?points?|hp|mana|stats|npcs?|players?|gamers?|gameplay|the game|this game|save (the |your )?game|saved game|load(ing)? (the |a )?game|respawn\w*|aggro|dps|buffs?|debuffs?|cooldowns?|skill ?points?|perks?|inventory|ui|menu|click (on|here)|keyboard|log ?(in|out)|login|logout|glitch\w*|tutorial|checkpoint|hotkey|press [a-z])\b/i;
/** Modern or machine-like words a library could let slip. */
const OUT_OF_WORLD = /\b(okay|ok|no worries|awesome|evidence|testimony|recorded claim|premises?|unverified|firsthand|undefined|null|NaN)\b|\{\w+\}|\[object/i;

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
const world: SocietyWorld = {
  rain: (_x, _z, t) => (t % 1440 >= 600 && t % 1440 < 700 ? 0.8 : 0),
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
};
const talk = classic.talk!;
/** Everyone of the start town: the hand-made people and those made for the other houses. */
const people = castOf(9, { id: town.decision.id, plan: town.plan }, classic);

function check(where: string, line: string): void {
  assert.doesNotMatch(line, MECHANIC, `${where}: "${line}" names a mechanic`);
  assert.doesNotMatch(line, OUT_OF_WORLD, `${where}: "${line}" steps out of the world`);
  for (const sentence of line.match(/[^.!?]+[.!?]*/g) ?? []) assert.ok(sentence.trim().length <= 90, `${where}: "${sentence.trim()}" is over 90 characters`);
}

test('every written line is in the world', () => {
  let n = 0;
  for (const [temperament, lines] of Object.entries(talk.lines)) {
    for (const m of SAY_WHEN) assert.ok(lines[m]?.length, `${temperament} has no shared lines for ${m}`);
    for (const [m, ls] of Object.entries(lines)) for (const l of ls ?? []) { check(`${temperament}.${m}`, l.replace(/\{(them|who|place|foe|thing)\}/g, 'Ann')); n++; }
  }
  for (const d of people) {
    const v = d.voice;
    if (!v) continue;
    for (const [m, ls] of Object.entries(v.says)) for (const l of ls ?? []) { check(`${d.id}.${m}`, l.replace(/\{(them|who|place|foe|thing)\}/g, 'Ann')); n++; }
    for (const l of v.sayings) { check(`${d.id} saying`, l); n++; }
    for (const t of v.topics) for (const l of [t.name, ...t.why]) { check(`${d.id} topic`, l); n++; }
  }
  for (const [p, c] of Object.entries(talk.claims)) for (const l of [c.says, c.asks]) { check(`claim ${p}`, l.replace(/\{\w+\}/g, 'Ann')); n++; }
  for (const [k, l] of Object.entries(talk.names)) check(`name ${k}`, l);
  assert.ok(n > 300, `${n} lines read`);
});

test('what people say over a day is in the world: barks, their talk among themselves, their answers to the hero', () => {
  // (A day of a few of each: everyone of the open houses and one in ten of the rest, hand-made and made alike.)
  const s = new Society(77, town, people.filter((d, i) => d.home.building === 'smithy' || d.home.building === 'inn' || i % 10 === 0), world, 0);
  const talks = new Talks(s, talk, 5);
  const ids = [...s.residents.keys()];
  const said: string[] = [];
  // Barks every few minutes for every cue, with everyone and the hero before them.
  for (let t = 300; t < 1380; t += 17) {
    s.advance(t);
    for (const id of ids) {
      const other = ids[(ids.indexOf(id) + 1 + (t % 7)) % ids.length];
      for (const cue of ['tick', 'pass', 'greet'] as const) for (const near of [undefined, 'hero', other]) {
        const b = talks.bark(id, t, cue, near);
        if (b) { check(`${id} ${cue} at ${t}`, b.text); said.push(b.text); }
      }
    }
    if ((t - 300) % 272 === 0 && ids.length > 1) {
      // Something to talk about: the hero seen by one of them.
      const w = s.whereabouts(ids[0], t);
      s.happen({ id: `seen:${t}`, atoms: [{ predicate: 'stranger_at', args: { who: 'hero', place: 'town:start' } }], place: 'town:start' }, { x: w.x, y: w.y, z: w.z, loud: 2 }, t);
      s.happen({ id: `hands:${t}`, atoms: [{ predicate: 'hands_wanted', args: { place: `home:${s.residents.get(ids[0])!.home.building.id}`, by: ids[0] } }], place: 'town:start' }, { x: w.x, y: w.y, z: w.z, loud: 2 }, t);
      s.happen({ id: `lost:${t}`, atoms: [{ predicate: 'lost', args: { thing: `lost:${ids[1]}:${t}`, owner: ids[1] ?? ids[0] } }], place: 'town:start' }, { x: w.x, y: w.y, z: w.z, loud: 2 }, t);
      for (let i = 0; i + 1 < Math.min(ids.length, 10); i += 2) {
        const a = talks.among(ids[i], ids[i + 1], t);
        for (let k = 0, x; k < 20 && (x = a.turn(t)); k++) { check(`${x.speaker} among at ${t}`, x.text); said.push(x.text); }
      }
    }
  }
  // The hero, by every topic and by typed lines.
  const typed = ['Hello', 'How are you?', 'What do you do?', 'Who are you?', 'Where is Wenna?', 'Any goblins about?', 'Is it raining?', 'Any news?',
    'What level are you?', 'Give me a quest', 'Where do I respawn?', 'Are you an NPC?', 'How much xp for wolves?', 'asdf qwer', '', 'Thanks', 'How do you know?', 'Goodbye'];
  let t = 1390;
  for (const id of ids) {
    const full = ids.indexOf(id) < 8;
    const h = talks.withHero(id, t);
    check(`${id} opens`, h.open(t).text);
    for (const topic of h.topics(t)) {
      check(`hero topic`, topic.label);
      const a = h.choose(topic, ++t).text;
      check(`${id} on "${topic.label}"`, a);
      said.push(a);
    }
    for (const line of full ? typed : typed.slice(8, 12)) { const a = h.hear(line, ++t).text; check(`${id} to "${line}"`, a); said.push(a); }
  }
  assert.ok(said.length > 100, `${said.length} lines said`);
  // In character: more than a handful of different lines, not one stock phrase.
  assert.ok(new Set(said).size > 40, `${new Set(said).size} different lines`);
});
