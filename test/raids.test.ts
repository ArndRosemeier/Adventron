/**
 * Raids (plan 5a, src/people/raids.ts): raiders carry someone off by night and hold them at their camp; a raid of the
 * days before the game is long known; the hero can get one held out once their takers are dealt with, and their
 * house repays it once.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wildsNear } from '../src/world/wilds';
import { classic } from '../src/setting/classic/index';
import { Society, type SocietyWorld } from '../src/people/society';
import { Talks } from '../src/people/talk/talks';
import { RAIDERS, raidsBetween } from '../src/people/raids';
import { startLand } from './startLand';

const { terrain, layout } = startLand();
const town = terrain.town('town:start')!;
const camps = wildsNear(layout, classic.camps, classic.growth);
const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z), camps };
const [cx, cz] = town.plan.centre;
const DAY = 1440;

test('raids fall on seeded nights, from raiders\' camps within reach, the same however the span is cut', () => {
  const near = camps(cx, cz, 1200);
  const all = raidsBetween(77, 'town:start', near, 0, 30 * DAY);
  assert.ok(all.length >= 2 && all.length <= 12, `${all.length} raids in 30 days`);
  for (const r of all) {
    assert.ok(RAIDERS.has(r.camp.foe));
    const h = (r.t % DAY) / 60;
    assert.ok(h >= 20.5 && h <= 23.5, `by night (${h})`);
    assert.ok(r.free > r.t + 4 * DAY);
  }
  const cut = [...raidsBetween(77, 'town:start', near, 0, 11 * DAY), ...raidsBetween(77, 'town:start', near, 11 * DAY, 30 * DAY)];
  assert.deepEqual(cut.map((r) => r.t), all.map((r) => r.t));
});

// Seed 77: a raid at day -4.03 (held till day 1.5), and one at day 3.93 from the goblins 365 m off.
test('one taken in the days before the game is held still, their house and the inn know it, and the hero can get them out', () => {
  const s = new Society(77, town, classic.inhabitants!, world, 9 * 60);
  const held = s.holding;
  assert.equal(held.length, 1, 'one held at the start');
  const who = held[0].who, c = s.captive(who)!;
  assert.ok(c.since < 0 && c.free! > 9 * 60);
  const house = [...s.residents.values()].filter((r) => r.def.id !== who && r.home.household === s.residents.get(who)!.home.household).map((r) => r.def.id);
  for (const id of house) {
    assert.ok(s.community.beliefs(id, { predicate: 'taken', args: { who } }, 9 * 60).length, `${id} knows ${who} was taken`);
    assert.equal(s.community.beliefs(id, { predicate: 'held_at', args: { who } }, 9 * 60).length, 0, 'but not where: nobody saw in the dark');
  }
  const keeper = [...s.residents.values()].find((r) => r.def.tags.includes('innkeeper'))!.def.id;
  assert.ok(s.community.beliefs(keeper, { predicate: 'taken', args: { who } }, 9 * 60).length, 'the innkeeper heard');
  // Asked about trouble, their house says who was taken and marks a camp of the takers' kind for the hero's map.
  const talks = new Talks(s, classic.talk!, 5);
  talks.heroLevel = () => 1;
  const kin = talks.withHero(house[0], 9 * 60);
  kin.open(9 * 60);
  const told = kin.choose({ label: 'Any trouble about?', act: { function: 'ask', query: { predicate: 'foes_at', args: { foe: { $var: 'foe' }, place: { $var: 'place' } } } } as never }, 9 * 60 + 0.1);
  const mark = told.marks?.[0];
  assert.ok(told.told && mark?.took, `a lead to the takers: "${told.text}"`);
  assert.equal(mark!.what, talks.speaking.name(c.by), 'a camp of those who took them');
  const mid = c.midst!;
  assert.ok(Math.hypot(mark!.x - mid.x, mark!.z - mid.z) < 40, 'the camp their trail led to');
  // And, when another camp lies nearer their door (seed 77: the goblins 365 m off), that one too, with what they make of it.
  const other = told.marks?.[1];
  assert.ok(other && !other.took && Math.hypot(other.x - mark!.x, other.z - mark!.z) > 100, `a nearer camp named too: "${told.text}"`);
  // Asked who was taken: who, and where their trail led, marked.
  const whoTaken = talks.withHero(keeper, 9 * 60 + 0.2);
  whoTaken.open(9 * 60 + 0.2);
  const heard = whoTaken.choose({ label: 'Has anyone been taken?', act: { function: 'ask', query: { predicate: 'taken', args: { who: { $var: 'who' }, by: { $var: 'by' } } } } as never }, 9 * 60 + 0.3);
  const trail = heard.marks?.find((m) => m.took);
  assert.ok(trail && Math.hypot(trail.x - mid.x, trail.z - mid.z) < 40, `the trail marked: "${heard.text}"`);
  // Their own would go with the hero to get them back, and others who know them say so.
  const kinGo = house.filter((id) => !s.residents.get(id)!.def.tags.includes('child') && s.mayAskAlong(id, 9 * 60));
  assert.ok(kinGo.length, 'one of their house may be asked along');
  // At their door, one of their house comes out to ask the hero's help, whoever asked already (once each).
  const out = s.wouldComeOut(kinGo[0], 9 * 60);
  assert.equal(out?.who, who, 'their own held: they come out');
  assert.equal(s.wouldComeOut(keeper, 9 * 60), null, 'nobody of theirs held: they stay in');
  assert.ok([...s.residents.keys()].some((id) => talks.companionFor(id, 9 * 60) !== null), 'someone would name a companion');
  // Whoever heard of it names one of their house to go along, and where to find them, known to them or not.
  const mate = talks.companionFor(keeper, 9 * 60);
  assert.ok(mate !== null, 'the innkeeper names a companion');
  assert.ok(talks.whereIs(keeper, mate!, 9 * 60), 'and where they might be found');
  // The hero there: a plea, not yet while the takers are about, then out, and their house repays it once.
  const h = talks.withHero(who, 9 * 60);
  assert.equal(h.open(9 * 60).moment, 'heldPlea');
  const [free] = h.topics(9 * 60);
  assert.equal(free.deed?.kind, 'free');
  h.guarded = () => true;
  assert.equal(h.choose(free, 9 * 60 + 1).moment, 'notYet');
  assert.ok(s.captive(who));
  h.guarded = () => false;
  assert.equal(h.choose(free, 9 * 60 + 2).moment, 'freedThanks');
  assert.equal(s.captive(who), null);
  s.advance(9 * 60 + 3);
  assert.ok(s.homewardNow.some((x) => x.who === who), 'on their way home from there, still drawn');
  // One of their house, not yet knowing, asks the hero for help: the hero tells them it is done, and it is off their mind.
  {
    const asker = house.find((id) => !s.residents.get(id)!.def.tags.includes('child'))!;
    s.askHero(asker, who, c.by, 9 * 60 + 3);
    const h2 = talks.withHero(asker, 9 * 60 + 3.2);
    h2.open(9 * 60 + 3.2);
    const tell = h2.topics(9 * 60 + 3.2).find((o) => o.deed?.kind === 'tellFreed');
    assert.ok(tell, h2.topics(9 * 60 + 3.2).map((o) => o.label).join(' | '));
    assert.equal(h2.choose(tell!, 9 * 60 + 3.3).moment, 'toldFreed');
    assert.ok(!s.concerns(asker, 9 * 60 + 3.4).some((x) => x.kind === 'taken' && x.args?.who === who), 'no longer troubled about them');
  }
  // One of their house, seeing the hero, comes up to thank them, and does: what they give, once; then back to their day.
  assert.equal(s.wouldThankHero(who, 9 * 60 + 3), null, 'not on the way home: they thanked them there');
  let home = 9 * 60 + 3;
  while (s.homewardNow.some((x) => x.who === who) && home < 20 * 60) s.advance(home += 10);
  const thanker = [who, ...house].find((id) => s.wouldThankHero(id, home) === who);
  assert.ok(thanker, 'someone of the house would come up to thank the hero');
  s.thankHero(thanker!, home);
  assert.equal(s.whereabouts(thanker!, home + 0.5).activity, 'thank_hero');
  assert.equal(s.whereabouts(thanker!, home + 0.5).hidden, false, 'out of doors to the hero, seen');
  assert.equal(s.wouldThankHero(thanker!, home + 1), null, 'once');
  const thanks = talks.withHero(thanker!, home + 1).open(home + 1);
  assert.equal(thanks.moment, thanker === who ? 'repayMe' : 'repay', 'the one freed thanks for themselves, their house for them');
  assert.ok((thanks.coins ?? 0) >= 20);
  assert.notEqual(s.whereabouts(thanker!, home + 2).activity, 'thank_hero', 'thanked: back to their day');
  assert.equal(s.owesHero(who, home + 2), null, 'repaid once, for the house');
});

test('raiders by night carry someone off from near their camp, and those held get away in time', () => {
  // (Started near the times that matter, so the test need not live through the days between.)
  const late = new Society(77, town, classic.inhabitants!, world, 1.4 * DAY);
  const first = late.holding[0].who;
  late.advance(1.6 * DAY);
  assert.equal(late.captive(first), null, 'got away by day 1.5');
  const s = new Society(77, town, classic.inhabitants!, world, 3.9 * DAY);
  assert.equal(s.holding.length, 0, 'nobody held before the raid');
  s.advance(3.98 * DAY);
  const held = s.holding;
  assert.equal(held.length, 1, 'taken in the raid of day 3.93');
  const near = camps(cx, cz, 1200).find((c) => Math.round(c.far) === 365)!;
  assert.ok(Math.hypot(held[0].x - near.x, held[0].z - near.z) < 10, 'held at the goblins\' camp');
});

test('one got free is seen about again, and the town soon stops thinking them held', () => {
  const t0 = 9 * 60;
  const s = new Society(77, town, classic.inhabitants!, world, t0);
  const who = s.holding[0].who;
  const thinkHeld = (t: number) => [...s.residents.keys()].filter((id) => {
    const b = id !== who && s.community.belief(id, { predicate: 'taken', args: { who } }, t);
    return !!b && b.atom.polarity !== false && b.confidence >= 0.5;
  }).length;
  const before = thinkHeld(t0);
  assert.ok(before >= 10, `the town knows they are held (${before})`);
  s.freedByHero(who, t0 + 10);
  s.advance(t0 + 10 + 4.5 * 60);
  const after = thinkHeld(t0 + 10 + 4.5 * 60);
  assert.ok(after <= before / 2, `seen about, most know them free within hours (${before} -> ${after})`);
});

test('one dear to someone held may be asked along at any hour; and once the hero is asked about them, the rest do not crowd in', () => {
  const t0 = 9 * 60;
  const s = new Society(77, town, classic.inhabitants!, world, t0);
  const who = s.holding[0].who;
  const ids = [...s.residents.keys()].filter((id) => id !== who && s.concerns(id, t0).some((c) => c.kind === 'taken' && c.args?.who === who));
  assert.ok(ids.length >= 2, `several are troubled for them (${ids.length})`);
  for (const id of ids) assert.ok(s.mayAskAlong(id, t0), `${id} would be asked along whatever their day has them at`);
  const by = String(s.concerns(ids[0], t0).find((c) => c.kind === 'taken')!.args!.by);
  s.askHero(ids[0], who, by, t0 + 1);
  // The plea says where the raiders' trail led, for the hero's map.
  const plea = new Talks(s, classic.talk!, 5).bark(ids[0], t0 + 1.5, 'pass', 'hero');
  assert.equal(plea?.moment, 'askHelp');
  assert.ok(plea?.told && plea.marks?.length && camps(plea.marks[0].x, plea.marks[0].z, 1).length, `the plea marks the takers' camp: "${plea?.text}"`);
  for (let t = t0 + 2; t < t0 + 120; t += 30) for (const id of ids.slice(1)) assert.notEqual(s.wouldAskHero(id, t)?.who, who, `${id} does not ask again so soon`);
});
