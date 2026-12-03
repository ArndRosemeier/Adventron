import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { castOf } from '../src/people/cast';
import { Society, type SocietyWorld } from '../src/people/society';
import { Talks } from '../src/people/talk/talks';
import { chooseOuting, givesItUp, roomFor, takesItUp, urge, type Calling, type Nature } from '../src/people/calling';

const DAY = 1440, SEED = 77;
const { terrain } = startLand();
const nature = (o: Partial<Nature> = {}): Nature => ({ id: 'a', day: 'labourer', tags: [], traits: { openness: 0.8, extraversion: 0.7, neuroticism: 0.2 }, boldness: 1.2, trouble: 0, tie: 0, ...o });

test('adventuring calls the restless and loose, never a child or one a house depends on, and few at that', () => {
  assert.equal(urge(nature({ tags: ['child'] })).pull, 0);
  assert.equal(urge(nature({ day: 'smith' })).pull, 0);
  assert.ok(urge(nature()).pull > urge(nature({ tie: 1 })).pull, 'a spouse or child at home holds one back');
  assert.equal(urge(nature({ trouble: 3 })).why, 'cause');
  let took = 0;
  for (let d = 0; d < 1000; d++) if (takesItUp(SEED, nature(), d)) took++;
  assert.ok(took > 5 && took < 200, `some mornings, not most (${took} of 1000)`);
  assert.equal(roomFor(199), 3);
  assert.equal(roomFor(25), 0);
});

test('a bad wound or a name made ends it; the strongest camps wait until one has won some', () => {
  const c: Calling = { since: 0, why: 'coin', ventures: 2, won: 0, hurt: 2 };
  assert.equal(givesItUp(SEED, nature(), c, 3), 'hurt');
  assert.equal(givesItUp(SEED, nature(), { ...c, hurt: 0, won: 9, ventures: 9 }, 3), 'made_name');
  const wilds = [{ place: 'at:1,1', foe: 'troll', level: 4, far: 200 }, { place: 'at:2,2', foe: 'goblin', level: 1, far: 600 }];
  for (let d = 0; d < 40; d++) {
    const o = chooseOuting(SEED, 'a', { ...c, hurt: 0 }, d, d * DAY, 1, wilds, (f) => (f === 'troll' ? 0.9 : 0.55));
    if (o) assert.equal(o.place, 'at:2,2', 'a beginner does not go against a troll');
  }
  assert.equal(chooseOuting(SEED, 'a', { ...c, mending: 5 * DAY }, 2, 2 * DAY, 1, wilds, () => 0.5), null, 'not while mending');
});

test('one who took it up goes out to a camp by day, comes back, and their house hears how it went', () => {
  const town = terrain.town('town:start')!;
  const folk = castOf(SEED, { id: 'town:start', plan: town.plan }, classic).filter((d) => !d.tags.includes('child') && d.day !== 'carter').slice(0, 8);
  const [cx, cz] = town.plan.centre;
  const camp = { place: `at:${(cx + 260).toFixed(2)},${cz.toFixed(2)}`, x: cx + 260, z: cz, foe: 'goblin', level: 1 };
  const world: SocietyWorld = {
    rain: () => 0, light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x, z) => terrain.height(x, z),
    camps: (x, z) => [{ ...camp, far: Math.hypot(camp.x - x, camp.z - z) }],
  };
  const s = new Society(SEED, town, folk, world, 0);
  // (Whoever would go out the first morning, so the test is short.)
  const fresh: Calling = { since: 0, why: 'restless', ventures: 0, won: 0, hurt: 0 };
  const who = folk.find((d) => chooseOuting(SEED, d.id, fresh, 0, 400, 1.5, [{ ...camp, far: 260 }], () => 0))?.id ?? folk[0].id;
  const mine = folk.find((d) => d.id === who)!;
  s.advance(60);
  s.takeUpAdventuring(who, 'restless', 60);
  const at = s.community.belief(folk.find((d) => d.id !== who && d.home.building === mine.home.building)?.id ?? who, { predicate: 'took_up', args: { who } }, 60);
  assert.ok(at, 'said at home');
  let out = false, t = 120;
  for (; t <= 6 * DAY && !(s.calling(who)?.ventures); t += 30) {
    s.advance(t);
    if (s.whereabouts(who, t).activity === 'delve') out = true;
  }
  const c = s.calling(who) ?? null;
  assert.ok(out, 'they were out at the camp');
  assert.ok(c === null || c.ventures >= 1, 'and back with an outcome');
  const end = t + 600;
  s.advance(end);
  const heard = s.community.beliefs(who, { predicate: c && c.won ? 'beat' : c && c.hurt ? 'wounded' : 'fight_at' }, end);
  assert.ok(heard.length, 'they know how it went');
  const again = new Society(SEED, town, folk, world, 0, s.snapshot());
  assert.deepEqual(again.calling(who), s.calling(who), 'saved and restored');
});

test('two who like each other go out together, and one leaves when someone of their house is taken', () => {
  const town = terrain.town('town:start')!;
  const all = castOf(SEED, { id: 'town:start', plan: town.plan }, classic).filter((d) => d.day !== 'carter');
  const [cx, cz] = town.plan.centre;
  const camp = { place: `at:${(cx + 260).toFixed(2)},${cz.toFixed(2)}`, x: cx + 260, z: cz, foe: 'goblin', level: 1 };
  const world: SocietyWorld = {
    rain: () => 0, light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x, z) => terrain.height(x, z),
    camps: (x, z) => [{ ...camp, far: Math.hypot(camp.x - x, camp.z - z) }],
  };
  // Two grown friends of different houses, each with someone at home (a fixture: whoever the cast makes so).
  const grown = all.filter((d) => !d.tags.includes('child'));
  const pair = grown.flatMap((a) => a.knows.filter((k) => k.liking > 0.3 && !k.ties.includes('household') && !k.ties.includes('kin')).map((k) => [a, grown.find((b) => b.id === k.other)] as const))
    .find(([a, b]) => b && b.knows.some((k) => k.other === a.id && k.liking > 0.3) && all.some((o) => o.id !== a.id && o.home.building === a.home.building))!;
  const [a, b] = [pair[0], pair[1]!];
  const kin = all.find((o) => o.id !== a.id && o.home.building === a.home.building)!;
  const folk = [a, b, kin];
  const s = new Society(SEED, town, folk, world, 0);
  s.takeUpAdventuring(a.id, 'restless', 10);
  s.takeUpAdventuring(b.id, 'restless', 10);
  let t = 60, together = false;
  for (; t <= 8 * DAY && !together; t += 60) {
    s.advance(t);
    const p = s.partyOf(a.id);
    together = !!p && p.includes(b.id);
  }
  assert.ok(together, 'they threw in together');
  assert.ok(s.community.belief(b.id, { predicate: 'joined' }, t), 'and both know it');
  // Someone of the house taken: word of it calls them home from the party next morning.
  const w = s.whereabouts(kin.id, t);
  s.take(kin.id, 'goblin', w.x + 30, w.z, t);
  s.community.witness(a.id, `taken:${kin.id}:${Math.round(t * 60)}`, { sense: 'hearing', time: t });
  const next = (Math.floor(t / DAY) + 1) * DAY + 8 * 60;
  s.advance(next);
  assert.ok(s.community.belief(a.id, { predicate: 'taken', args: { who: kin.id } }, next), 'they heard');
  {
    assert.equal(s.partyOf(a.id), null, 'called home');
    assert.ok(s.community.belief(b.id, { predicate: 'left', args: { who: a.id } }, next), 'the other knows why');
  }
  const again = new Society(SEED, town, folk, world, 0, s.snapshot());
  assert.deepEqual(again.partyOf(b.id), s.partyOf(b.id), 'saved and restored');
});

test('asked along by the hero, an adventurer may come, goes with them, and goes home at nightfall saying so', () => {
  const town = terrain.town('town:start')!;
  const folk = castOf(SEED, { id: 'town:start', plan: town.plan }, classic).filter((d) => !d.tags.includes('child') && d.day !== 'carter').slice(0, 6);
  const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z), camps: () => [] };
  const s = new Society(SEED, town, folk, world, 0);
  const who = folk[1].id;
  assert.equal(s.mayAskAlong(who, 600), false, 'one who does not adventure is not asked');
  s.takeUpAdventuring(who, 'fame', 600);
  let t = 600, yes = false;
  for (; t < 1000 && !yes; t += 7) yes = s.askAlong(who, t);
  assert.ok(yes, 'some time they say yes');
  s.advance(t + 30);
  assert.deepEqual(s.followers, [who]);
  assert.equal(s.people.get(who).now(t + 30).activity, 'follow');
  assert.equal(s.whereabouts(who, t + 30).hidden, false, `out with the hero, never kept indoors where they were asked (${s.whereabouts(who, t + 30).view.place})`);
  assert.notEqual(new Talks(s, classic.talk!, 5).withHero(who, t + 30).open(t + 30).moment, 'busy', 'one along with the hero talks with them');
  // A fight they stood in, won: a word from them at once, and on with the hero.
  s.wonWithHero(who, t + 31);
  assert.equal(s.people.get(who).now(t + 31).activity, 'won_beside');
  assert.equal(new Talks(s, classic.talk!, 5).bark(who, t + 31, 'tick')?.moment, 'wonBeside');
  s.advance(t + 40);
  assert.equal(s.people.get(who).now(t + 40).activity, 'follow', 'with the hero again');
  // One of another place got free at a camp before their eyes: a word from them too, and they think the better of the hero.
  const liked = s.community.relation(who, 'hero', t + 41)?.liking ?? 0;
  s.sawHeroFree(t + 41);
  assert.equal(s.people.get(who).now(t + 41).activity, 'freed_beside');
  assert.equal(new Talks(s, classic.talk!, 5).bark(who, t + 41, 'tick')?.moment, 'freedBeside');
  assert.ok((s.community.relation(who, 'hero', t + 41)?.liking ?? 0) > liked);
  s.advance(t + 50);
  assert.equal(s.people.get(who).now(t + 50).activity, 'follow');
  const night = 21 * 60 + 35;
  s.advance(night);
  assert.deepEqual(s.followers, [], 'home at nightfall');
  assert.equal(s.people.get(who).now(night).activity, 'leave_night', 'saying so as they go');
  assert.ok(s.community.belief(who, { predicate: 'left', args: { who, with: 'hero' } }, night));
  s.advance(night + 30);
  assert.notEqual(s.people.get(who).now(night + 30).activity, 'follow');
});

test('the hero fallen is found, brought into a house with an open door and the finder stays by them; it is talked of', () => {
  const town = terrain.town('town:start')!;
  const folk = castOf(SEED, { id: 'town:start', plan: town.plan }, classic).filter((d) => d.day !== 'carter').slice(0, 20);
  const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z), camps: () => [] };
  const s = new Society(SEED, town, folk, world, 0);
  const [cx, cz] = town.plan.centre;
  const n = s.nurseHero(`at:${cx + 400},${cz}`, 15 * 60);
  assert.ok(n, 'someone finds them');
  assert.ok(n.place.startsWith('home:') && s.placeOf(n.place).inside !== undefined, 'in a house one can see into');
  assert.ok(s.insideAt(n.x, n.z), 'and the hero comes to inside it, not on the doorstep');
  s.advance(15 * 60 + 10);
  const v = s.people.get(n.who).now(15 * 60 + 10);
  assert.equal(v.activity, 'nurse');
  assert.ok(s.community.belief(n.who, { predicate: 'brought_in', args: { who: n.who, whom: 'hero' } }, 15 * 60 + 10));
  s.advance(17 * 60);
  assert.notEqual(s.people.get(n.who).now(17 * 60).activity, 'nurse', 'and back to their day after');
});

test('someone whose own is taken goes up to the hero near and asks for help, once, and may come along with them', () => {
  const town = terrain.town('town:start')!;
  const all = castOf(SEED, { id: 'town:start', plan: town.plan }, classic).filter((d) => d.day !== 'carter');
  const home = all.find((d) => !d.tags.includes('child') && all.some((o) => o.id !== d.id && o.home.building === d.home.building && o.knows.some((k) => k.other === d.id && k.ties.includes('kin'))))!;
  const kin = all.find((o) => o.id !== home.id && o.home.building === home.home.building && o.knows.some((k) => k.other === home.id && k.ties.includes('kin')))!;
  const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) };
  const s = new Society(SEED, town, [home, kin, ...all.filter((d) => d !== home && d !== kin).slice(0, 4)], world, 0);
  s.advance(9 * 60);
  const w = s.whereabouts(home.id, 9 * 60);
  s.take(home.id, 'goblin', w.x + 30, w.z, 9 * 60);
  s.community.witness(kin.id, `taken:${home.id}:${9 * 60 * 60}`, { sense: 'hearing', time: 9 * 60 });
  let t = 9 * 60 + 5, ask = null;
  for (; t < 14 * 60 && !ask; t += 5) { s.advance(t); ask = s.wouldAskHero(kin.id, t); }
  assert.ok(ask && ask.who === home.id && ask.by === 'goblin', 'they would ask the hero about the one taken');
  s.askHero(kin.id, ask.who, ask.by, t);
  s.advance(t + 1);
  assert.equal(s.people.get(kin.id).now(t + 1).activity, 'ask_hero');
  assert.deepEqual(s.askingAbout(kin.id, t + 1), { who: home.id, by: 'goblin' });
  assert.ok(s.mayAskAlong(kin.id, t + 1), 'the hero may ask them along');
  assert.equal(s.wouldAskHero(kin.id, t + 20), null, 'asked once');
  let yes = false;
  let u = t + 2;
  for (; u < t + 12 && !yes; u++) yes = s.askAlong(kin.id, u);
  assert.ok(yes, 'and come along');
  // (The asking is over once they go along: they follow, not stand on where they asked.)
  for (const m of [1, 15, 40]) assert.equal(s.people.get(kin.id).now(u + m).activity, 'follow', `still following after ${m} minutes`);
});

test('one asked along indoors comes out with the hero, never kept hidden in the room they were asked in', () => {
  const town = terrain.town('town:start')!;
  const folk = castOf(SEED, { id: 'town:start', plan: town.plan }, classic).filter((d) => !d.tags.includes('child') && d.day !== 'carter').slice(0, 6);
  const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z), camps: () => [] };
  const s = new Society(SEED, town, folk, world, 0);
  let asked = -1;
  for (const d of folk) {
    s.takeUpAdventuring(d.id, 'fame', 300);
    for (let t = 300; t < 1300 && asked < 0; t += 5) if (s.whereabouts(d.id, t).hidden && s.askAlong(d.id, t)) asked = t;
    if (asked >= 0) {
      assert.equal(s.whereabouts(d.id, asked + 1).activity, 'follow');
      assert.equal(s.whereabouts(d.id, asked + 1).hidden, false, `${d.id} at ${s.whereabouts(d.id, asked + 1).view.place}`);
      return;
    }
  }
  assert.fail('nobody indoors said yes');
});
