import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Things, chances, describe } from '@futuremagic/things';
import { interiorBlocked, planInterior, roomPath, type Fixture, type TownBuilding } from '@futuremagic/settlement';
import { furnish, homeCatalogue, toLocalOf } from '../src/world/furnish';
import { homes } from '../src/setting/classic/homes';

// The start town's smithy as its plan lays it out (seed 'adventron'), on flat ground at its foot.
const B: TownBuilding = {
  id: 47, kind: 'smithy', trade: 'smith', cx: 48.155782737272446, cz: 8409.247741288249, hu: 6.611091789789498, hv: 3.6107560627162454,
  angle: 0.8410381714015212, vx: -0.7453356593756622, vz: 0.666689399093046, poly: [], floors: 1, floorH: 2.806209070677869, wall: 'plaster',
  roof: 'gable', ridgeAlongU: false, cover: 'thatch', pitch: 1.185054222145118, floorY: 13.89910945045872, groundY: 12.337249807805613,
  attached: false, door: [51.51781008155982, 8406.240468039341, -0.7297581553933755], household: 2, seed: 3094067379,
};
const OUT: Fixture[] = [
  { id: 179, kind: 'anvil', x: 52.584513120108696, z: 8407.433005094343, yaw: 2.4118344981964177, building: 47 },
  { id: 180, kind: 'quench', x: 53.38454039902035, z: 8408.327407885592, yaw: 2.4118344981964177, building: 47 },
  { id: 181, kind: 'woodpile', x: 44.57015469517237, z: 8412.455021356884, yaw: -0.7297581553933755, building: 47 },
  { id: 182, kind: 'garden', x: 42.48321484892052, z: 8414.321751674344, yaw: 2.4118344981964177, building: 47 },
];
const lay = () => {
  const things = new Things(homeCatalogue(homes));
  const f = furnish(things, 'town:start', B, planInterior(B, { hatch: false, hall: false }), OUT, homes, () => 12.4, 1234);
  return { things, f };
};
const { things, f } = lay();
const smith = { id: 'brannoc', tags: ['smith', 'adult'], groups: [f.household], needs: { work: 0.8, rest: 0.5, sleep: 0.2, hunger: 0.3 } };
const daughter = { id: 'daughter', tags: ['child'], groups: [f.household], needs: { work: 0.8, rest: 0.5, sleep: 0.2, hunger: 0.3 } };
const stranger = { id: 'stranger', tags: ['adult'], needs: { rest: 0.9, sleep: 0.9 } };
const at = (u: typeof smith | typeof stranger) => ({ ...u, x: B.door[0], z: B.door[1] });

test('the forge offers work to a smith and a stool a rest to anyone, read from the tags alone', () => {
  const forSmith = chances(things, at(smith), { t: 480 });
  assert.ok(forSmith.some((c) => c.activity === 'light the forge' && c.thing.startsWith('forge:')), 'the cold forge: light it');
  assert.ok(forSmith.some((c) => c.activity === 'hammer at the anvil' && c.thing.startsWith('yard-anvil:')), 'the anvil before the door');
  assert.ok(forSmith.some((c) => c.activity === 'hammer at the anvil' && c.thing.startsWith('anvil:')), 'the anvil inside');
  const forDaughter = chances(things, at(daughter), { t: 480 });
  assert.ok(!forDaughter.some((c) => c.thing.startsWith('forge:') || c.activity === 'hammer at the anvil'), 'not a smith: no smithing');
  assert.ok(forDaughter.some((c) => c.activity === 'sleep' && c.thing.startsWith('cot#')), 'her own bed');
  const forStranger = chances(things, at(stranger), { t: 480 });
  assert.ok(forStranger.some((c) => c.activity === 'sit' && c.thing.startsWith('stool#')), 'a stool: a rest for anyone');
  assert.ok(!forStranger.some((c) => c.activity === 'sleep'), 'their beds are theirs');
  assert.ok(chances(things, at(stranger), { t: 480, trespass: true }).some((c) => c.activity === 'sleep' && !c.lawful), 'unless one trespasses');
});

test('the smithy is furnished for two: her bed, a table and stools, shelves, all inside its walls and drawn', () => {
  for (const k of ['cot', 'table', 'stool', 'shelf']) assert.ok(things.find({ area: f.room }).some((t) => t.kind === k), `a ${k}`);
  assert.equal(things.find({ area: f.room }).filter((t) => t.kind === 'stool').length, 2);
  const S = f.plan.storeys[0];
  for (const t of things.find({ area: f.room })) {
    const [a, b] = toLocalOf(B, t.x, t.z);
    assert.ok(a > S.a0 && a < S.a1 && b > S.b0 && b < S.b1, `${t.id} inside`);
    assert.equal(t.owner, f.household);
  }
  // Drawn as the plan's fittings: the plan holds them, and a body cannot walk through her bed.
  const cot = things.find({ area: f.room }).find((t) => t.kind === 'cot')!;
  const [ca, cb] = toLocalOf(B, cot.x, cot.z);
  assert.ok(f.plan.fixtures.length > planInterior(B, { hatch: false, hall: false }).fixtures.length);
  assert.ok(interiorBlocked(f.plan, ca, cb, 0.3));
});

test('from the door a body reaches every place the smithy offers inside', () => {
  const S = f.plan.storeys[0];
  for (const c of chances(things, { ...smith, x: B.door[0], z: B.door[1] }, { t: 480, trespass: true })) {
    if (things.get(c.thing).area !== f.room) continue;
    const to = toLocalOf(B, c.x, c.z);
    assert.ok(roomPath(f.plan, S.entry, to, 0, 0.3, 1.2), `${c.activity} at ${c.thing}`);
  }
});

test('the same seed furnishes it the same; its things are named so a listener can pick them out', () => {
  assert.deepEqual(lay().things.snapshot(), things.snapshot());
  const yardAnvil = things.find({ area: f.yard }).find((t) => t.kind === 'yard-anvil')!;
  assert.match(describe(things, yardAnvil.id).text, /anvil/);
});
