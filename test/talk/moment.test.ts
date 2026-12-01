/**
 * What is said fits its moment and is filled (plan 3d, review P7): a line naming the hour or the weather is said only
 * then, a line for someone named loses its address cleanly, overheard news is what was passed on, and the hero is not
 * told the same line again while another will do.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLand } from '../startLand';
import { classic } from '../../src/setting/classic/index';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Talks } from '../../src/people/talk/talks';
import { fitsMoment, spoken } from '../../src/people/talk/voice';
import { castOf } from '../../src/people/cast';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
const talk = classic.talk!;
const people = castOf(9, { id: town.decision.id, plan: town.plan }, classic);
const fits = talk.fits!;

/** Every written line: the shared ones and everyone's own. */
function everyLine(): string[] {
  const out = new Set<string>();
  for (const lines of Object.values(talk.lines)) for (const ls of Object.values(lines)) for (const l of ls ?? []) out.add(l);
  for (const d of people) {
    for (const ls of Object.values(d.voice?.says ?? {})) for (const l of ls ?? []) out.add(l);
    for (const l of d.voice?.sayings ?? []) out.add(l);
  }
  return [...out];
}

/** Words that tie a line to an hour or the weather. */
const CLAIM = /\b(morning|evening|tonight|night|noon|supper|today|weather|rain\w*|wet|come in|in here|late|early)\b/i;
/** Sayings and claims with no moment of their own (a proverb, a season, a year). */
const TIMELESS = /morning star|night's rest|in (its|their) season|rain before seven|rain or shine|rain when it's wanted|right as rain|sow in the dust|red sky at night|early bird|better late than never|weather's turning|bad weather|weather coming|come in on a|in peace|this year|this week|any weather|long nights|in the wet|wet year|wet spring|late again|out late again|up early\. as ever|are late|is late|'s late|early this year|lamps out early|again\b|wet hands|off early/i;

test('every line that names an hour or the weather is said only then (or is a saying)', () => {
  const loose = everyLine().filter((l) => CLAIM.test(l) && !TIMELESS.test(l) && !fits.some((f) => new RegExp(f.words, 'i').test(l)));
  assert.deepEqual(loose, [], 'lines naming their moment with no fit to say when');
});

test('a line is said only when its moment fits', () => {
  const day = { hour: 9, wet: false, outdoors: true, inn: false };
  assert.equal(fitsMoment('Morning, {them}.', fits, day), true);
  assert.equal(fitsMoment('Morning, {them}.', fits, { ...day, hour: 23 }), false, '"Morning" at eleven at night');
  assert.equal(fitsMoment('Morning.', fits, { ...day, hour: 23 }), false);
  assert.equal(fitsMoment('Come in out of the weather. Ale or cider?', fits, day), false, 'out of the weather, on a dry morning');
  assert.equal(fitsMoment('Come in out of the weather. Ale or cider?', fits, { ...day, wet: true, toOutdoors: false }), false, 'asking in someone already in');
  assert.equal(fitsMoment('Come in out of the weather. Ale or cider?', fits, { ...day, wet: true, toOutdoors: true, outdoors: false, inn: true }), true);
  assert.equal(fitsMoment('Evening, {them}. Sit, sit.', fits, { ...day, hour: 8 }), false);
  assert.equal(fitsMoment('Make hay while the sun shines.', fits, { ...day, hour: 2, wet: true }), true, 'a saying has no moment');
  assert.equal(fitsMoment('Love! Your usual?', fits, day), false, 'the innkeeper serving on the market square');
  assert.equal(fitsMoment('Love! Your usual?', fits, { ...day, outdoors: false, inn: true }), true);
  assert.equal(fitsMoment('Off to the inn, then!', fits, { ...day, hour: 20, outdoors: false, inn: true }), false, 'off to the inn, in it');
  assert.equal(fitsMoment('Home before dark. Must be home before dark.', fits, { ...day, hour: 20, outdoors: false }), false, 'home before dark, at home after dark');
  assert.equal(fitsMoment('Good day.', fits, { ...day, hour: 20 }), false);
});

test('a line for someone named, said with no name, loses its address cleanly', () => {
  assert.equal(spoken('{them}, my dear!', {}), 'My dear!');
  assert.equal(spoken('{them}! There you are.', {}), 'There you are.');
  assert.equal(spoken('Morning, {them}.', {}), 'Morning.');
  assert.equal(spoken('Hm. {them}.', {}), 'Hm.');
  assert.equal(spoken('Well...', {}), 'Well...');
  for (const l of everyLine()) {
    const s = spoken(l, {});
    assert.doesNotMatch(s, /^[\s,;:!?]|^\.(?!\.)|\{|\s[,!?]|\s\.(?!\.)|,,/, `"${l}" said with nobody to name: "${s}"`);
  }
});

const world = (wet: boolean): SocietyWorld => ({ rain: () => (wet ? 0.8 : 0), light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x, z) => terrain.height(x, z) });

test('late on a dry night, nobody bids the hero good morning or in out of the weather', () => {
  const t = 23 * 60;
  const s = new Society(77, town, classic.inhabitants!, world(false), t - 30);
  const talks = new Talks(s, talk, 5);
  s.advance(t);
  talks.at(t);
  for (const id of s.residents.keys()) for (const m of ['greet', 'greetStranger', 'morning', 'wellGood'] as const) {
    const line = talks.lineOf(id, m, { to: 'hero' });
    assert.doesNotMatch(line, /^(ugh\. )?morning\b|good morning|out of the weather|by noon|this morning/i, `${id} ${m} at 23:00: "${line}"`);
  }
});

test('the news heard among people is what one told the other', () => {
  const s = new Society(77, town, classic.inhabitants!, { ...world(false), rain: (_x, _z, t) => (t >= 1080 && t < 1150 ? 0.8 : 0) }, 1050);
  const talks = new Talks(s, talk, 5);
  // (Something worth talking of: a brawl on the market, seen by those there, told on at the inn that evening.)
  s.advance(1060);
  const [mx, mz] = town.plan.centre;
  s.happen({ id: 'brawl', atoms: [{ predicate: 'fight_at', args: { who: 'carter', foe: 'drunkards', place: 'market' } }], place: 'market' }, { x: mx, y: terrain.height(mx, mz), z: mz, loud: 60, size: 3 }, 1060);
  s.advance(1300);
  const e = s.exchangesSince(0).find((x) => talks.newsIn(x.told).length);
  assert.ok(e, 'people told each other something worth talking of over a day');
  const news = talks.newsIn(e!.told)[0];
  const among = talks.among(e!.a, e!.b, e!.t, e!.told);
  const said: string[] = [];
  for (let k = 0, x; k < 20 && (x = among.turn(e!.t)); k++) said.push(x.text);
  const claim = talks.speaking.claim(news.atom, news.speaker).toLowerCase();
  assert.ok(said.some((l) => l.toLowerCase().includes(claim)), `"${claim}" is said in: ${said.join(' / ')}`);
  // With nothing told, no news is made up.
  const small = talks.among(e!.a, e!.b, e!.t + 1);
  for (let k = 0, x; k < 20 && (x = small.turn(e!.t + 1)); k++) assert.ok(!x.text.toLowerCase().includes(claim), `small talk made news up: "${x.text}"`);
});

test('the hero is not told the same line again while another will do', () => {
  const s = new Society(77, town, classic.inhabitants!, world(false), 590);
  s.advance(600);
  const id = [...s.residents.keys()][0];
  const first = new Talks(s, talk, 5);
  first.at(600);
  const line = first.lineOf(id, 'greetStranger', { to: 'hero' });
  const again = new Talks(s, talk, 5);
  again.at(600);
  assert.equal(again.lineOf(id, 'greetStranger', { to: 'hero' }), line, 'the same pick, unheard');
  const heard = new Talks(s, talk, 5);
  heard.at(600);
  heard.hear(line, 600);
  assert.notEqual(heard.lineOf(id, 'greetStranger', { to: 'hero' }), line, 'another line, once heard');
});
