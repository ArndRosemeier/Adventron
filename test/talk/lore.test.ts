/**
 * The town knows the land about it from the start (src/people/lore.ts): asked about foes, people say where they keep;
 * asked what they have no word of, they send the asker to someone they know who has it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campRisk, wildsNear } from '../../src/world/wilds';
import { classic } from '../../src/setting/classic/index';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Talks } from '../../src/people/talk/talks';
import { startLand } from '../startLand';

const { terrain, layout } = startLand();
const town = terrain.town('town:start')!;
const camps = wildsNear(layout, classic.camps, classic.growth);
const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z), camps };
const t = 9 * 60;
const s = new Society(77, town, classic.inhabitants!, world, t - 20);
s.advance(t);
const talks = new Talks(s, classic.talk!, 5);
const foes = { label: 'Any trouble about?', act: { function: 'ask', query: { predicate: 'foes_at', args: { foe: { $var: 'foe' }, place: { $var: 'place' } } } } as never };

test('the camps near town are known in it: the innkeeper and those out on the land know them all', () => {
  const [cx, cz] = town.plan.centre;
  const near = camps(cx, cz, 1600);
  assert.ok(near.length, 'camps near the start town');
  const knowers = [...s.residents.keys()].filter((id) => s.community.beliefs(id, { predicate: 'camp_at' }, t).length);
  assert.ok(knowers.length >= 5, `several know of a camp (${knowers.length})`);
  const keeper = [...s.residents.values()].find((r) => r.def.tags.includes('innkeeper'))!;
  assert.ok(s.community.beliefs(keeper.def.id, { predicate: 'camp_at' }, t).length >= Math.min(near.length, 6));
});

test('asked about foes, one who knows a camp says where it is, in words', () => {
  const id = [...s.residents.keys()].find((x) => s.community.beliefs(x, { predicate: 'camp_at' }, t).length && !s.isVisitor(x))!;
  const h = talks.withHero(id, t);
  h.open(t);
  const said = h.choose(foes, t + 0.1);
  assert.match(said.text, /(wolves|goblins|bandits|walking dead|troll|boar|spider|bear)[^.]* (of town|of here)/i, `"${said.text}"`);
});

test('one with no word of a camp sends the hero to someone they know who has it', () => {
  const [cx, cz] = town.plan.centre;
  const ids = [...s.residents.keys()].filter((x) => !s.isVisitor(x));
  let led = 0;
  for (const c of camps(cx, cz, 1600)) {
    const knows = (x: string) => s.community.beliefs(x, { predicate: 'camp_at', args: { place: c.place } }, t).length > 0;
    const ask = { label: 'Where?', act: { function: 'ask', query: { predicate: 'camp_at', args: { foe: { $var: 'foe' }, place: c.place } } } as never };
    for (const id of ids.filter((x) => !knows(x)).slice(0, 6)) {
      const lead = talks.leadFor(id, 'camp_at', { place: c.place }, t);
      if (!lead) continue;
      const h = talks.withHero(id, t);
      h.open(t);
      const said = h.choose(ask, t + 0.1);
      led++;
      assert.ok(said.text.includes(s.residents.get(lead)!.def.name), `${id} names ${lead}: "${said.text}"`);
      assert.ok(knows(lead), 'and that one knows');
    }
  }
  assert.ok(led > 0, 'someone was sent on');
});

test('told of a camp, the hero gets its place for the map and a word on how many there are for one like them', () => {
  const id = [...s.residents.keys()].find((x) => s.community.beliefs(x, { predicate: 'camp_at' }, t).length && !s.isVisitor(x) && !s.captive(x))!;
  const lines = (m: 'foesFew' | 'foesMany' | 'foesDeadly') => Object.values(classic.talk!.lines).flatMap((l) => l[m] ?? []);
  const sizeUp = (level: number) => {
    const ts = new Talks(s, classic.talk!, 5);
    ts.heroLevel = () => level;
    const h = ts.withHero(id, t);
    h.open(t);
    return h.choose(foes, t + 0.1);
  };
  const fresh = sizeUp(1), seasoned = sizeUp(20);
  assert.ok(fresh.told, 'written in the journal');
  assert.ok(fresh.marks?.length, `a camp to mark: "${fresh.text}"`);
  const m = fresh.marks![0];
  assert.ok(camps(m.x, m.z, 1).length, 'at a camp of the land');
  assert.ok(lines('foesDeadly').some((l) => seasoned.text.includes(l.split('{')[0])) === false, 'a seasoned hero is not warned off');
  assert.ok(lines('foesFew').some((l) => seasoned.text.includes(l.split('{')[0])), `a seasoned hero hears they are few: "${seasoned.text}"`);
});

test('word of farther camps reaches the innkeeper, and asked about trouble they name one that suits the hero as they look', () => {
  const keeper = [...s.residents.values()].find((r) => r.def.tags.includes('innkeeper'))!.def.id;
  const known = s.community.beliefs(keeper, { predicate: 'camp_at' }, t).map((b) => s.campAt(String(b.atom.args.place))!).filter(Boolean);
  for (const level of [1, 6, 12]) {
    assert.ok(known.some((c) => Math.abs(campRisk(c, level)) <= 1), `the innkeeper knows of something for a hero of level ${level}`);
    talks.heroLevel = () => level;
    const h = talks.withHero(keeper, t + level);
    h.open(t + level);
    // (Someone of theirs taken comes first, their takers' camp; then the one that suits.)
    const said = h.choose(foes, t + level + 0.1);
    const named = (said.marks ?? []).map((m) => known.find((c) => Math.hypot(c.x - m.x, c.z - m.z) < 1)).filter((c) => c !== undefined);
    assert.ok(named.some((c) => Math.abs(campRisk(c, level)) <= 1), `level ${level}: "${said.text}" named ${named.map((c) => `${c.foe} L${c.level} ${c.size}`).join(', ')}`);
  }
  talks.heroLevel = undefined;
});
