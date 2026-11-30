/**
 * The pull of the bellows' lever with the right arm over a clip: the hand drawn down and up again every second and a
 * half, reached with the analytic two-bone solve (@futuremagic/motion `twoBoneIk`) from where the clip has it, the
 * wrist bending with the pull. (A smith's hammer blows are strike.ts.) Pure.
 */
import { type Pose, type Skeleton, boneIndex, qAxisAngle, qInvMul, qMul } from '@futuremagic/motion';
import type { PoseTurner } from './turn';

export class ArmStrokes {
  private readonly ua: number;
  private readonly la: number;
  private readonly hand: number;
  private t = 0;
  private readonly q = new Float64Array(12);
  /** How far the lever is pulled down now (0..1). */
  lift = 0;

  constructor(skeleton: Skeleton) {
    this.ua = boneIndex(skeleton, 'upperarm_r');
    this.la = boneIndex(skeleton, 'lowerarm_r');
    this.hand = boneIndex(skeleton, 'hand_r');
  }

  /** Steps the pulls on by dt and puts them on `pose` (scaled by `k`, 0..1, while the activity fades in or out). */
  apply(dt: number, pose: Pose, turner: PoseTurner, size: number, k: number): void {
    this.t += dt;
    const s = 0.5 - 0.5 * Math.cos((2 * Math.PI * this.t) / 1.5);
    this.lift = s;
    if (k <= 0) return;
    const sc = size * k;
    turner.fk(pose);
    const { wr, wp } = turner, q = this.q;
    const ua = this.ua, la = this.la, h = this.hand;
    const target = [wp[h * 3], wp[h * 3 + 1] + (0.04 - 0.16 * s) * sc, wp[h * 3 + 2] + 0.05 * sc];
    // Never quite straight: near a straight arm the elbow swings a long way for a little of the hand's.
    clampReach(target, wp, ua * 3, (1 - 0.07 * k) * (dist(wp, ua, la) + dist(wp, la, h)));
    const handWorld = q.subarray(0, 4), c = q.subarray(4, 8), r = q.subarray(8, 12);
    handWorld.set(wr.subarray(h * 4, h * 4 + 4));
    turner.reach(pose, ua, la, h, target, ELBOW);
    // The wrist bends back with the pull.
    qAxisAngle(-1, 0, 0, 0.2 * s * k, c, 0);
    qMul(c, 0, handWorld, 0, r, 0);
    qInvMul(wr, la * 4, r, 0, c, 0);
    pose.rotations.set(c, h * 4);
  }
}

/** Distance between bones a and b (world positions `wp`). */
export function dist(wp: Float64Array, a: number, b: number): number {
  return Math.hypot(wp[a * 3] - wp[b * 3], wp[a * 3 + 1] - wp[b * 3 + 1], wp[a * 3 + 2] - wp[b * 3 + 2]);
}

/** Which way a straight right arm's elbow bends: out, down and back. */
const ELBOW = [-0.6, -0.4, -1];


/** `target` pulled in to within `reach` of the shoulder at `wp[sh..]`. */
export function clampReach(target: number[], wp: Float64Array, sh: number, reach: number): void {
  const tx = target[0] - wp[sh], ty = target[1] - wp[sh + 1], tz = target[2] - wp[sh + 2], tl = Math.hypot(tx, ty, tz);
  if (tl <= reach) return;
  const f = reach / tl;
  target[0] = wp[sh] + tx * f; target[1] = wp[sh + 1] + ty * f; target[2] = wp[sh + 2] + tz * f;
}
