/**
 * What gives a body away, measured: feet that slide while planted (how far a held foot's drawn ankle drifts from
 * where it came down, over each contact) and poses that snap (the fastest any joint turns from one frame to the
 * next, against the fastest the motion capture itself turns one). For tests and the day check. Pure.
 */
import { type Database, type Pose, type Skeleton, boneIndex, forward } from '@futuremagic/motion';
import type { Place } from './gaze';
import { toWorld } from '@futuremagic/things';

/** World position of bone `b` of `pose` drawn at `place` (into out). */
export function boneWorld(sk: Skeleton, pose: Pose, place: Place, b: number, wr: Float64Array, wp: Float64Array, out: number[]): number[] {
  forward(sk, pose.rotations, 0, pose.root, 0, wr, wp);
  [out[0], out[2]] = toWorld(place.x, place.z, place.yaw, wp[b * 3], wp[b * 3 + 2]);
  out[1] = place.y + wp[b * 3 + 1];
  return out;
}

/**
 * Planted feet's drift: per contact (a foot held from its landing to its lift) the furthest the foot got from where
 * it landed, the foot being where it stands on: its ankle or its ball, whichever moved less (a foot rolls from heel
 * to toe: the ankle goes forward over a ball that stays; a sliding foot moves both).
 */
export class SlideMeter {
  /** The largest drift over any one contact (m). */
  worst = 0;
  /** Contacts measured. */
  contacts = 0;
  /** Drifts over 2 cm. */
  over2cm = 0;
  /** What was playing when the worst drift was seen (the `what` given to `see`). */
  where = '';
  /** Every drift over 2 cm with what was playing when it passed 2 cm (for the day check's report). */
  readonly slides: { far: number; what: string }[] = [];
  private readonly feet: number[];
  private readonly balls: number[];
  private readonly at: (number[] | null)[];
  private readonly far: number[];
  private readonly farBall: number[];
  private readonly wr: Float64Array;
  private readonly wp: Float64Array;
  private readonly p = [0, 0, 0];
  private readonly whatAt = ['', ''];

  constructor(private readonly sk: Skeleton) {
    this.feet = [boneIndex(sk, 'foot_l'), boneIndex(sk, 'foot_r')];
    this.balls = [boneIndex(sk, 'ball_l'), boneIndex(sk, 'ball_r')];
    this.at = [null, null];
    this.far = [0, 0];
    this.farBall = [0, 0];
    this.wr = new Float64Array(sk.names.length * 4);
    this.wp = new Float64Array(sk.names.length * 3);
  }

  /** One frame: the drawn pose and place, and which feet are held now. */
  see(pose: Pose, place: Place, held: readonly boolean[], what = ''): void {
    this.feet.forEach((b, k) => {
      if (!held[k]) { this.end(k); return; }
      const w = boneWorld(this.sk, pose, place, b, this.wr, this.wp, this.p);
      const o = this.balls[k] * 3, [wbx, wbz] = toWorld(place.x, place.z, place.yaw, this.wp[o], this.wp[o + 2]);
      const a = this.at[k];
      if (!a) { this.at[k] = [w[0], w[2], wbx, wbz]; this.far[k] = 0; this.farBall[k] = 0; return; }
      this.far[k] = Math.max(this.far[k], Math.hypot(w[0] - a[0], w[2] - a[1]));
      this.farBall[k] = Math.max(this.farBall[k], Math.hypot(wbx - a[2], wbz - a[3]));
      const far = this.drift(k);
      if (far > 0.02 && this.whatAt[k] === '') this.whatAt[k] = what;
    });
  }

  private drift(k: number): number { return Math.min(this.far[k], this.farBall[k]); }

  private end(k: number): void {
    if (!this.at[k]) return;
    this.contacts++;
    const far = this.drift(k);
    if (far > this.worst) { this.worst = far; this.where = this.whatAt[k]; }
    if (far > 0.02) { this.over2cm++; this.slides.push({ far, what: this.whatAt[k] }); }
    this.at[k] = null;
    this.whatAt[k] = '';
  }

  /** Closes the contacts still open. */
  close(): void { this.end(0); this.end(1); }
}

/** The fastest a joint turns between frames (rad/s), over everything seen. */
export class SnapMeter {
  worst = 0;
  /** Where the worst was seen (bone name, frame). */
  where = '';
  private prev: Float32Array | null = null;
  private frame = 0;
  constructor(private readonly sk: Skeleton) {}

  see(pose: Pose, dt: number): void {
    const r = pose.rotations;
    if (this.prev && dt > 0) {
      for (let i = 0; i < r.length; i += 4) {
        const d = Math.abs(r[i] * this.prev[i] + r[i + 1] * this.prev[i + 1] + r[i + 2] * this.prev[i + 2] + r[i + 3] * this.prev[i + 3]);
        const a = (2 * Math.acos(Math.min(1, d))) / dt;
        if (a > this.worst) { this.worst = a; this.where = `${this.sk.names[i / 4]} @${this.frame}`; }
      }
    }
    this.prev = Float32Array.from(r);
    this.frame++;
  }
}

/** The fastest any joint turns in the database's own motion (rad/s): what a snap is measured against. */
export function dataTurnRate(db: Database, percentile = 1): number {
  const rates: number[] = [];
  for (let i = 0; i < db.frames * db.bones; i++) {
    const o = i * 3;
    rates.push(Math.hypot(db.angular[o], db.angular[o + 1], db.angular[o + 2]));
  }
  rates.sort((a, b) => a - b);
  return rates[Math.min(rates.length - 1, Math.floor(rates.length * percentile))];
}

/** The same drift measured on the motion capture itself: every clip (not mirrored) played through on its own travel. */
export function dataSlide(db: Database): SlideMeter {
  const sk = db.skeleton, nb = db.bones, m = new SlideMeter(sk), dt = 1 / db.fps, nf = db.feet.length;
  const pose = { rotations: new Float32Array(nb * 4), root: new Float32Array(3) };
  for (const c of db.clips) {
    if (c.mirrored) continue;
    const place = { x: 0, y: 0, z: 0, yaw: 0 };
    for (let f = c.start; f < c.end; f++) {
      pose.rotations.set(db.rotations.subarray(f * nb * 4, (f + 1) * nb * 4));
      pose.root.set(db.roots.subarray(f * 3, f * 3 + 3));
      m.see(pose, place, [db.contacts[f * nf] === 1, db.contacts[f * nf + 1] === 1], c.name);
      [place.x, place.z] = toWorld(place.x, place.z, place.yaw + 0.5 * db.turn[f] * dt, db.travel[f * 3] * dt, db.travel[f * 3 + 2] * dt);
      place.yaw += db.turn[f] * dt;
    }
    m.close();
  }
  return m;
}
