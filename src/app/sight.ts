/**
 * What is seen of someone on the screen: a speaker's words (app/speech.ts) and a name over a head (app/nameTags.ts)
 * are not seen through a house's wall or a rock, nor off the screen, and keep clear of each other.
 */
import { Vector3, type Camera } from 'three/webgpu';

/** Whether something solid stands within `r` of (x, y, z) (a wall, a rock, a trunk). */
export type Solid = (x: number, y: number, z: number, r: number) => boolean;

/** Whether a floor lies between two points (one of them upstairs): nobody is seen through it. */
export type Floors = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;

/** The step of a look along the line of sight (m): each look half that wide, so that no wall slips between. */
const STEP = 0.5;
/** The look starts this far from the eye (m): a camera pressed against a ceiling or a wall indoors does not see that. */
const EYE_CLEAR = 1;

/**
 * Whether `solid` stands between `eye` and the point (x, y, z) (the ends themselves left out). Walls are asked about
 * at `level` (world y) all along when given: the storey of the one looked at (feet and a metre), so that an eye up
 * under a room's ceiling is not taken for one on the floor above, among its walls. A floor between (`floors`) hides too.
 */
export function behindWall(eye: { readonly x: number; readonly y: number; readonly z: number }, solid: Solid | null, x: number, y: number, z: number, level?: number, floors?: Floors | null): boolean {
  if (floors?.(eye.x, eye.y, eye.z, x, level ?? y, z)) return true;
  if (!solid) return false;
  const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), n = Math.floor(d / STEP), first = Math.max(1, Math.ceil(EYE_CLEAR / STEP));
  for (let i = first; i < n - 1; i++) { const k = i / n; if (solid(eye.x + (x - eye.x) * k, level ?? eye.y + (y - eye.y) * k, eye.z + (z - eye.z) * k, STEP / 2)) return true; }
  return false;
}

/** A box on the screen (px). */
export interface ScreenBox { l: number; r: number; t: number; b: number }

/** Whether two boxes on the screen come within `gapX` across and `gapY` up and down of each other. */
export function overlaps(a: ScreenBox, c: ScreenBox, gapX: number, gapY: number): boolean {
  return a.l < c.r + gapX && c.l < a.r + gapX && a.t < c.b + gapY && c.t < a.b + gapY;
}

/**
 * The world point (x, y, z) on `camera`'s screen: `out` set to it (-1..1 across and up), and whether it is in front of
 * the camera and on the screen. (A point behind the camera projects mirrored onto the screen, and the depth the
 * renderer keeps does not tell alone: it is looked for in the camera's own frame first.)
 */
export function onScreen(camera: Camera, out: Vector3, x: number, y: number, z: number): boolean {
  if (out.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z >= 0) return false;
  out.set(x, y, z).project(camera);
  return out.z <= 1 && Math.abs(out.x) <= 1 && Math.abs(out.y) <= 1;
}

/** Those nearest the eye first (by `far`), in place. */
export function nearestFirst<T extends { readonly far: number }>(list: T[]): T[] { return list.sort((a, c) => a.far - c.far); }


const SCRATCH = new Vector3();
/** How far the point `p` is from `camera` (m). */
export function fromEye(camera: Camera, p: { readonly x: number; readonly y: number; readonly z: number }): number {
  return camera.position.distanceTo(SCRATCH.set(p.x, p.y, p.z));
}
