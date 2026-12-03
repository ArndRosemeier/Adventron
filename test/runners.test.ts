/**
 * Foes that run (sim/creatures.ts): hurt past their nerve, a foe runs once, slowed by its wounds; come back, it fights
 * on to the end rather than running from every blow.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campFight } from './fightKit';

test('hurt past its nerve a foe runs once; come back, it fights on to the end', () => {
  const { d, foe, pose } = campFight(7);
  const blow = (damage: number) => d.den.wound(foe, { damage, outcome: 'hit', kind: 'blunt' } as never, pose);
  blow(foe.def.health * (foe.def.morale + 0.05));
  assert.equal(foe.state, 'flee', 'runs the first time');
  // Back in the fight, and struck again.
  foe.state = 'fight';
  blow(1);
  assert.notEqual(foe.state, 'flee', 'does not run again');
});

test('one that ran keeps its wounds, even back at home', () => {
  const { d, foe, pose } = campFight(8);
  d.den.wound(foe, { damage: foe.def.health * (foe.def.morale + 0.05), outcome: 'hit', kind: 'blunt' } as never, pose);
  const left = foe.health;
  foe.state = 'home';
  foe.calm = 100;
  for (let i = 0; i < 50; i++) (d.den as never as { heal(c: unknown, dt: number): void }).heal(foe, 1);
  assert.equal(foe.health, left);
});
