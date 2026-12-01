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
  const { onTop, over, rx, rz } = toolFrame(spot, work);
  // The hammer's head (as thick as wide, 4.2 cm) on its side on the face: the tool's x up, the haft (y) to the middle.
  const hg = onTop(0.22, -0.12, 0.021);
  const hammer: ToolRest = { grip: hg, hand: over(hg), x: [0, 1, 0], y: [-rx, 0, -rz], z: [-rz, 0, rx] };
  return { hammer, tongs: tongsAt(onTop(-0.22, -0.1, 0.011), over, rx, rz) };
}

/**
 * The forge's tongs, lying on its hearth at the smith's left (`spot` where he stands before it, `work` the middle of its
 * top; the hearth FORGE_DEPTH deep), the jaws in towards the fire and the reins out over the near edge to his hand: he
 * works the iron in the fire with them.
 */
export function forgeTongs(spot: { readonly x: number; readonly z: number }, work: Point): ToolRest {
  const { onTop, over, rx, rz } = toolFrame(spot, work);
  const grip = onTop(-0.3, -0.06 - FORGE_DEPTH / 2, 0.011);
  return { grip, hand: over(grip), x: [rx, 0, rz], y: [rz, 0, -rx], z: [0, 1, 0] };
}

/** How deep a forge's hearth is, from the smith's side to the wall (m; the setting's forge, homes.ts). */
export const FORGE_DEPTH = 1.2;

/** Where the hammer and tongs (or the tongs alone) lie for the work `kind` ('hammer' at an anvil, 'tongs' at a forge). */
export function toolsAt(kind: 'hammer' | 'tongs', spot: { readonly x: number; readonly z: number }, work: Point): { hammer: ToolRest | null; tongs: ToolRest } {
  return kind === 'hammer' ? anvilTools(spot, work) : { hammer: null, tongs: forgeTongs(spot, work) };
}

/** Tongs flat on a top (their reins and bar 2.2 cm thick at most): the tool's z up, the reins (y) to the smith's right. */
function tongsAt(grip: Point, over: (g: Point) => Point, rx: number, rz: number): ToolRest {
  return { grip, hand: over(grip), x: [-rz, 0, rx], y: [rx, 0, rz], z: [0, 1, 0] };
}

/** The smith's frame at a work top: points by his right, ahead of the top's middle and up from it; the wrist over a grip. */
function toolFrame(spot: { readonly x: number; readonly z: number }, work: Point): { onTop: (right: number, ahead: number, up: number) => Point; over: (g: Point) => Point; rx: number; rz: number } {
  const fl = Math.hypot(work.x - spot.x, work.z - spot.z) || 1;
  const fx = (work.x - spot.x) / fl, fz = (work.z - spot.z) / fl;
  // The smith's right (facing the work).
  const rx = -fz, rz = fx;
  const onTop = (right: number, ahead: number, up: number): Point => ({ x: work.x + rx * right + fx * ahead, y: work.y + up, z: work.z + rz * right + fz * ahead });
  const over = (g: Point): Point => ({ x: g.x - fx * 0.02, y: g.y + WRIST_OVER_GRIP, z: g.z - fz * 0.02 });
  return { onTop, over, rx, rz };
}
