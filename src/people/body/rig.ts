/**
 * A person's body skeleton for motion: Actors' fitted skeleton (`FittedSkeleton` in @actors/core, plain data here)
 * without the finger bones, which no clip moves. The motion database, the search, foot locking and gaze all work on
 * these 23 bones; a pose is spread back onto every bone of the person (`toFullPose`) to be drawn. Pure.
 */
import { type Pose, type Skeleton, bindPose, boneIndex, createPose, forward, makeSkeleton } from '@futuremagic/motion';
import { type FittedSkeleton, fistCurls } from '@actors/core';
import { type Vec3, v3cross as cross3, v3dot as dot3, v3sub as sub3 } from '@futuremagic/core';

/** What the body needs of Actors' fitted skeleton (`actor.fittedSkeleton`, `fitSkeleton(...)`). */
export interface FittedLike {
  readonly names: readonly string[];
  readonly parents: ArrayLike<number>;
  readonly localPositions: readonly (readonly number[])[];
  readonly localRotations: readonly (readonly number[])[];
  /** (Actors' full fitted skeleton has these too: with them the fingers get their relaxed curl, `relaxed`.) */
  readonly heads?: unknown;
}

/**
 * The relaxed hand's finger curls (deg, at the knuckle, the middle and the end joint), as a hand hangs at rest with
 * nothing in it: the resting cascade of hand anatomy and ergonomics, each finger a little more flexed than the one
 * before it from the index to the little finger, the middle joints most, the end joints least, and the thumb loosely
 * bent alongside the index rather than spread out (the open bind pose of the model, the fingers straight and splayed,
 * is how no idle hand looks). About a quarter to half of a fist's curl.
 */
const RELAXED: Readonly<Record<string, readonly [number, number, number]>> = {
  index: [25, 40, 15], middle: [30, 45, 18], ring: [38, 50, 20], pinky: [45, 55, 22], thumb: [15, 25, 20],
};
/** And drawn in towards the middle finger at the knuckle (deg): a resting hand's fingers lie nearly side by side, not fanned. */
const CLOSE_IN: Readonly<Record<string, number>> = { index: 6, ring: 4, pinky: 6 };

/** q = a · b (quaternions x y z w; `out` at `o`). */
function qmul(a: ArrayLike<number>, ao: number, b: readonly number[], out: Float32Array, o: number): void {
  const x = a[ao], y = a[ao + 1], z = a[ao + 2], w = a[ao + 3], [bx, by, bz, bw] = b;
  out[o] = w * bx + x * bw + y * bz - z * by;
  out[o + 1] = w * by - x * bz + y * bw + z * bx;
  out[o + 2] = w * bz + x * by - y * bx + z * bw;
  out[o + 3] = w * bw - x * bx - y * by - z * bz;
}
const turn = (axis: readonly number[], deg: number): number[] => { const h = (deg * Math.PI) / 360, s = Math.sin(h); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)]; };

/**
 * The fingers of `f`'s hands relaxed (`relaxed` from `bind`, the bones turned listed in `fingers`): each joint bent
 * about the axis Actors' fist closes it by (`fistCurls`), and the index, ring and little fingers drawn in towards the
 * middle about the palm's normal at the knuckle.
 */
function relaxHands(f: FittedSkeleton, bind: Float32Array, relaxed: Float32Array, fingers: [number[], number[]]): void {
  for (const side of ['l', 'r'] as const) {
    const at = (n: string) => f.names.indexOf(`${n}_${side}`), mid = at('middle_01'), index = at('index_01'), pinky = at('pinky_01'), thumb = at('thumb_01');
    // The palm's normal, towards the thumb's side (as fistCurls has it).
    let palm = cross3(sub3(f.heads[index], f.heads[pinky]), sub3(f.heads[index], f.heads[at('hand')]));
    const knuckles: Vec3 = [0, 1, 2].map((k) => (f.heads[index][k] + f.heads[pinky][k]) / 2) as Vec3;
    if (dot3(palm, sub3(f.tails[thumb], knuckles)) < 0) palm = [-palm[0], -palm[1], -palm[2]];
    const toMiddle = mid >= 0 ? sub3(f.tails[mid], f.heads[mid]) : null;
    for (const c of fistCurls(f, side)) {
      const m = /^(\w+?)_0(\d)_/.exec(f.names[c.bone]), joint = m ? Number(m[2]) : 0, deg = m ? RELAXED[m[1]]?.[joint - 1] : undefined;
      if (deg === undefined) continue;
      const o = c.bone * 4, curl = turn(c.axis, deg), inward = joint === 1 ? CLOSE_IN[m![1]] : undefined;
      if (inward && toMiddle) {
        // About the palm's normal in the bone's frame (the curl axis is along the bone × the palm: the palm is it × the bone), turned the way that brings it to the middle finger.
        const [ax, , az] = c.axis, normal = [-az, 0, ax], n = Math.hypot(normal[0], normal[2]) || 1;
        const along = sub3(f.tails[c.bone], f.heads[c.bone]), sign = Math.sign(dot3(cross3(palm, along), toMiddle)) || 1;
        const spread = turn([normal[0] / n, 0, normal[2] / n], sign * inward), q = new Float32Array(4);
        qmul(bind, o, spread, q, 0);
        qmul(q, 0, curl, relaxed, o);
      } else qmul(bind, o, curl, relaxed, o);
      fingers[side === 'l' ? 0 : 1].push(c.bone);
    }
  }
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
  /** The full skeleton's bind rotations (4 per bone): fingers keep these in a hand that holds something. */
  readonly bind: Float32Array;
  /** The bind rotations with the fingers relaxed (RELAXED): an empty hand's. */
  readonly relaxed: Float32Array;
  /** The finger bones the relaxed hand turns: the left hand's, the right's. */
  readonly fingers: readonly [readonly number[], readonly number[]];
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
  const relaxed = bind.slice(), fingers: [number[], number[]] = [[], []];
  if (f.heads) relaxHands(f as unknown as FittedSkeleton, bind, relaxed, fingers);
  const idx = (n: string) => f.names.indexOf(n);
  const leg = len3(f.localPositions[idx('calf_l')]) + len3(f.localPositions[idx('foot_l')]);
  // The ball joints' model height in the bind pose (forward kinematics of the body skeleton).
  const p = bindPose(skeleton), wr = new Float64Array(keep.length * 4), wp = new Float64Array(keep.length * 3);
  forwardInto(skeleton, p, wr, wp);
  const ball = Math.min(wp[boneIndex(skeleton, 'ball_l') * 3 + 1], wp[boneIndex(skeleton, 'ball_r') * 3 + 1]);
  return { skeleton, full: f.names.length, map: Int32Array.from(keep), bind, relaxed, fingers, rootFull: idx('pelvis'), leg, soles: ball - 0.035 * leg / 0.83 };
}

/** Forward kinematics of a pose (model space: rotations 4 and head positions 3 per bone). */
export function forwardInto(sk: Skeleton, pose: Pose, wr: Float64Array, wp: Float64Array): void {
  forward(sk, pose.rotations, 0, pose.root, 0, wr, wp);
}

/**
 * The body pose spread over every bone of the full skeleton, for drawing: the fingers of each hand between their bind
 * turn (0: open, to be closed on what it holds) and relaxed (1: empty), by `relax` ([left, right]; both relaxed when
 * not given).
 */
export function toFullPose(rig: BodyRig, pose: Pose, outRotations: Float32Array, outRoot: Float32Array, relax: readonly [number, number] = [1, 1]): void {
  outRotations.set(rig.relaxed);
  if (relax[0] < 1 || relax[1] < 1) {
    for (let k = 0; k < 2; k++) {
      const w = relax[k];
      if (w >= 1) continue;
      for (const b of rig.fingers[k]) {
        // (nlerp: the turns are small)
        const o = b * 4;
        let x = rig.bind[o] + (rig.relaxed[o] - rig.bind[o]) * w, y = rig.bind[o + 1] + (rig.relaxed[o + 1] - rig.bind[o + 1]) * w;
        let z = rig.bind[o + 2] + (rig.relaxed[o + 2] - rig.bind[o + 2]) * w, q = rig.bind[o + 3] + (rig.relaxed[o + 3] - rig.bind[o + 3]) * w;
        const n = Math.hypot(x, y, z, q) || 1;
        x /= n; y /= n; z /= n; q /= n;
        outRotations[o] = x; outRotations[o + 1] = y; outRotations[o + 2] = z; outRotations[o + 3] = q;
      }
    }
  }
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
