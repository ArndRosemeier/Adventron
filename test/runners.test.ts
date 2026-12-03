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

test('one brawling with whoever came along with the hero does not heal while it fights them', () => {
  const { d, foe } = campFight(9);
  foe.health = foe.def.health * 0.4;
  foe.state = 'brawl';
  foe.calm = 100;
  for (let i = 0; i < 60; i++) (d.den as never as { heal(c: unknown, dt: number): void }).heal(foe, 1);
  assert.equal(foe.health, foe.def.health * 0.4);
});

test('a target that ran off out of reach is let go for one still fighting, or none', () => {
  const { d, foe, pose } = campFight(10);
  d.fight.pick(foe);
  d.den.wound(foe, { damage: foe.def.health * (foe.def.morale + 0.05), outcome: 'hit', kind: 'blunt' } as never, pose);
  assert.equal(foe.state, 'flee');
  foe.x = pose.x + 45; foe.z = pose.z;
  d.step(0.01, pose);
  assert.notEqual(d.fight.target, foe, `the runner is let go (${foe.state}, ${Math.hypot(foe.x - pose.x, foe.z - pose.z).toFixed(1)} m)`);
  if (!d.den.fighting.length) assert.equal(d.fight.attacking, false, 'none left fighting: the arms come down');
  else assert.ok(d.den.fighting.includes(d.fight.target!), 'else one still fighting the hero');
});

test('struck by another while the one picked has run off near by, the hero turns on the one striking', () => {
  const { d, foe, pose } = campFight(11);
  d.fight.pick(foe);
  d.den.wound(foe, { damage: foe.def.health * (foe.def.morale + 0.05), outcome: 'hit', kind: 'blunt' } as never, pose);
  assert.equal(foe.state, 'flee');
  foe.x = pose.x + 8; foe.z = pose.z;
  const other = d.den.creatures[1];
  other.state = 'fight';
  (d.fight as never as { denEvent(e: unknown, out: unknown[]): void }).denEvent({ kind: 'blow', who: other, strike: { damage: 1, outcome: 'hit', kind: 'blunt' } }, []);
  assert.equal(d.fight.target, other);
  // One picked that still fights the hero stays picked, whoever else strikes.
  d.fight.pick(foe);
  foe.state = 'fight';
  (d.fight as never as { denEvent(e: unknown, out: unknown[]): void }).denEvent({ kind: 'blow', who: other, strike: { damage: 1, outcome: 'hit', kind: 'blunt' } }, []);
  assert.equal(d.fight.target, foe);
});

test('the hero carried off fallen, all that fought them give up and go home', () => {
  const { d } = campFight(12);
  for (const c of d.den.creatures) c.state = 'fight';
  d.den.giveUp();
  assert.equal(d.den.fighting.length, 0);
  assert.ok(d.den.creatures.every((c) => c.state === 'home'));
});

test('a band the hero fought is beaten once each is dead, cowed or has run for its life, not before', () => {
  const { d, pose } = campFight(13);
  const [a, b, c] = d.den.creatures;
  assert.equal(d.den.routed, false, 'untouched: not beaten');
  d.den.wound(a, { damage: a.def.health * 2, outcome: 'hit', kind: 'blunt' } as never, pose);
  assert.equal(a.state, 'dead');
  d.den.wound(b, { damage: b.def.health * (b.def.morale + 0.05), outcome: 'hit', kind: 'blunt' } as never, pose);
  assert.equal(b.state, 'flee');
  assert.equal(d.den.routed, false, 'one still stands');
  c.state = 'meek';
  assert.equal(d.den.routed, true, 'dead, run off and cowed: beaten');
  b.state = 'fight';
  assert.equal(d.den.routed, false, 'the runner back at the hero: not yet');
});
