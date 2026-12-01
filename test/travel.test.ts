import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '@futuremagic/mind';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { castOf } from '../src/people/cast';
import { Society, type SocietyWorld } from '../src/people/society';
import { Journeys, travelWorld, type Trip } from '../src/people/travel';
import { travelNet } from '../src/world/travelNet';
import type { InhabitantDef } from '../src/setting/contract';

const { terrain, layout } = startLand();
const DAY = 1440;
const SEED = 1234;
const net = travelNet(layout, terrain.towns.map((t) => ({ id: t.decision.id, near: (x: number, z: number, r: number) => t.near(x, z, r) })));
const cast = (id: string) => castOf(SEED, { id, plan: terrain.town(id)!.plan }, classic);
const TOWN = cast('town:start'), VILLAGE = cast('village:2');
const carter = TOWN.find((d) => d.day === 'carter')!;

test('the roads join every settlement, and each road leaves its settlement at its edge', () => {
  assert.deepEqual([...net.settlements].sort(), terrain.towns.map((t) => t.decision.id).sort());
  for (const a of net.settlements) {
    for (const b of net.joined(a)) {
      assert.ok(net.distance(a, b) > 100 && Math.abs(net.distance(a, b) - net.distance(b, a)) < 1e-6, `${a} to ${b} as far as back`);
      const e = net.exit(a, b)!;
      assert.ok(!terrain.town(a)!.near(e.x, e.z, 0), `${a}'s road to ${b} leaves its ground`);
      assert.ok(terrain.town(a)!.near(e.x, e.z, 400), `${a}'s road to ${b} leaves near it`);
    }
  }
});

test('travellers go on foot by day, one trip at a time, and the far villages are days away', () => {
  const people = new Map(terrain.towns.map((t) => [t.decision.id, cast(t.decision.id)]));
  const j = new Journeys(SEED, net, people);
  assert.ok(j.travels(carter.id), 'the carter takes to the road');
  assert.ok(j.visitors('town:start').length >= 5, 'folk come in to the town from the villages and farms');
  for (const town of net.settlements) {
    const trips = j.tripsAt(town, 0, 30 * DAY).filter((t) => t.home === town);
    const byWho = new Map<string, Trip[]>();
    for (const t of trips) (byWho.get(t.who) ?? byWho.set(t.who, []).get(t.who)!).push(t);
    for (const [who, list] of byWho) {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        assert.ok(t.leave < t.arrive && t.arrive <= t.depart && t.depart < t.back, `${t.id} in order`);
        // At a walk's pace: the road's length takes at least that long.
        assert.ok(t.arrive - t.leave >= net.distance(t.home, t.to) / 3.25 - 1, `${t.id} not faster than a walk`);
        if (i) assert.ok(list[i - 1].back < t.leave, `${who} home before setting out again`);
      }
    }
  }
  const far = j.tripsAt('village:0', 0, 30 * DAY).find((t) => t.home === 'village:0' && t.to === 'town:start');
  assert.ok(far && far.arrive - far.leave > DAY, 'from the far village to the town is more than a day');
});

/**
 * Two settlements, a few of their people each, and one carter's trip laid by hand (a fixture, not a story): what he
 * saw at home before setting out goes with him, and only with him.
 */
function pair(trips: readonly Trip[]) {
  const FOLK = (all: readonly InhabitantDef[], n: number) => all.filter((d) => d.day !== 'carter').slice(0, n);
  const folk = new Map<string, readonly InhabitantDef[]>([['town:start', [...FOLK(TOWN, 8), carter]], ['village:2', FOLK(VILLAGE, 10)]]);
  const societies = new Map<string, Society>();
  const travel = travelWorld({
    net,
    tripsAt: (town: string, t0: number, t1: number) => trips.filter((t) => (t.home === town || t.to === town) && t.back > t0 && t.leave <= t1),
    onTrip: (who: string, t: number) => trips.find((x) => x.who === who && x.leave <= t && t < x.back) ?? null,
    visitors: (town: string) => (town === 'village:2' ? [carter] : []),
  } as unknown as Journeys, (town) => societies.get(town) ?? null);
  const world: SocietyWorld = {
    rain: () => 0,
    light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
    height: (x, z) => terrain.height(x, z),
    travel,
  };
  for (const [id, people] of folk) societies.set(id, new Society(SEED, terrain.town(id)!, people, world, 0));
  return { town: societies.get('town:start')!, village: societies.get('village:2')! };
}

test('word goes with the carter to the village, as late as he comes, and back with what he heard there', () => {
  // (Shorter than the road on foot: a fixture.)
  const trip: Trip = { id: 'trip:test', who: carter.id, home: 'town:start', to: 'village:2', leave: 12 * 60, arrive: 17 * 60, depart: DAY + 6 * 60, back: DAY + 11 * 60 };
  const { town, village } = pair([trip]);
  // Something dreadful done before his eyes in town, the morning before he sets out.
  const at = 10 * 60;
  town.advance(at);
  const w = town.whereabouts(carter.id, at);
  const victim = town.inhabitants.find((d) => d.id !== carter.id)!.id;
  const saw = town.happen({ id: 'taken:test', atoms: [{ predicate: 'taken', args: { who: victim, by: 'goblin' } }], place: 'town:start', salience: 0.9 }, { x: w.x, y: w.y + 1.5, z: w.z, loud: 30 }, at);
  assert.ok(saw.includes(carter.id), 'the carter saw it');
  const knows = (s: Society, id: string, t: number) => s.community.belief(id, { predicate: 'taken', args: { who: victim } }, t) !== null;
  // On the road: gone from town, out of sight and hearing.
  town.advance(trip.leave + 6 * 60);
  assert.ok(town.whereabouts(carter.id).hidden && town.absent(carter.id, town.now), 'gone down the road');
  // Nobody in the village has it before he comes.
  village.advance(trip.arrive - 1);
  const villagers = village.inhabitants.map((d) => d.id);
  assert.equal(villagers.filter((id) => knows(village, id, trip.arrive - 1)).length, 0, 'nobody in the village knows before he comes');
  assert.ok(village.absent(carter.id, trip.arrive - 1), 'not yet in the village');
  village.advance(trip.depart + 180);
  assert.ok(knows(village, carter.id, trip.depart), 'he brought it');
  const told = villagers.filter((id) => knows(village, id, trip.depart));
  assert.ok(told.length >= 1, `someone in the village heard it from him (${told.length})`);
  for (const id of told) {
    const b = village.community.belief(id, { predicate: 'taken', args: { who: victim } }, trip.depart)!;
    assert.ok(b.evidence[0].via.includes(carter.id), 'through the carter');
    assert.ok(b.evidence[0].learnedAt >= trip.arrive, 'not before he came');
  }
  assert.ok(village.absent(carter.id, trip.depart + 180), 'gone again');
  // Home again: he is back in town, and the village's talk came with him.
  town.advance(trip.back + 120);
  assert.ok(!town.absent(carter.id, trip.back + 120), 'back in town');
  assert.deepEqual(audit(village.community).problems, []);
  assert.deepEqual(audit(town.community).problems, []);
  // Saved and restored, what he carried and who he is in the village stay.
  const again = new Society(SEED, terrain.town('village:2')!, village.inhabitants, { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) }, 0, village.snapshot());
  assert.ok(again.community.belief(carter.id, { predicate: 'taken', args: { who: victim } }, again.now));
  assert.deepEqual(Object.keys(town.snapshot().word ?? {}), ['trip:test:out']);
});
