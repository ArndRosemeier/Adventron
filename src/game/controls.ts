/**
 * Controls (plan step 2a): the one way into a body. The player's keys and mouse (app/heroCamera.ts) and a person's
 * mind write the same two things here: how the body wants to move this frame, and the deeds it wants done (an
 * ability, a target, a search). The game reads them from here and nowhere else, so a person and the hero live by
 * the same rules; only where the wishes come from differs.
 *
 * Pure: no DOM, no three.js. Runs in workers and tests.
 */
import type { WalkIntent } from './walker';

/** Something a body wants done once (not held): what the action bar, Tab and the search key ask for. */
export type Deed =
  /** An ability or the potion, by its id (the setting's abilities; `rest`, `potion`). */
  | { readonly kind: 'ability'; readonly id: string }
  /** The next foe in sight as the target. */
  | { readonly kind: 'target' }
  /** Search the fallen near, open a chest, take. */
  | { readonly kind: 'search' };

/** Standing still, facing `heading`. */
export function still(heading: number): WalkIntent {
  return { forward: 0, strafe: 0, heading, walk: false, up: false, down: false };
}

/**
 * Where a move wants to go in world xz, at `speed` (m/s) times its `pace`: the walker's own reading of forward, strafe
 * and heading (game/walker.ts `step`), for any body that takes its controls.
 */
export function wishOf(move: WalkIntent, speed: number): { vx: number; vz: number } {
  const sh = Math.sin(move.heading), ch = Math.cos(move.heading);
  let fx = -sh * move.forward + ch * move.strafe, fz = -ch * move.forward - sh * move.strafe;
  const len = Math.hypot(fx, fz);
  if (len > 1) { fx /= len; fz /= len; }
  const v = speed * (move.pace ?? 1);
  return { vx: fx * v, vz: fz * v };
}

/** Walking along world direction (dx, dz) (unit) at `pace` (0..1 of the walk's speed): what a mind writes to steer a body. */
export function along(dx: number, dz: number, pace = 1): WalkIntent {
  return { forward: 1, strafe: 0, heading: Math.atan2(-dx, -dz), walk: true, up: false, down: false, pace };
}

export class Controls {
  /** How the body wants to move this frame; its `heading` is the way it faces. */
  move: WalkIntent;
  private deeds: Deed[] = [];

  constructor(heading = 0) {
    this.move = still(heading);
  }

  /** The way to move from now on (until steered again). */
  steer(move: WalkIntent): void {
    this.move = move;
  }

  /** Stand still where one faces (or facing `heading`). */
  halt(heading = this.move.heading): void {
    this.move = still(heading);
  }

  /** Ask for a deed; it is done when the game next takes the deeds. */
  ask(deed: Deed): void {
    this.deeds.push(deed);
  }

  /** The deeds asked for since last taken, oldest first; they are gone from here. */
  take(): Deed[] {
    return this.deeds.splice(0);
  }
}
