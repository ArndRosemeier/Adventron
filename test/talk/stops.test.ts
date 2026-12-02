/**
 * Spoken to while walking, a person stops where they are (not at either end of their way), turns to whoever spoke,
 * and stays while the talk goes on; afterwards they walk on to where they were going (plan 3d, Arnd's walk).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLand } from '../startLand';
import { classic } from '../../src/setting/classic/index';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Talks } from '../../src/people/talk/talks';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) };

/** Someone on a long enough walk, early in it, and when. */
function walking(s: Society): { who: string; t: number } {
  for (let t = 360; t < 1320; t += 0.5) {
    s.advance(t);
    for (const id of s.residents.keys()) {
      const w = s.whereabouts(id, t);
      if (w.walking && !w.hidden && w.view.progress > 0.1 && w.view.progress < 0.5 && w.view.until - t > 3) return { who: id, t };
    }
  }
  assert.fail('someone walks somewhere that day');
}

test('spoken to on their way, they stop there, face the hero, stay while talked with, then go on', () => {
  const s = new Society(77, town, classic.inhabitants!, world, 0);
  const talks = new Talks(s, classic.talk!, 5);
  const { who, t } = walking(s);
  const was = s.whereabouts(who, t), going = was.view.place;
  const hero = { x: was.x + 2, z: was.z + 1 };
  const h = talks.withHero(who, t);
  h.from = hero;
  const open = h.open(t);
  assert.notEqual(open.moment, 'busy', 'an ordinary walk can wait');
  for (let k = 1; k <= 12; k++) {
    h.hold(t + k);
    const w = s.whereabouts(who, t + k);
    assert.equal(w.activity, 'greet', `still talking ${k} minutes on`);
    assert.equal(w.walking, false);
    assert.ok(Math.hypot(w.x - was.x, w.z - was.z) < 0.5, `stopped where they were, not ${Math.hypot(w.x - was.x, w.z - was.z).toFixed(1)} m on`);
    const facing = Math.atan2(was.x - hero.x, was.z - hero.z);
    assert.ok(Math.abs(Math.atan2(Math.sin(w.yaw - facing), Math.cos(w.yaw - facing))) < 0.05, 'turned to the hero');
  }
  // Left be, they go on to where they were going.
  let on = t + 12;
  for (; on < t + 120 && s.whereabouts(who, on).view.place !== going; on += 1) s.advance(on);
  assert.equal(s.whereabouts(who, on).view.place, going);
});

test('talked with for long, a word now and then, they never walk off between words', () => {
  const s = new Society(77, town, classic.inhabitants!, world, 0);
  const talks = new Talks(s, classic.talk!, 5);
  const { who, t } = walking(s);
  const was = s.whereabouts(who, t);
  const h = talks.withHero(who, t);
  h.from = { x: was.x + 1.5, z: was.z };
  assert.notEqual(h.open(t).moment, 'busy');
  // The game's frames: held each frame (renewed once a game minute), the hero saying something every few minutes.
  const end = t + 20;
  for (let at = t + 0.05, said = t + 2.3; at < end; at += 0.05) {
    if (at >= said) { h.hear('How are you keeping?', at); said += 2.7; }
    h.hold(at);
    s.advance(at);
    const w = s.whereabouts(who, at);
    assert.equal(w.activity, 'greet', `still talking ${(at - t).toFixed(2)} minutes on`);
    assert.ok(!w.walking && Math.hypot(w.x - was.x, w.z - was.z) < 0.3, `stayed put ${(at - t).toFixed(2)} minutes on, not ${Math.hypot(w.x - was.x, w.z - was.z).toFixed(2)} m off`);
  }
});
