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
 * Each foot's drifts summed up as they end: the worst (and what played then), and every one over 2 cm. A meter says
 * whether a foot's drift is open, how far it went, and forgets it.
 */
abstract class Drifts {
  /** The largest drift (m). */
  worst = 0;
  /** What was playing when the worst drift passed 2 cm (the `what` given to `see`). */
  where = '';
  /** Drifts measured, and those over 2 cm. */
  count = 0;
  over2cm = 0;
  /** Every drift over 2 cm with what was playing when it passed 2 cm (for the day check's report). */
  readonly over: { far: number; what: string }[] = [];
  private readonly whatAt = ['', ''];

  protected abstract isOpen(k: number): boolean;
  protected abstract farOf(k: number): number;
  protected abstract forget(k: number): void;

  /** Foot k's drift is `far` now, while `what` plays. */
  protected passing(k: number, far: number, what: string): void {
    if (far > 0.02 && this.whatAt[k] === '') this.whatAt[k] = what;
  }

  /** Foot k's drift ends (if one is open). */
  protected end(k: number): void {
    if (!this.isOpen(k)) return;
    const far = this.farOf(k), what = this.whatAt[k];
    this.count++;
    if (far > this.worst) { this.worst = far; this.where = what; }
    if (far > 0.02) { this.over2cm++; this.over.push({ far, what }); }
    this.forget(k);
    this.whatAt[k] = '';
  }

  /** Closes the drifts still open. */
  close(): void { this.end(0); this.end(1); }
}

/**
 * Planted feet's drift: per contact (a foot held from its landing to its lift) the furthest the foot got from where
 * it landed, the foot being where it stands on: its ankle or its ball, whichever moved less (a foot rolls from heel
 * to toe: the ankle goes forward over a ball that stays; a sliding foot moves both).
 */
export class SlideMeter extends Drifts {
  /** Contacts measured. */
  get contacts(): number { return this.count; }
  private readonly feet: number[];
  private readonly balls: number[];
  private readonly at: (number[] | null)[];
  private readonly far: number[];
  private readonly farBall: number[];
  private readonly wr: Float64Array;
  private readonly wp: Float64Array;
  private readonly p = [0, 0, 0];

  constructor(private readonly sk: Skeleton) {
    super();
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
      this.passing(k, this.farOf(k), what);
    });
  }

  protected isOpen(k: number): boolean { return this.at[k] !== null; }
  protected farOf(k: number): number { return Math.min(this.far[k], this.farBall[k]); }
  protected forget(k: number): void { this.at[k] = null; }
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
  const m = new SlideMeter(db.skeleton), nf = db.feet.length;
  playData(db, (pose, place, f, name) => m.see(pose, place, [db.contacts[f * nf] === 1, db.contacts[f * nf + 1] === 1], name), () => m.close());
  return m;
}

/** Feet skating in the motion capture itself (`GroundMeter` over every walking clip, not mirrored). */
export function dataGround(db: Database): GroundMeter {
  const m = new GroundMeter(db.skeleton), act = db.tags.indexOf('act');
  playData(db, (pose, place, f, name) => m.see(pose, place, act < 0 || (db.tagBits[f] & (1 << act)) === 0, name), () => m.close());
  return m;
}

/** Every clip of `db` (not mirrored) played through on its own travel: `see` each frame, `end` after each clip. */
function playData(db: Database, see: (pose: Pose, place: Place, frame: number, clip: string) => void, end: () => void): void {
  const nb = db.bones, dt = 1 / db.fps;
  const pose = { rotations: new Float32Array(nb * 4), root: new Float32Array(3) };
  for (const c of db.clips) {
    if (c.mirrored) continue;
    const place = { x: 0, y: 0, z: 0, yaw: 0 };
    for (let f = c.start; f < c.end; f++) {
      pose.rotations.set(db.rotations.subarray(f * nb * 4, (f + 1) * nb * 4));
      pose.root.set(db.roots.subarray(f * 3, f * 3 + 3));
      see(pose, place, f, c.name);
      [place.x, place.z] = toWorld(place.x, place.z, place.yaw + 0.5 * db.turn[f] * dt, db.travel[f * 3] * dt, db.travel[f * 3 + 2] * dt);
      place.yaw += db.turn[f] * dt;
    }
    end();
  }
}

/** How near its standing height a heel is when down (m), and how little it may rise or fall in a frame (m). */
const ON_GROUND = 0.01, STILL = 0.002;

/**
 * Feet that skate: what a watcher sees, whatever the motion says. A foot is down while its heel (the ankle) is at
 * its standing height (within ON_GROUND) and neither coming down nor lifting; while it stays down, how far it goes
 * over the ground is summed (a foot rolling onto its ball lifts its heel and is no longer down). A skate is one stay
 * down that went over 2 cm.
 */
export class GroundMeter extends Drifts {
  /** Stays down measured. */
  get stays(): number { return this.count; }
  private readonly feet: number[];
  private readonly ankle: number;
  private readonly y = [0, 0];
  private readonly was: (number[] | null)[] = [null, null];
  private readonly far = [0, 0];
  private readonly wr: Float64Array;
  private readonly wp: Float64Array;

  constructor(private readonly sk: Skeleton) {
    super();
    this.feet = [boneIndex(sk, 'foot_l'), boneIndex(sk, 'foot_r')];
    this.wr = new Float64Array(sk.names.length * 4);
    this.wp = new Float64Array(sk.names.length * 3);
    // The ankle's standing height: the bind pose stands on the ground, and so do the clips (database.ts).
    forward(sk, sk.rotations, 0, sk.offsets.subarray(sk.root * 3, sk.root * 3 + 3), 0, this.wr, this.wp);
    this.ankle = this.wp[this.feet[0] * 3 + 1];
  }

  /** One frame (the pose drawn at `place`); `standing`: false where feet are not meant to stand (sitting, lying). */
  see(pose: Pose, place: Place, standing: boolean, what = ''): void {
    forward(this.sk, pose.rotations, 0, pose.root, 0, this.wr, this.wp);
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k] * 3, y = this.wp[f + 1], dy = Math.abs(y - this.y[k]);
      this.y[k] = y;
      if (!standing || y - this.ankle > ON_GROUND || dy > STILL) { this.end(k); continue; }
      const [ax, az] = toWorld(place.x, place.z, place.yaw, this.wp[f], this.wp[f + 2]);
      const w = this.was[k];
      if (w) {
        this.far[k] += Math.hypot(ax - w[0], az - w[1]);
        this.passing(k, this.far[k], what);
      }
      this.was[k] = [ax, az];
    }
  }

  protected isOpen(k: number): boolean { return this.was[k] !== null; }
  protected farOf(k: number): number { return this.far[k]; }
  protected forget(k: number): void { this.was[k] = null; this.far[k] = 0; }
}
