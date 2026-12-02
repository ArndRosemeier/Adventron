import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overHead } from '../src/people/overHead';
import { cast } from '../src/setting/classic/cast';
import { inhabitants } from '../src/setting/classic/inhabitants';

const rule = cast.overHead;

test('over a head: the name always; what one does only when the hero has dealings with it', () => {
  const brannoc = inhabitants.find((d) => d.id === 'brannoc')!;
  assert.deepEqual(overHead(brannoc, false, rule), { name: 'Brannoc', what: 'Smith' });
  // Kin of a trade, and a trade the hero has no dealings with: the name alone.
  assert.deepEqual(overHead({ name: 'Wenna', known: "the smith's girl", tags: ['smith', 'woman'] }, false, rule), { name: 'Wenna' });
  assert.deepEqual(overHead({ name: 'Odo', known: 'the farmer', tags: ['farmer', 'man'] }, false, rule), { name: 'Odo' });
  assert.deepEqual(overHead({ name: 'Mara', known: 'the herbwife', tags: ['herbalist', 'woman'] }, false, rule), { name: 'Mara', what: 'Herbwife' });
  // One who adventures is named so, whatever their trade.
  assert.deepEqual(overHead({ name: 'Odo', known: 'the farmer', tags: ['farmer', 'man'] }, true, rule), { name: 'Odo', what: 'Adventurer' });
});
