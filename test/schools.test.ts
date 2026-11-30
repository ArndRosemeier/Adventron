import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classic } from '../src/setting/classic/index';
import { Character } from '../src/game/character';
import { Alone, Recipes, SELF } from '../src/game/recipe';
import { campFight as cellarFight } from './fightKit';

const SCHOOLS = ['pyromancy', 'cryomancy', 'geomancy', 'vitae', 'luminism', 'umbramancy'];
const spellsOf = (k: string) => classic.abilities.filter((a) => a.school === k);

test('schools: six schools of magic, each with first spells and more at higher levels', () => {
  assert.deepEqual(classic.schools.map((x) => x.id).sort(), [...SCHOOLS].sort());
  for (const k of SCHOOLS) {
    const s = classic.schools.find((x) => x.id === k);
    assert.ok(s && s.color && s.motif, k);
    const spells = spellsOf(k);
    assert.ok(spells.length >= 3, `${k}: ${spells.length} spells`);
    const first = Math.min(...spells.map((a) => a.level ?? 1));
    assert.ok(first <= 2 && spells.some((a) => (a.level ?? 1) > first), `${k}: first spells and higher ones`);
    for (const a of spells) assert.ok(a.taught && (a.cost?.mana ?? 0) > 0, `${a.id} is taught and costs mana`);
  }
});

test('schools: no hero starts with magic; the first spell learned gives mana', () => {
  const hero = new Character(classic);
  assert.equal(hero.maxMana, 0);
  assert.ok(hero.learn('fire-dart'));
  assert.ok(hero.maxMana >= 30 && hero.mana === hero.maxMana);
  // A load keeps the magic.
  const again = new Character(classic, JSON.parse(JSON.stringify(hero.save())));
  assert.ok(again.knows('fire-dart') && again.maxMana === hero.maxMana);
  // A higher spell waits for the hero's level.
  const r = new Recipes(hero, new Alone(hero, () => ({ x: 0, y: 0, z: 0 })), classic.effects!, 1);
  hero.learn('fireball');
  assert.match(r.check(classic.abilities.find((a) => a.id === 'fireball')!, 1, { x: 0, y: 0, z: 0 }) ?? '', /not yet ready/);
});

test('schools: out of a fight the hero’s own spells work, and cooldowns and wards carry into a fight', () => {
  const hero = new Character(classic);
  hero.learn('mend');
  hero.learn('stone-skin');
  hero.xp = classic.growth.xp[3];
  hero.mana = hero.maxMana;
  hero.health = 20;
  const alone = new Recipes(hero, new Alone(hero, () => ({ x: 0, y: 0, z: 0 })), classic.effects!, 2);
  const mend = classic.abilities.find((a) => a.id === 'mend')!;
  assert.equal(alone.begin(mend, null, { x: 0, y: 0, z: 0 }), null);
  for (let t = 0; t < 1.6; t += 0.1) alone.elapse(0.1, { x: 0, y: 0, z: 0 });
  assert.ok(hero.health > 30, `mended to ${hero.health}`);
  assert.equal(alone.begin(classic.abilities.find((a) => a.id === 'stone-skin')!, null, { x: 0, y: 0, z: 0 }), null);
  const { d } = cellarFight(3);
  const inFight = new Recipes(hero, d.fight, classic.effects!, 3);
  assert.ok(inFight.cooling('mend') > 0, 'the same cooldown');
  assert.ok(inFight.wardOf(SELF) > 0, 'the same ward');
});

test('schools: every spell of every school plays in a cellar fight without fault', () => {
  for (const [i, a] of classic.abilities.filter((x) => SCHOOLS.includes(x.school ?? '')).entries()) {
    const { d, hero, foe, pose } = cellarFight(10 + i);
    hero.learn(a.id);
    hero.xp = classic.growth.xp[9];
    hero.mana = hero.maxMana;
    d.step(0.01, pose);
    d.fight.pick(foe);
    const was = foe.health, hp = hero.health;
    assert.equal(d.fight.use(a.id), null, a.id);
    const ev = Array.from({ length: 60 }, () => d.step(0.05, pose)).flat();
    assert.ok(ev.some((e) => e.kind === 'recipe' && e.event.kind === 'went'), `${a.id} went off`);
    assert.ok(hero.mana < hero.maxMana, `${a.id} cost mana`);
    const touched = foe.health < was || foe.state === 'flee' || d.fight.recipes.listOf(foe.id).length > 0 || d.fight.recipes.listOf(SELF).length > 0 || hero.health >= hp || ev.some((e) => e.kind === 'struck' && e.strike.outcome === 'miss');
    assert.ok(touched, `${a.id} did something`);
  }
});

test('schools: dread sends a creature running; a veil makes the hero hard to notice', () => {
  const { d, hero, foe, pose } = cellarFight(40);
  hero.learn('dread');
  hero.xp = classic.growth.xp[5];
  hero.mana = hero.maxMana;
  foe.state = 'fight';
  d.step(0.01, pose);
  d.fight.pick(foe);
  d.fight.recipes.putOn(foe.id, { id: 'feared', magnitude: 1, duration: 4 });
  d.step(0.05, pose);
  assert.equal(foe.state, 'flee');
  const loud = d.fight.quarry({ ...pose, speed: 4 });
  d.fight.recipes.putOn(SELF, { id: 'veiled', magnitude: 0.6, duration: 10 });
  const hushed = d.fight.quarry({ ...pose, speed: 4 });
  assert.ok(hushed.noise < loud.noise * 0.5 && hushed.light < loud.light);
});

test('schools: the debug menu’s learn lifts the hero to the spell’s level, never lowers it', () => {
  const hero = new Character(classic);
  const fireball = classic.abilities.find((a) => a.id === 'fireball')!;
  assert.ok((fireball.level ?? 1) > 1);
  assert.ok(hero.learnToUse('fireball'));
  assert.equal(hero.level, fireball.level);
  assert.equal(hero.mana, hero.maxMana);
  const r = new Recipes(hero, new Alone(hero, () => ({ x: 0, y: 0, z: 0 })), classic.effects!, 4);
  assert.doesNotMatch(r.check(fireball, 1, { x: 0, y: 0, z: 0 }) ?? '', /not yet ready/);
  hero.xp = classic.growth.xp[11];
  hero.forget('fireball');
  assert.ok(hero.learnToUse('fireball'));
  assert.equal(hero.level, 12);
});
