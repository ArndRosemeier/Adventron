/**
 * A smith's hammer and tongs where they lie when not in hand: on the anvil's face, either side of where the blows
 * land, the handles to the smith's hands (the hammer at his right, the tongs with their bar at his left). The body
 * reaches down to them there to take them up and lays them down there again (body.ts); the render side draws them
 * there (src/render/people). One pair to an anvil: its place follows from the spot before it and the work on it.
 */
import type { Point } from './gaze';

/** One tool lying down: its grip (world; where the hand closes round it) and its own axes laid in the world. */
export interface ToolRest {
  /** The grip: the tool's own origin, where it sits in the hand. */
  readonly grip: Point;
  /** Where the hand's wrist is as it takes the tool (world): over the grip. */
  readonly hand: Point;
  /** The tool's own x, y (along the haft) and z axes in the world (unit vectors). */
  readonly x: readonly [number, number, number];
  readonly y: readonly [number, number, number];
  readonly z: readonly [number, number, number];
}

/** How far over the grip the wrist is as the hand closes round a tool lying down (m). */
export const WRIST_OVER_GRIP = 0.06;

/**
 * The hammer and tongs lying on an anvil: `spot` where the smith stands before it, `work` the middle of its face (its
 * top). The hammer lies along the face at his right, its head towards the middle and on its side; the tongs along it
 * at his left, the bar in their jaws towards the middle; both on the near half of the face, within his reach.
 */
export function anvilTools(spot: { readonly x: number; readonly z: number }, work: Point): { hammer: ToolRest; tongs: ToolRest } {
  const fl = Math.hypot(work.x - spot.x, work.z - spot.z) || 1;
  const fx = (work.x - spot.x) / fl, fz = (work.z - spot.z) / fl;
  // The smith's right (facing the anvil).
  const rx = -fz, rz = fx;
  const at = (right: number, ahead: number, up: number): Point => ({ x: work.x + rx * right + fx * ahead, y: work.y + up, z: work.z + rz * right + fz * ahead });
  const over = (g: Point): Point => ({ x: g.x - fx * 0.02, y: g.y + WRIST_OVER_GRIP, z: g.z - fz * 0.02 });
  // The hammer's head (as thick as wide, 4.2 cm) on its side on the face: the tool's x up, the haft (y) to the middle.
  const hg = at(0.22, -0.12, 0.021);
  const hammer: ToolRest = { grip: hg, hand: over(hg), x: [0, 1, 0], y: [-rx, 0, -rz], z: [-rz, 0, rx] };
  // The tongs flat on the face (their reins and bar 2.2 cm thick at most): the tool's z up, the reins (y) to the middle.
  const tg = at(-0.22, -0.1, 0.011);
  const tongs: ToolRest = { grip: tg, hand: over(tg), x: [-rz, 0, rx], y: [rx, 0, rz], z: [0, 1, 0] };
  return { hammer, tongs };
}
