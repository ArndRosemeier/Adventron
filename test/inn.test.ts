import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Things, begin, chances, finish, offerSpots, spotPose, type User } from '@futuremagic/things';
import { planInterior, roomPath, type TownBuilding } from '@futuremagic/settlement';
import { homeCatalogue, toLocalOf } from '../src/world/furnish';
import { furnishInn } from '../src/world/inn';
import { homes } from '../src/setting/classic/homes';
import { inn } from '../src/setting/classic/inn';

// Two start towns' inns as their plans lay them out: the hearth on a side wall (seed 'adventron'), on the back (br7guo).
const SIDE = {
  id: 23, kind: 'inn', trade: 'innkeeper', cx: 195.413225072552, cz: 8587.021722356609, hu: 4.291180205531287, hv: 4.954628434893675, angle: 2.853872615506858,
  vx: -0.28376672423234545, vz: -0.9588933445479972, poly: [], floors: 2, floorH: 2.8393252401147038, wall: 'stone', roof: 'gable', ridgeAlongU: true, cover: 'thatch',
  pitch: 1.3754865627270192, floorY: 1.4366854505724673, groundY: 0.8679833510155383, doorGroundY: 1.4, attached: true, door: [197.07457380511931, 8592.63568659763, 1.283076288711961],
  household: 4, seed: 3179687790, doorLanding: 1.05,
} as TownBuilding;
const BACK = {
  id: 18, kind: 'inn', trade: 'innkeeper', cx: 7637.5771322442415, cz: -11580.759723916739, hu: 4.696159608755339, hv: 6.565859373612329, angle: 3.1359013859455365,
  vx: -0.005691236920446565, vz: -0.9999838047800149, poly: [], floors: 4, floorH: 2.7295273827621713, wall: 'plaster', roof: 'gable', ridgeAlongU: false, cover: 'tile',
  pitch: 0.858087074989453, floorY: 17.588885236346613, groundY: 14.358785942682468, doorGroundY: 14.358785942682468, attached: false,
  door: [7637.619622218752, -11573.293985454362, 1.5651050591506397], household: 4, seed: 3110413160,
} as TownBuilding;

const lay = (b: TownBuilding, seed = 77) => {
  const things = new Things(homeCatalogue(homes, inn.kinds));
  const f = furnishInn(things, 'town:start', b, planInterior(b, { hatch: false, hall: false }), inn, () => b.groundY, seed);
  return { things, f };
};
const count = (things: Things, room: string, kind: string) => things.find({ area: room }).filter((t) => t.kind === kind).length;

// (The fewest long tables each lays: the side-hearth inn is a small one, as inns were before they were grown (town.ts
// GROW), and a way kept behind every bench by a wall leaves room for two there.)
for (const [name, B, least] of [['hearth on a side wall', SIDE, 2], ['hearth on the back wall', BACK, 3]] as const) {
  test(`the inn's taproom (${name}): bar, shelves and fire, long tables with a bench either side, all inside, none in another, the door clear`, () => {
    const { things, f } = lay(B);
    for (const k of ['bar', 'back-shelf', 'hearth', 'notice-board', 'peg-rail']) assert.equal(count(things, f.room, k), 1, k);
    const tables = count(things, f.room, 'long-table');
    assert.ok(tables >= least, `${tables} tables`);
    assert.equal(count(things, f.room, 'bench'), 2 * tables);
    const S = f.plan.storeys[0];
    const floor = things.find({ area: f.room }).filter((t) => t.on === undefined && things.kindOf(t).solid !== false && things.kindOf(t).place?.stand !== 'hang');
    const boxes = floor.map((t) => {
      const k = things.kindOf(t), [a, b] = toLocalOf(B, t.x, t.z);
      const along = Math.abs(Math.sin(t.yaw - Math.atan2(B.vx, B.vz))) > 0.7;
      const [ha, hb] = along ? [k.size!.d / 2, k.size!.w / 2] : [k.size!.w / 2, k.size!.d / 2];
      return { id: t.id, a, b, ha, hb };
    });
    for (const p of boxes) {
      assert.ok(p.a - p.ha > S.a0 - 0.05 && p.a + p.ha < S.a1 + 0.05 && p.b - p.hb > S.b0 - 0.05 && p.b + p.hb < S.b1 + 0.05, `${p.id} inside the walls`);
      for (const q of boxes) if (q.id < p.id) assert.ok(!(Math.abs(p.a - q.a) < p.ha + q.ha - 0.02 && Math.abs(p.b - q.b) < p.hb + q.hb - 0.02), `${p.id} in ${q.id}`);
    }
    // Every seat's own place on it can be walked to from the door (from the free floor beside it, behind a bench by
    // a wall too, not only round its end).
    for (const t of floor.filter((x) => things.is(x, 'seat'))) {
      const k = things.kindOf(t);
      for (const o of k.offers) offerSpots(k, o).forEach((_, i) => {
        const sp = spotPose(t, k, o, i);
        assert.ok(roomPath(f.plan, [0, S.b0 + 0.4], toLocalOf(B, sp.x, sp.z)) !== null, `${t.id} spot ${i} reached`);
      });
    }
    // Every bench and stool can be walked to from the door.
    const door: [number, number] = [0, S.b0 + 0.4];
    for (const t of floor.filter((x) => things.is(x, 'seat'))) {
      // (From the floor beside it: it is itself a block.)
      const [a, b] = toLocalOf(B, t.x, t.z);
      assert.ok([[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([da, db]) => roomPath(f.plan, door, [a + da, b + db]) !== null), `${t.id} reached`);
    }
    // Drawn: the plan's own counter, tables and benches are gone from what the plan draws; its stairs stay.
    assert.ok(!f.drawn!.fixtures.some((x) => x.storey === 0 && ['counter', 'table', 'bench', 'barrel'].includes(x.kind)));
    assert.equal(f.drawn!.fixtures.filter((x) => x.kind === 'stair').length, planInterior(B, { hatch: false, hall: false }).fixtures.filter((x) => x.kind === 'stair').length);
  });
}

test('nothing hangs across the doorway: the board and the pegs are on the wall beside it, never over the opening', () => {
  for (const B of [SIDE, BACK]) for (let seed = 1; seed <= 12; seed++) {
    const { things, f } = lay(B, seed);
    const S = f.plan.storeys[0];
    for (const t of things.find({ area: f.room }).filter((x) => things.kindOf(x).place?.stand === 'hang' || things.kindOf(x).place?.stand === 'wall')) {
      const [a, bb] = toLocalOf(B, t.x, t.z), w = things.kindOf(t).size!.w;
      if (bb > S.b0 + 0.4) continue; // not on the front wall
      assert.ok(Math.abs(a) >= f.plan.doorW + w / 2 - 0.01, `${t.kind} (seed ${seed}) at ${a.toFixed(2)} over the doorway (half ${f.plan.doorW.toFixed(2)})`);
    }
  }
});

test('the same seed lays the same taproom, another seed dresses it differently', () => {
  const a = JSON.stringify(lay(SIDE).things.snapshot()), b = JSON.stringify(lay(SIDE).things.snapshot());
  assert.equal(a, b);
  assert.notEqual(a, JSON.stringify(lay(SIDE, 78).things.snapshot()));
});

test('mugs stay where drinkers left them until someone who serves there clears them', () => {
  const { things, f } = lay(SIDE);
  // Whoever serves there is of the house.
  const staff: User = { id: 'aldo', tags: ['inn-staff', 'adult'], groups: [f.household], x: 0, z: 0 };
  const table = things.find({ area: f.room }).find((t) => t.kind === 'long-table')!;
  const on = () => things.find({ on: table.id }).filter((t) => things.is(t, 'vessel')).map((t) => t.id).sort();
  const before = on();
  // Six drinkers in an evening at one table: each leaves a mug (most of the time) where they sat.
  for (let i = 0; i < 6; i++) {
    const who: User = { id: `drinker${i}`, tags: ['adult'], x: table.x, z: table.z, needs: { company: 1 } };
    const c = chances(things, who, { t: i * 60, among: [table.id], activity: 'drink' }).find((x) => x.spot === i)!;
    assert.ok(begin(things, who, c, i * 60));
    finish(things, who, c, i * 60 + 50, 1234);
  }
  const left = on();
  assert.ok(left.length > before.length, 'mugs left');
  // Nobody but those who serve there clears a table; the mugs stay all night.
  assert.deepEqual(chances(things, { id: 'brannoc', tags: ['smith', 'adult'], x: table.x, z: table.z }, { t: 600, among: [table.id], activity: 'clear the table' }), []);
  assert.deepEqual(on(), left);
  const c = chances(things, { ...staff, x: table.x, z: table.z }, { t: 600, among: [table.id], activity: 'clear the table' })[0];
  assert.ok(c, 'a table with mugs on it: theirs to clear');
  assert.ok(begin(things, staff, c, 600));
  assert.deepEqual(finish(things, staff, c, 604, 1).gone.sort(), left);
  assert.deepEqual(on(), []);
  assert.deepEqual(chances(things, { ...staff, x: table.x, z: table.z }, { t: 610, among: [table.id], activity: 'clear the table' }), [], 'nothing left to clear');
});
