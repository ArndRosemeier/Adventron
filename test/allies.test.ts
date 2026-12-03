import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classic } from '../src/setting/classic/index';
import { opposed } from '../src/sim/factions';
import { OpenGround, type Land } from '../src/sim/wild';
import { Den, type DenEvent, type Quarry } from '../src/sim/creatures';
import { Allies, JOIN, type AllyEvent, type Companion } from '../src/sim/allies';

// Plan 4c, D65: those out with the hero join any fight near them, strike the hero's foes, take blows, and are knocked down, never killed.
const flat: Land = { height: () => 0, underfoot: () => 0, blocked: () => false };
const guard = { defence: 20, armour: 1, open: false };

/** `n` bandits gathered at (x, 0), at feud as the game sets them (game/fight.ts). */
function bandits(n: number, x: number): Den {
  const d = new Den(new OpenGround(flat, [{ x, z: 0, r: 0.01 }]), Array.from({ length: n }, () => ({ creature: 'highwayman', room: 0 })), classic.creatures, 7);
  d.creatures.forEach((c, i) => { c.x = x + i * 1.2; c.z = 0; });
  d.feud = (a, b) => opposed(classic, a, b);
  return d;
}

/** The hero at (x, 0), standing; `alive`. */
const heroAt = (x: number, alive = true) => ({ x, y: 0, z: 0, alive });
const quarry = (h: { x: number; alive: boolean }): Quarry => ({ x: h.x, y: 0, z: 0, noise: 1, light: 9, alive: h.alive, guard });

/** Plays `secs`: the foes against the hero, the allies beside them; every event of both. */
function play(allies: Allies, foes: Den, hero: { x: number; y: number; z: number; alive: boolean }, list: () => Companion[], secs: number): { foe: DenEvent[]; ally: AllyEvent[] } {
  const out = { foe: [] as DenEvent[], ally: [] as AllyEvent[] };
  for (let t = 0; t < secs; t += 0.1) {
    foes.neighbours = allies.fighters;
    out.ally.push(...allies.fightBeside(0.1, list(), hero, [foes], null));
    out.foe.push(...foes.step(0.1, quarry(hero)));
  }
  return out;
}

/** One out with the hero standing at (x, 0); an adventurer when `adventures`. */
const wenna = (x: number, adventures = false): Companion => ({ id: 'wenna', name: 'Wenna', adventures, x, y: 0, z: 0 });

test('allies: one out with the hero goes for a bandit that fights the hero, and strikes it', () => {
  const allies = new Allies(flat, classic, 1), foes = bandits(1, 4), hero = heroAt(2);
  const { foe } = play(allies, foes, hero, () => [wenna(0, true)], 20);
  const body = allies.fighterOf('wenna')!;
  assert.ok(body.def.proper && body.def.name === 'Wenna', 'named by their name');
  assert.ok(foe.some((e) => e.kind === 'bitten' && e.by === body), 'they struck the bandit');
});

test('allies: a giant spider going for the hero is fought too, though their side has no feud with vermin', () => {
  const allies = new Allies(flat, classic, 1), hero = heroAt(2);
  const foes = new Den(new OpenGround(flat, [{ x: 4, z: 0, r: 0.01 }]), [{ creature: 'giant spider', room: 0 }], classic.creatures, 7);
  foes.creatures[0].x = 4;
  foes.feud = (a, b) => opposed(classic, a, b);
  assert.equal(opposed(classic, 'watch', foes.creatures[0].def.faction), false, 'no feud of the watch with vermin');
  const { foe } = play(allies, foes, hero, () => [wenna(0, true)], 20);
  assert.ok(foe.some((e) => e.kind === 'bitten' && e.by === allies.fighterOf('wenna')), 'they struck the spider');
});

test('allies: at ease they stand where their body is; a foe far off and in no fight draws nobody', () => {
  const allies = new Allies(flat, classic, 1), foes = bandits(2, 200), hero = heroAt(0);
  let x = 0;
  play(allies, foes, hero, () => [wenna((x += 0.05))], 5);
  const body = allies.fighterOf('wenna')!;
  assert.ok(Math.abs(body.x - x) < 1e-9, 'where the person stands');
  assert.notEqual(body.state, 'brawl');
  assert.ok(JOIN < 200);
});

test('allies: struck down they lie, and get up again; nobody beside the hero dies of it', () => {
  const allies = new Allies(flat, classic, 1), foes = bandits(3, 3), hero = heroAt(1);
  // Worn already: the bandits soon have them down.
  play(allies, foes, hero, () => [wenna(0)], 0.1);
  allies.fighterOf('wenna')!.health = 1;
  const { ally } = play(allies, foes, hero, () => [wenna(0)], 70);
  const down = ally.find((e) => e.kind === 'down');
  assert.ok(down && down.kind === 'down' && down.by.def.faction === 'bandits', 'knocked down by a bandit');
  assert.ok(ally.some((e) => e.kind === 'bitten'), 'they took the blows');
  assert.ok(ally.some((e) => e.kind === 'up'), 'and got up');
  assert.notEqual(allies.fighterOf('wenna')!.state, 'dead');
});

test('allies: one gone from the hero leaves the field', () => {
  const allies = new Allies(flat, classic, 1), foes = bandits(1, 50), hero = heroAt(0);
  play(allies, foes, hero, () => [wenna(0)], 0.2);
  assert.equal(allies.fighters.length, 1);
  play(allies, foes, hero, () => [], 0.2);
  assert.equal(allies.fighters.length, 0);
  assert.equal(allies.fighterOf('wenna'), undefined);
});

test('allies: a foe that runs is let go; they turn to whoever still fights the hero', () => {
  const allies = new Allies(flat, classic, 1), foes = bandits(2, 3), hero = heroAt(1);
  play(allies, foes, hero, () => [wenna(0, true)], 1);
  const body = allies.fighterOf('wenna')!, prey = body.prey!.c, other = foes.creatures.find((c) => c !== prey)!;
  prey.state = 'flee';
  play(allies, foes, hero, () => [wenna(0, true)], 0.3);
  assert.notEqual(body.prey?.c, prey, 'not after the one running');
  assert.ok(body.state !== 'brawl' || body.prey?.c === other);
});

test('allies: a fight they stood in, won, is told once (a word from them follows)', () => {
  const allies = new Allies(flat, classic, 1), foes = bandits(1, 3), hero = heroAt(1);
  foes.creatures[0].health = 4;
  const { ally } = play(allies, foes, hero, () => [wenna(0, true)], 40);
  assert.equal(ally.filter((e) => e.kind === 'won').length, 1);
});

test('allies: a foe laid low by one along with the hero is the hero\'s to learn from too', async () => {
  const { isAllyBody } = await import('../src/sim/allies');
  const allies = new Allies(flat, classic, 1), foes = bandits(1, 4), hero = heroAt(2);
  play(allies, foes, hero, () => [wenna(0, true)], 1);
  assert.ok(isAllyBody(allies.fighterOf('wenna')!), 'their body is known as one of them');
  assert.ok(!isAllyBody(foes.creatures[0]), 'a bandit is not');
});
