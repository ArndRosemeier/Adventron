/**
 * A click on the world, out of a fight, says what was clicked (convenience over realism, Arnd 2 Dec): a person by name
 * and calling, and how to talk with them; one of the town's fixtures by what it is. Picked on the screen, the nearest
 * to the pointer of what is drawn near the hero, so a click never needs a ray through the town's meshes.
 */
import { Vector3, type Camera } from 'three/webgpu';
import type { Town } from '../world/town';
import { nameOf } from '../game/lookAround';
import { cap } from '../game/words';
import { townAt } from './nearby';

/** How far round the hero things can be clicked (m), and how near the pointer their screen point must be (px). */
const PEOPLE_FROM = 40, FIXTURES_FROM = 22, PICK_PX = 46;

/** Someone drawn near: their name, calling, and where (feet). */
export interface Clickable {
  readonly name: string;
  readonly what?: string;
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
}

export interface ClickWorld {
  readonly camera: Camera;
  readonly towns: readonly Town[];
  /** The people drawn within `r` of (x, z). */
  people(x: number, z: number, r: number): Clickable[];
  ground(x: number, z: number): number;
  heroAt(): { readonly x: number; readonly y: number; readonly z: number };
  /** The talk key's label, and how near one must be to talk (m). */
  readonly talkKey: string;
  readonly talkNear: number;
}

const v = new Vector3();

/** The line a click at (px, py) on a canvas of `w` × `h` gives (null: nothing there). */
export function clickLine(c: ClickWorld, px: number, py: number, w: number, h: number): string | null {
  const hero = c.heroAt();
  let best: { d: number; line: string } | null = null;
  const consider = (x: number, y: number, z: number, line: () => string) => {
    v.set(x, y, z).project(c.camera);
    if (v.z > 1 || v.z < -1) return;
    const d = Math.hypot((v.x + 1) / 2 * w - px, (1 - v.y) / 2 * h - py);
    if (d < PICK_PX && (!best || d < best.d)) best = { d, line: line() };
  };
  for (const p of c.people(hero.x, hero.z, PEOPLE_FROM)) {
    // (The chest: what a click on someone lands on.)
    consider(p.at.x, p.at.y + 1.2, p.at.z, () => {
      const near = Math.hypot(p.at.x - hero.x, p.at.z - hero.z) < c.talkNear;
      return `${p.name}${p.what ? `, ${p.what.toLowerCase()}` : ''}. ${near ? `Press ${c.talkKey} to talk.` : `Walk up close and press ${c.talkKey} to talk.`}`;
    });
  }
  // People are what a click is most often for: a fixture only when no one is under the pointer.
  if (best) return (best as { line: string }).line;
  const town = townAt(c.towns, hero.x, hero.z);
  for (const f of town?.plan.fixtures ?? []) {
    if (Math.hypot(f.x - hero.x, f.z - hero.z) > FIXTURES_FROM) continue;
    consider(f.x, c.ground(f.x, f.z) + 0.9, f.z, () => `${cap(nameOf(f.kind))}.`);
  }
  return best ? (best as { line: string }).line : null;
}
