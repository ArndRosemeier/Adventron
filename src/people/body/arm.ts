/**
 * Work the right arm does over a clip: a smith's hammer strokes (raised over the shoulder, a held moment, a quick
 * fall onto the work, a rest there; strokes in runs with pauses between, each a little different) and the pull of
 * the bellows' lever. The hand is reached with the analytic two-bone solve (@futuremagic/motion `twoBoneIk`) from
 * where the clip has it, and the wrist cocks back as the hammer rises. Seeded per person. Pure.
 */
import { Rng, clamp, smoothstep } from '@futuremagic/core';
import { type Pose, type Skeleton, boneIndex, qAxisAngle, qInvMul, qMul, qRotate } from '@futuremagic/motion';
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
  private readonly head: number;
  /** The middle of the skull over the head bone (m, at this size). */
  private skull = SKULL;
  private readonly at = [0, 0, 0];
  /** How far the hammer is turned out at the wrist now (rad). */
  private turnOut = 0;
  /** How far the hand is raised from the work now (0 on it, 1 at the top of a stroke). */
  lift = 0;
  /** Strokes that have landed so far (for a sound, a spark). */
  strikes = 0;

  constructor(skeleton: Skeleton, readonly work: ArmWork, seed: number) {
    this.rng = new Rng(seed);
    this.ua = boneIndex(skeleton, 'upperarm_r');
    this.la = boneIndex(skeleton, 'lowerarm_r');
    this.hand = boneIndex(skeleton, 'hand_r');
    this.head = boneIndex(skeleton, 'head');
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
    this.skull = SKULL * size;
    turner.fk(pose);
    const { wr, wp } = turner, q = this.q;
    const ua = this.ua, la = this.la, h = this.hand;
    const target = [wp[h * 3] + out * sc, wp[h * 3 + 1] + lift * sc, wp[h * 3 + 2] + back * sc];
    // Never quite straight: near a straight arm the elbow swings a long way for a little of the hand's.
    const reach = (1 - 0.07 * k) * (dist(wp, ua, la) + dist(wp, la, h));
    const tx = target[0] - wp[ua * 3], ty = target[1] - wp[ua * 3 + 1], tz = target[2] - wp[ua * 3 + 2], tl = Math.hypot(tx, ty, tz);
    if (tl > reach) { const f = reach / tl; target[0] = wp[ua * 3] + tx * f; target[1] = wp[ua * 3 + 1] + ty * f; target[2] = wp[ua * 3 + 2] + tz * f; }
    const handWorld = q.subarray(0, 4), want = q.subarray(12, 16), r = q.subarray(16, 20);
    handWorld.set(wr.subarray(h * 4, h * 4 + 4));
    turner.reach(pose, ua, la, h, target, ELBOW);
    // The wrist: its turn in the world as the clip had it, cocked back about the body's side axis; the hammer turned
    // out to the side at the wrist as far as it takes to keep its head clear of the smith's own (whatever their size:
    // on a short person the work is higher against the body and the raised hammer nearer the head).
    if (this.work === 'hammer') {
      // Turned the way that takes it off the head (kept while it is turned), the least that clears it, or the most.
      const c = cock * k;
      const way = Math.abs(this.turnOut) > 0.05 ? Math.sign(this.turnOut) : this.wrist(handWorld, c, 0.4, want, wp) >= this.wrist(handWorld, c, -0.4, want, wp) ? 1 : -1;
      let need = way * OUT_TURNS[OUT_TURNS.length - 1];
      for (const a of OUT_TURNS) if (this.wrist(handWorld, c, way * a, want, wp) >= HEAD_ROOM) { need = way * a; break; }
      this.turnOut += Math.abs(need) > Math.abs(this.turnOut) ? clamp(need - this.turnOut, -dt * 8, dt * 8) : clamp(need - this.turnOut, -dt * 1.5, dt * 1.5);
    }
    this.wrist(handWorld, cock * k, this.turnOut * k, want, wp);
    qInvMul(wr, la * 4, want, 0, r, 0);
    pose.rotations.set(r, h * 4);
  }

  /** The hand's world turn (into `want`) cocked back by `cock` and turned out by `out` (rad); how far the hammer's head
   * is then from the middle of the head (m). */
  private wrist(handWorld: Float64Array, cock: number, out: number, want: Float64Array, wp: Float64Array): number {
    const q = this.q, c = q.subarray(16, 20), o = q.subarray(20, 24);
    qAxisAngle(-1, 0, 0, cock, c, 0);
    qAxisAngle(0, 1, 0, -out, o, 0);
    qMul(c, 0, handWorld, 0, want, 0);
    qMul(o, 0, want, 0, c, 0);
    want.set(c);
    const h = this.hand, at = this.at;
    qRotate(want, 0, HAMMER_HEAD, 0, at, 0);
    const hd = this.head * 3;
    return Math.hypot(wp[h * 3] + at[0] - wp[hd], wp[h * 3 + 1] + at[1] - wp[hd + 1] - this.skull, wp[h * 3 + 2] + at[2] - wp[hd + 2]);
  }
}

/** The hammer's head kept this far from the middle of the smith's head (m), and the wrist turns tried to keep it (rad). */
export const HEAD_ROOM = 0.25, SKULL = 0.09;
const OUT_TURNS = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2];

/** Distance between bones a and b (world positions `wp`). */
function dist(wp: Float64Array, a: number, b: number): number {
  return Math.hypot(wp[a * 3] - wp[b * 3], wp[a * 3 + 1] - wp[b * 3 + 1], wp[a * 3 + 2] - wp[b * 3 + 2]);
}

/** Which way a straight right arm's elbow bends: out, down and back. */
const ELBOW = [-0.6, -0.4, -1];

/**
 * The hammer's head in the right hand's frame (m): where the grip (src/render/hero/grips.ts, hand_r: 5 cm out along
 * the bone and 5 cm in front, turned 1.27 rad about x) puts the head of the smith's hammer (render/arms.ts: 26 cm
 * up the haft). A held thing keeps its own size whoever holds it.
 */
export const HAMMER_HEAD: number[] = [-0.02, 0.05 + 0.26 * Math.cos(Math.PI / 2 - 0.3), 0.05 + 0.26 * Math.sin(Math.PI / 2 - 0.3)];

/** Where the hammer's head is in the body's frame, from the hand's world turn and place (`wr`, `wp` of a pose). */
export function hammerHead(wr: Float64Array, wp: Float64Array, hand: number, out: number[] = [0, 0, 0]): number[] {
  qRotate(wr, hand * 4, HAMMER_HEAD, 0, out, 0);
  out[0] += wp[hand * 3]; out[1] += wp[hand * 3 + 1]; out[2] += wp[hand * 3 + 2];
  return out;
}
