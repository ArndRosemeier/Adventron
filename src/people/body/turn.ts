/**
 * Turning one bone of a pose by a rotation given in the model's frame (its children follow), with the forward
 * kinematics it needs kept at hand. What gaze, the arms' strokes and a body's posture put on top of the clips. Pure.
 */
import { type Pose, type Skeleton, forward, qAxisAngle, qInvMul, qMul } from '@futuremagic/motion';

export class PoseTurner {
  /** Model-space rotations (4) and head positions (3) per bone, as of the last `fk`. */
  readonly wr: Float64Array;
  readonly wp: Float64Array;
  private readonly r = new Float64Array(4);
  private readonly t = new Float64Array(8);

  constructor(readonly skeleton: Skeleton) {
    const n = skeleton.names.length;
    this.wr = new Float64Array(n * 4);
    this.wp = new Float64Array(n * 3);
  }

  /** Forward kinematics of `pose` into wr, wp. */
  fk(pose: Pose): void {
    forward(this.skeleton, pose.rotations, 0, pose.root, 0, this.wr, this.wp);
  }

  /**
   * Turns bone `b` of `pose` by `angle` about the model axis (ax, ay, az) (unit), about its own head. Call `fk` first;
   * wr, wp are brought up to date afterwards.
   */
  turn(pose: Pose, b: number, ax: number, ay: number, az: number, angle: number): void {
    if (Math.abs(angle) < 1e-7) return;
    qAxisAngle(ax, ay, az, angle, this.r, 0);
    this.turnBy(pose, b, this.r);
  }

  /** Turns bone `b` by the model-space rotation `r` (4 numbers). */
  turnBy(pose: Pose, b: number, r: ArrayLike<number>): void {
    const p = this.skeleton.parents[b], t = this.t;
    // local' = inverse(parent) * r * world(b)
    qMul(r as Float64Array, 0, this.wr, b * 4, t, 0);
    if (p >= 0) qInvMul(this.wr, p * 4, t, 0, t, 4);
    else for (let k = 0; k < 4; k++) t[4 + k] = t[k];
    const o = b * 4;
    const l = Math.hypot(t[4], t[5], t[6], t[7]) || 1;
    pose.rotations[o] = t[4] / l; pose.rotations[o + 1] = t[5] / l; pose.rotations[o + 2] = t[6] / l; pose.rotations[o + 3] = t[7] / l;
    this.fk(pose);
  }
}
