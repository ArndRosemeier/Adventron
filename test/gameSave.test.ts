import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classic } from '../src/setting/classic/index';
import { Character } from '../src/game/character';
import { PENDING_LOAD, saveLocal } from '../src/persist/local';
import { pendingSave, savedGame, writeSave } from '../src/app/gameSave';

/** This browser's storage, in memory. */
class Store {
  private readonly m = new Map<string, string>();
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.m.set(k, v); }
}

test('a saved game comes back as it was left: the world, the spot, the hero and the camps', () => {
  const was = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = new Store();
  try {
    assert.equal(savedGame(), null, 'nothing saved yet');
    const hero = new Character(classic);
    hero.health = Math.max(1, hero.health - 3);
    const camps = { clock: 812, camps: { 'camp:7': { dead: { 0: 700 }, rounds: {} } }, kept: { 'camp:7': { dead: [0], spared: [], searched: [0], opened: [] } } };
    writeSave({ seed: 'abc', setting: classic.id, at: [10.5, -20.25, 1.2], hero: hero.save(), camps });
    const back = savedGame();
    assert.ok(back);
    assert.equal(back.seed, 'abc');
    assert.deepEqual(back.at, [10.5, -20.25, 1.2]);
    assert.deepEqual(back.camps, camps, 'who is dead and what was searched');
    assert.equal(new Character(classic, back.hero).health, hero.health, 'the hero as they were');
    // Continue: the page restarts with the slot pending; the start takes it once.
    assert.equal(pendingSave(), null, 'a new game when nothing is pending');
    saveLocal(PENDING_LOAD, 'save');
    assert.equal(pendingSave()?.seed, 'abc');
    assert.equal(pendingSave(), null, 'taken once');
  } finally {
    (globalThis as { localStorage?: unknown }).localStorage = was;
  }
});
