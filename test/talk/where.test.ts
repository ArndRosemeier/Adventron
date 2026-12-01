/**
 * "Where might I find ...?" is answered from what the one asked sees, saw, or knows of that person's days (plan 3d;
 * Arnd: the potboy, asked after the innkeeper, offered to ask her).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Talks } from '../../src/people/talk/talks';
import { SMALL } from '../small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) };
const ask = (subject: string) => ({ label: 'Where?', act: { function: 'ask', query: { predicate: 'located_at', args: { subject, place: { $var: 'place' } } } } as never });

test('those close to someone tell where they are, or likely are; nobody offers to ask the one sought', () => {
  for (const t of [7 * 60, 10 * 60, 15 * 60, 21 * 60]) {
    const s = new Society(77, town, classic.inhabitants!, world, t - 20);
    s.advance(t);
    const talks = new Talks(s, classic.talk!, 5);
    const h = talks.withHero('aldo', t);
    h.open(t);
    const said = h.choose(ask('tamsin'), t + 0.1);
    assert.ok(['seesThem', 'sawThem', 'guessThem'].includes(said.moment ?? ''), `at ${t / 60}h Aldo knows where Tamsin is: "${said.text}" (${said.moment})`);
    assert.doesNotMatch(said.text, /ask tamsin/i);
    if (said.moment !== 'seesThem') assert.match(said.text, /the inn|house|market|well|road/i, `a place named: "${said.text}"`);
  }
});

test('asked after someone they hardly know and cannot see, they say so without naming that one as the way out', () => {
  const t = 15 * 60;
  const s = new Society(77, town, classic.inhabitants!, world, t - 20);
  s.advance(t);
  const talks = new Talks(s, classic.talk!, 5);
  const ids = [...s.residents.keys()];
  let checked = 0;
  for (const a of ids) for (const b of ids) {
    if (a === b || checked > 30) continue;
    const rel = s.community.relation(a, b, t);
    if (rel && (rel.familiarity >= 0.3 || rel.ties.length)) continue;
    const w = talks.whereIs(a, b, t);
    if (w) continue;
    const h = talks.withHero(a, t);
    const said = h.choose(ask(b), t + 0.1);
    assert.equal(said.moment, 'dontKnow');
    assert.ok(!said.text.includes(s.residents.get(b)!.def.name) || /^\w+\?/.test(said.text), `${a} about ${b}: "${said.text}"`);
    checked++;
  }
  assert.ok(checked > 0);
});
