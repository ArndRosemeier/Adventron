/**
 * A goblin camp's fight for tests: three goblins at their posts on flat dry land, and the hero (wearing `gear`) on a
 * free spot `near` metres from the first, in its sight. No terrain, no cellar: the den stands on open ground.
 */
import { deriveSeed } from '@futuremagic/core';
import { classic } from '../src/setting/classic/index';
import { Character } from '../src/game/character';
import type { Item } from '../src/game/items';
import { Delve } from '../src/game/delve';
import { POST_R } from '../src/sim/camps';
import { Den } from '../src/sim/creatures';
import { OpenGround, type Land } from '../src/sim/wild';

const FLAT: Land = { height: () => 10, waterDepth: () => 0 };

export function campFight(seed: number, near = 2.5, gear: readonly Item[] = []) {
  const posts = [{ x: 0, z: 0, r: POST_R }, { x: 6, z: 2, r: POST_R }, { x: -4, z: 6, r: POST_R }];
  const ground = new OpenGround(FLAT, posts);
  const den = new Den(ground, posts.map((_, room) => ({ creature: 'goblin', room })), classic.creatures, deriveSeed(seed, 'den'));
  const hero = new Character(classic);
  for (const it of gear) { hero.pack.push(it); hero.equip(it); }
  const d = new Delve(null, den, classic, hero, seed);
  const foe = d.den.creatures[0];
  // A free spot `near` metres from it, with a clear line to it.
  const free = Array.from({ length: 16 }, (_, k) => (k / 16) * Math.PI * 2).map((a) => ({ x: foe.x + Math.cos(a) * near, y: foe.y, z: foe.z + Math.sin(a) * near }))
    .find((p) => d.den.ground.clearance(p.x, p.y + 0.8, p.z) > 0.4 && d.den.ground.sees(p.x, p.y, p.z, foe.x, foe.y, foe.z, 1.2))!;
  const pose = { ...free, yaw: 0, speed: 0 };
  return { d, hero, foe, pose };
}
