import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { Society } from '../src/people/society';
import { offerSpots } from '@futuremagic/things';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
// (Careless people, so that a day and a half show it all: most of them drop something each day.)
(town as { inn: unknown }).inn = { ...town.inn!, notices: { ...town.inn!.notices!, chance: 0.7 } };
const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };
/** The open houses' people and one in three of the rest. */
const FOLK = classic.inhabitants!.filter((d, i) => d.home.building === 'smithy' || d.home.building === 'inn' || i % 3 === 0);

test('a lost thing goes on the inn\'s board: pinned by its owner with the day, read by others, taken down once it is back', () => {
  const s = new Society(1234, town, FOLK, world, 0);
  const posted = new Map<string, { author: string; about: string; posted: number }>();
  // (Three days: a thing is dropped on the way somewhere, missed, looked for, and asked after; most of a day is spent at work in the yard.)
  for (let t = 0; t <= 3 * 1440; t += 60) {
    s.advance(t);
    for (const n of s.things.find({}).filter((x) => x.kind === 'notice' && x.state.author !== undefined && x.state.wants === undefined)) {
      // (A lost thing's notice: not one for hands wanted, which is about a house.)
      posted.set(n.id, { author: String(n.state.author), about: String(n.state.about), posted: Number(n.state.posted) });
      // On the board, by whoever lost the thing, from a day when they had already missed it.
      const lost = s.things.get(String(n.state.about));
      assert.equal(lost.owner, n.state.author);
      assert.ok(Number(n.state.posted) >= Number(lost.state.known) && Number(lost.state.known) >= Number(lost.state.lost));
      assert.ok(s.things.kindOf(n.on!).id === 'notice-board', n.on);
    }
  }
  assert.ok(posted.size >= 2, `${posted.size} notices`);
  // Others know of them (read at the board, or told over a mug).
  const others = [...s.residents.keys()].filter((id) => s.community.beliefs(id, { predicate: 'notice_of' }, s.now).some((b) => b.atom.args.author !== id));
  assert.ok(others.length >= 3, others.join(' '));
  // One whose thing came back is done with (marked, or taken down when next by); none is up for a thing its owner knows is back.
  const down = [...posted].filter(([id]) => !s.things.has(id) || s.things.get(id).state.settled !== undefined);
  assert.ok(down.length >= 1 && down.every(([, p]) => s.things.get(p.about).state.holder === p.author || Number(s.things.get(p.about).state.given) > 0), JSON.stringify(down));
  for (const n of s.things.find({}).filter((x) => x.kind === 'notice' && x.state.author !== undefined && x.state.wants === undefined)) assert.ok(s.things.get(String(n.state.about)).state.told === undefined || n.state.settled !== undefined);
});

test('when the night\'s mugs still wait in the morning the innkeeper asks for hands on the board, and someone who reads it takes the work on', () => {
  const s = new Society(77, town, FOLK, world, 0);
  const inn = [...town.furnished().open.values()].find((h) => h.building.kind === 'inn')!;
  // A busy night: a dozen mugs still on the tables in the morning.
  s.advance(9 * 60 + 55);
  const tables = s.things.find({ area: inn.room }).filter((x) => x.kind === 'long-table');
  for (let i = 0; i < 12; i++) {
    const tb = tables[i % tables.length];
    s.things.create('mug', { x: tb.x + ((i % 3) - 1) * 0.5, y: tb.y + 0.764, z: tb.z, yaw: 0, area: inn.room, on: tb.id, level: 0 });
  }
  let call: string | undefined;
  for (let t = 10 * 60; t <= 2 * 1440 && !Object.keys(s.snapshot().hires ?? {}).length; t += 60) {
    s.advance(t);
    call ??= s.things.find({ area: inn.room }).find((x) => x.kind === 'notice' && x.state.wants !== undefined)?.id;
  }
  assert.ok(call, 'a call for hands went up');
  const hires = s.snapshot().hires ?? {};
  const [hand] = Object.keys(hires);
  assert.ok(hand && hires[hand].includes('inn-staff'), JSON.stringify(hires));
  assert.ok(!['tamsin', 'corwin', 'aldo'].includes(hand));
  // From then on they are offered the inn's work, as its hands are (once a spot of it is free: within the hour).
  let offered = false;
  const from = s.now;
  for (let t = from; t <= from + 60 && !offered; t += 5) { s.advance(t); offered = s.opportunities(hand, t).some((o) => o.activity === 'help'); }
  assert.ok(offered, 'the inn\'s work is theirs to do');
});

test('one reads the inn\'s board, or takes a coat off the pegs, standing on the floor before it, not up at its height', () => {
  const s = new Society(5, town, FOLK, world, 0);
  const inn = [...town.furnished().open.values()].find((h) => h.building.kind === 'inn')!;
  const floor = inn.building.floorY + inn.plan.storeys[0].y;
  const hung = s.things.find({ area: inn.room }).filter((x) => s.things.kindOf(x).place?.stand === 'hang' && s.things.kindOf(x).offers.length);
  assert.ok(hung.some((x) => x.kind === 'notice-board'), hung.map((x) => x.kind).join(' '));
  for (const t of hung) s.things.kindOf(t).offers.forEach((o, oi) => offerSpots(s.things.kindOf(t), o).forEach((_, i) => {
    const p = s.placeOf(`spot:${t.id}|${oi}|${i}`);
    assert.ok(Math.abs(p.y - floor) < 0.05, `${t.id} spot ${i}: feet ${(p.y - floor).toFixed(2)} m over the floor (it hangs ${(t.y - floor).toFixed(2)} m up)`);
  }));
});
