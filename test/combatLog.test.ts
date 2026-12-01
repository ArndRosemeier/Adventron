import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combatLine } from '../src/app/combatLog';
import type { Creature } from '../src/sim/creatures';

const goblin = { def: { name: 'goblin' } } as unknown as Creature;
const named = (id: string) => (id === 'cleave' ? 'Cleave' : undefined);

test('the combat log writes each blow given and taken, and how a fight ends', () => {
  assert.deepEqual(combatLine({ kind: 'struck', who: goblin, strike: { outcome: 'hit', damage: 7 }, ability: 'attack' }, named), { text: 'You hit the goblin for 7.', kind: 'mine' });
  assert.equal(combatLine({ kind: 'struck', who: goblin, strike: { outcome: 'crit', damage: 15 }, ability: 'cleave' }, named)!.text, 'Your cleave struck the goblin hard for 15.');
  assert.equal(combatLine({ kind: 'struck', who: goblin, strike: { outcome: 'miss', damage: 0 }, ability: 'attack' }, named)!.text, 'You missed the goblin.');
  assert.deepEqual(combatLine({ kind: 'hurt', by: goblin, strike: { outcome: 'hit', damage: 4 } }, named), { text: 'The goblin hit you for 4.', kind: 'theirs' });
  assert.equal(combatLine({ kind: 'hurt', by: goblin, strike: { outcome: 'block', damage: 1 } }, named)!.text, 'You blocked the goblin (1).');
  assert.equal(combatLine({ kind: 'killed', who: goblin, loot: { items: [], coins: 0 }, xp: 12, byHero: true } as never, named)!.text, 'The goblin falls to you (12 experience).');
  assert.equal(combatLine({ kind: 'fallen' }, named)!.text, 'You fall.');
  assert.equal(combatLine({ kind: 'quiet' }, named), null);
});
