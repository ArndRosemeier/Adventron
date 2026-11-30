/**
 * Work the right arm does over a clip: a smith's hammer strokes (raised over the shoulder, a held moment, a quick
 * fall onto the work, a rest there; strokes in runs with pauses between, each a little different) and the pull of
 * the bellows' lever. The hand is reached with the analytic two-bone solve (@futuremagic/motion `twoBoneIk`) from
 * where the clip has it, and the wrist cocks back as the hammer rises. Seeded per person. Pure.
 */
import { Rng, smoothstep } from '@futuremagic/core';
import { type Pose, type Skeleton, boneIndex, qAxisAngle, qInvMul, qMul, twoBoneIk } from '@futuremagic/motion';
import type { PoseTurner } from './turn';

export type ArmWork = 'hammer' | 'bellows';

export class ArmStrokes {
  private readonly rng: Rng;
  private readonly ua: number;
  private readonly la: number;
  private readonly hand: number;
  private t = 0;
  private period = 1;
  private left = 0;
  private pause = 0;
  private readonly q = new Float64Array(24);
  /** How far the hand is raised from the work now (0 on it, 1 at the top of a stroke). */
  lift = 0;
  /** Strokes that have landed so far (for a sound, a spark). */
  strikes = 0;

  constructor(skeleton: Skeleton, readonly work: ArmWork, seed: number) {
    this.rng = new Rng(seed);
    this.ua = boneIndex(skeleton, 'upperarm_r');
    this.la = boneIndex(skeleton, 'lowerarm_r');
    this.hand = boneIndex(skeleton, 'hand_r');
    this.newRun();
    this.t = this.rng.float() * this.period;
  }

  private newRun(): void {
    this.left = this.rng.int(5, 11);
    this.period = this.rng.range(0.95, 1.2);
  }

  /** Steps the strokes on by dt and puts them on `pose` (scaled by `k`, 0..1, while the activity fades in or out). */
  apply(dt: number, pose: Pose, turner: PoseTurner, size: number, k: number): void {
    let lift: number, back: number, out: number, cock: number;
    if (this.work === 'hammer') {
      if (this.pause > 0) { this.pause -= dt; lift = 0; }
      else {
        this.t += dt;
        if (this.t >= this.period) {
          this.t -= this.period;
          this.strikes++;
          if (--this.left <= 0) { this.pause = this.rng.range(1.2, 3.2); this.newRun(); }
          else this.period = this.rng.range(0.95, 1.2) * (this.period * 0.3 + 0.7);
        }
        const u = this.t / this.period;
        lift = u < 0.5 ? smoothstep(0, 0.5, u) : u < 0.62 ? 1 : u < 0.85 ? 1 - ((u - 0.62) / 0.23) ** 2 : 0.06 * Math.sin(Math.PI * (u - 0.85) / 0.15);
      }
      back = -0.12 * lift; out = -0.06 * lift; cock = 0.9 * lift - 0.12;
      this.lift = lift;
      lift *= 0.34;
    } else {
      this.t += dt;
      const s = 0.5 - 0.5 * Math.cos((2 * Math.PI * this.t) / 1.5);
      lift = -0.16 * s + 0.04; back = 0.05; out = 0; cock = 0.2 * s;
      this.lift = s;
    }
    if (k <= 0) return;
    const sc = size * k;
    turner.fk(pose);
    const { wr, wp } = turner, q = this.q;
    const ua = this.ua, la = this.la, h = this.hand;
    const target = [wp[h * 3] + out * sc, wp[h * 3 + 1] + lift * sc, wp[h * 3 + 2] + back * sc];
    // Never quite straight: near a straight arm the elbow swings a long way for a little of the hand's.
    const reach = (1 - 0.07 * k) * (dist(wp, ua, la) + dist(wp, la, h));
    const tx = target[0] - wp[ua * 3], ty = target[1] - wp[ua * 3 + 1], tz = target[2] - wp[ua * 3 + 2], tl = Math.hypot(tx, ty, tz);
    if (tl > reach) { const f = reach / tl; target[0] = wp[ua * 3] + tx * f; target[1] = wp[ua * 3 + 1] + ty * f; target[2] = wp[ua * 3 + 2] + tz * f; }
    const handWorld = q.subarray(0, 4), newUa = q.subarray(4, 8), newLa = q.subarray(8, 12), want = q.subarray(12, 16), r = q.subarray(16, 20);
    handWorld.set(wr.subarray(h * 4, h * 4 + 4));
    twoBoneIk(
      wp.subarray(ua * 3, ua * 3 + 3), wp.subarray(la * 3, la * 3 + 3), wp.subarray(h * 3, h * 3 + 3), target,
      wr.subarray(ua * 4, ua * 4 + 4), wr.subarray(la * 4, la * 4 + 4),
      pose.rotations.subarray(ua * 4, ua * 4 + 4), pose.rotations.subarray(la * 4, la * 4 + 4),
      newUa, newLa, ELBOW,
    );
    pose.rotations.set(newUa, ua * 4);
    pose.rotations.set(newLa, la * 4);
    turner.fk(pose);
    // The wrist: its turn in the world as the clip had it, cocked back about the body's side axis.
    qAxisAngle(-1, 0, 0, cock * k, r, 0);
    qMul(r, 0, handWorld, 0, want, 0);
    qInvMul(wr, la * 4, want, 0, r, 0);
    pose.rotations.set(r, h * 4);
  }
}

/** Distance between bones a and b (world positions `wp`). */
function dist(wp: Float64Array, a: number, b: number): number {
  return Math.hypot(wp[a * 3] - wp[b * 3], wp[a * 3 + 1] - wp[b * 3 + 1], wp[a * 3 + 2] - wp[b * 3 + 2]);
}

/** Which way a straight right arm's elbow bends: out, down and back. */
const ELBOW = [-0.6, -0.4, -1];
