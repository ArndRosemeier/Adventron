/**
 * A person's body skeleton for motion: Actors' fitted skeleton (`FittedSkeleton` in @actors/core, plain data here)
 * without the finger bones, which no clip moves. The motion database, the search, foot locking and gaze all work on
 * these 23 bones; a pose is spread back onto every bone of the person (`toFullPose`) to be drawn. Pure.
 */
import { type Pose, type Skeleton, bindPose, boneIndex, createPose, forward, makeSkeleton } from '@futuremagic/motion';

/** What the body needs of Actors' fitted skeleton (`actor.fittedSkeleton`, `fitSkeleton(...)`). */
export interface FittedLike {
  readonly names: readonly string[];
  readonly parents: ArrayLike<number>;
  readonly localPositions: readonly (readonly number[])[];
  readonly localRotations: readonly (readonly number[])[];
}

/** Bones no clip moves: the fingers (and anything a part adds, such as the eyes). */
const LEFT_OUT = /^(thumb|index|middle|ring|pinky)_|^eye_/;

/** The legs: thigh, shin and ankle (`@futuremagic/motion` Leg). */
export const LEGS = [
  { hip: 'thigh_l', knee: 'calf_l', foot: 'foot_l' },
  { hip: 'thigh_r', knee: 'calf_r', foot: 'foot_r' },
] as const;
export const FEET = ['foot_l', 'foot_r'] as const;
export const TOES = ['ball_l', 'ball_r'] as const;

export interface BodyRig {
  /** The 23-bone skeleton (root bone: the pelvis). */
  readonly skeleton: Skeleton;
  /** Bones of the full skeleton. */
  readonly full: number;
  /** For each body bone, its index in the full skeleton. */
  readonly map: Int32Array;
  /** The full skeleton's bind rotations (4 per bone): fingers keep these. */
  readonly bind: Float32Array;
  /** The pelvis' index in the full skeleton. */
  readonly rootFull: number;
  /** Thigh plus shin, m: a body's size against another's. */
  readonly leg: number;
  /** The lowest point of the bind pose's feet (model y of the ball joints, less a sole). */
  readonly soles: number;
}

const len3 = (a: readonly number[]) => Math.hypot(a[0], a[1], a[2]);

export function bodyRig(f: FittedLike): BodyRig {
  const keep: number[] = [];
  f.names.forEach((n, i) => { if (!LEFT_OUT.test(n)) keep.push(i); });
  const at = new Map(keep.map((full, i) => [full, i]));
  const parents = keep.map((full) => {
    let p = f.parents[full];
    while (p >= 0 && !at.has(p)) p = f.parents[p];
    return p < 0 ? -1 : at.get(p)!;
  });
  const skeleton = makeSkeleton({
    names: keep.map((i) => f.names[i]), parents,
    offsets: keep.map((i) => f.localPositions[i] as number[]), rotations: keep.map((i) => f.localRotations[i] as number[]),
    root: 'pelvis',
  });
  const bind = new Float32Array(f.names.length * 4);
  f.localRotations.forEach((q, i) => bind.set(q.slice(0, 4), i * 4));
  const idx = (n: string) => f.names.indexOf(n);
  const leg = len3(f.localPositions[idx('calf_l')]) + len3(f.localPositions[idx('foot_l')]);
  // The ball joints' model height in the bind pose (forward kinematics of the body skeleton).
  const p = bindPose(skeleton), wr = new Float64Array(keep.length * 4), wp = new Float64Array(keep.length * 3);
  forwardInto(skeleton, p, wr, wp);
  const ball = Math.min(wp[boneIndex(skeleton, 'ball_l') * 3 + 1], wp[boneIndex(skeleton, 'ball_r') * 3 + 1]);
  return { skeleton, full: f.names.length, map: Int32Array.from(keep), bind, rootFull: idx('pelvis'), leg, soles: ball - 0.035 * leg / 0.83 };
}

/** Forward kinematics of a pose (model space: rotations 4 and head positions 3 per bone). */
export function forwardInto(sk: Skeleton, pose: Pose, wr: Float64Array, wp: Float64Array): void {
  forward(sk, pose.rotations, 0, pose.root, 0, wr, wp);
}

/** The body pose spread over every bone of the full skeleton (fingers in their bind turn), for drawing. */
export function toFullPose(rig: BodyRig, pose: Pose, outRotations: Float32Array, outRoot: Float32Array): void {
  outRotations.set(rig.bind);
  for (let i = 0; i < rig.map.length; i++) {
    const o = rig.map[i] * 4, s = i * 4;
    outRotations[o] = pose.rotations[s]; outRotations[o + 1] = pose.rotations[s + 1];
    outRotations[o + 2] = pose.rotations[s + 2]; outRotations[o + 3] = pose.rotations[s + 3];
  }
  outRoot.set(pose.root);
}

/** Bone `b`'s rotation (a quaternion, x y z w) in a pose's rotations, as a view. */
export function boneQuat(rotations: Float32Array, b: number): Float32Array {
  return rotations.subarray(b * 4, b * 4 + 4);
}

export { createPose };
