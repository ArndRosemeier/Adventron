import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TownPlan } from '@futuremagic/settlement';
import { townPlaces } from '../src/world/places';
import { classic } from '../src/setting/classic/index';

const house = (id: number, kind: string, x: number, trade = '') => ({ id, kind, trade, door: [x, 0, 0] });
const plan = { buildings: [house(0, 'house', 0), house(1, 'smithy', 10), house(2, 'inn', 20), house(3, 'hall', 30, 'harbourmaster'), house(4, 'smithy', 40)] } as unknown as TownPlan;

test('the map names the smith\'s home by his name at its door, and the houses everyone knows once each', () => {
  const p = townPlaces([{ id: 'town:start', plan }, { id: 'village:0', plan }], classic.inhabitants!);
  const homes = p.filter((x) => x.kind === 'home');
  // The harbourmaster's hall by his name, the smithy by the smith's, the inn by its keeper's; the plain house the watch captain lives in is no sign.
  assert.deepEqual(homes.map((h) => [h.label, h.x]), [["Brannoc's smithy", 10], ["Osric's harbour hall", 30], ["Tamsin's inn", 20]]);
  assert.deepEqual(p.filter((x) => x.id.startsWith('town:start')).map((x) => x.label), ["Brannoc's smithy", "Osric's harbour hall", "Tamsin's inn", 'Smithy']);
  // Another town has no one the setting knows: its smithies are only smithies.
  assert.equal(p.filter((x) => x.id.startsWith('village:0') && x.label === 'Smithy').length, 2);
});
