/**
 * What gives a body away, measured: feet that slide while planted (how far a held foot's drawn ankle drifts from
 * where it came down, over each contact) and poses that snap (the fastest any joint turns from one frame to the
 * next, against the fastest the motion capture itself turns one). For tests and the day check. Pure.
 */
import { type Database, type Pose, type Skeleton, boneIndex, forward, qRotate } from '@futuremagic/motion';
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

/**
 * The fastest any joint turns in the database's own motion (rad/s): what a snap is measured against. `skip`: clips
 * (and their mirror images) left out, whose capture has a fault in it that is no pace to allow.
 */
export function dataTurnRate(db: Database, percentile = 1, skip: readonly string[] = []): number {
  const rates: number[] = [];
  for (const c of db.clips) {
    if (skip.includes(c.name.replace(/ \(mirrored\)$/, ''))) continue;
    for (let i = c.start * db.bones; i < c.end * db.bones; i++) {
      const o = i * 3;
      rates.push(Math.hypot(db.angular[o], db.angular[o + 1], db.angular[o + 2]));
    }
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

  /**
   * One frame (the pose drawn at `place`); `standing`: false where feet are not meant to stand (sitting, lying);
   * `floor`: the floor's height (world; default the place's: a body sitting down or getting off a bed is raised
   * over it).
   */
  see(pose: Pose, place: Place, standing: boolean, what = '', floor = place.y): void {
    forward(this.sk, pose.rotations, 0, pose.root, 0, this.wr, this.wp);
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k] * 3, y = this.wp[f + 1] + place.y - floor, dy = Math.abs(y + floor - this.y[k]);
      this.y[k] = y + floor;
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

/** A range seen: its least and most. */
export interface Span { lo: number; hi: number }
const span = (): Span => ({ lo: Infinity, hi: -Infinity });
const widen = (s: Span, v: number): void => { s.lo = Math.min(s.lo, v); s.hi = Math.max(s.hi, v); };

/** What a smith's blows let a watcher see (strike.ts), from a body at the anvil. */
export interface Striking {
  readonly pose: Pose;
  readonly size: number;
  /** The blows at the anvil (fitted or captured), while at them. */
  readonly blows: { readonly strikes: number; readonly resting: boolean } | null;
  /** The middle of the anvil's face (model frame), while at it. */
  readonly anvilAt?: readonly number[] | null;
}

/** Half the anvil's face across and along (m, homes.ts: 0.8 by 0.4). */
const ANVIL_HALF = [0.4, 0.2];

/**
 * A smith's blows measured the way the reference was (strike.ts REF), in the body's side plane (y up, z forward):
 * the right shoulder's flexion (the upper arm against the trunk), the elbow's angle, the wrist's (forearm against the
 * hand), the trunk's lean from upright (hips to the shoulders' middle) and its turn (the shoulders' line against the
 * hips'), the knees' bend as each blow lands, the hips' way forward over the feet (the weight shifting), how high the
 * hammer's face lands against the anvil's face, how near its head comes to the smith's own and the time between
 * blows. Degrees and metres.
 */
export class StrikeMeter {
  readonly shoulder = span(); readonly elbow = span(); readonly wrist = span(); readonly lean = span(); readonly twist = span();
  /** The hips' way forward over the feet within the blow just gone (m), and each blow's. */
  private shift = span();
  readonly shifts: number[] = [];
  /** Each blow's knees (both, deg) as it lands, its face's lowest against the anvil's face (m), and the seconds since the last. */
  readonly knees: number[] = []; readonly landing: number[] = []; readonly periods: number[] = [];
  /** Each blow's elbow bend as it lands (deg from straight). */
  readonly bends: number[] = [];
  /** The nearest the hammer's head came to the middle of the head (m). */
  room = Infinity;
  private readonly wr: Float64Array;
  private readonly wp: Float64Array;
  private readonly b: Record<string, number>;
  private blows = -1;
  private low = Infinity;
  private since = 0;

  constructor(private readonly sk: Skeleton, private readonly faceAt: (wr: Float64Array, wp: Float64Array, hand: number, out: number[], face: boolean) => number[], private readonly skull: number) {
    const n = sk.names.length;
    this.wr = new Float64Array(n * 4); this.wp = new Float64Array(n * 3);
    this.b = Object.fromEntries(['upperarm_r', 'upperarm_l', 'lowerarm_r', 'hand_r', 'pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'head'].map((x) => [x, boneIndex(sk, x)]));
  }

  /** One frame of `body` hammering, the work's top `anvil` m over the ground (model frame: the ground at `soles`). */
  see(body: Striking, anvil: number, soles: number, dt: number): void {
    const st = body.blows;
    if (!st) return;
    const { wr, wp, b } = this, pt = (k: string) => [wp[b[k] * 3], wp[b[k] * 3 + 1], wp[b[k] * 3 + 2]];
    forward(this.sk, body.pose.rotations, 0, body.pose.root, 0, wr, wp);
    const sub = (p: number[], q: number[]) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    // Angles in the side plane, as a side view sees them.
    const side = (u: number[], v: number[]) => { const a = Math.atan2(u[2], u[1]) - Math.atan2(v[2], v[1]); return Math.abs((((a * 180) / Math.PI + 540) % 360) - 180); };
    const ua = pt('upperarm_r'), la = pt('lowerarm_r'), h = pt('hand_r'), hip = pt('pelvis'), shL = pt('upperarm_l');
    const mid = [(ua[0] + shL[0]) / 2, (ua[1] + shL[1]) / 2, (ua[2] + shL[2]) / 2], trunk = sub(mid, hip);
    widen(this.shoulder, side(sub(la, ua), [0, -trunk[1], -trunk[2]]));
    widen(this.elbow, 180 - side(sub(la, ua), sub(h, la)));
    const line = [0, 0, 0];
    qRotate(wr, b.hand_r * 4, [0, 1, 0], 0, line, 0);
    widen(this.wrist, side(sub(h, la), line));
    widen(this.lean, (Math.atan2(trunk[2], trunk[1]) * 180) / Math.PI);
    const yaw = (p: number[], q: number[]) => Math.atan2(p[2] - q[2], p[0] - q[0]);
    widen(this.twist, (((yaw(shL, ua) - yaw(pt('thigh_l'), pt('thigh_r'))) * 180) / Math.PI + 540) % 360 - 180);
    const fl = pt('foot_l'), fr = pt('foot_r');
    widen(this.shift, hip[2] - (fl[2] + fr[2]) / 2);
    const face = this.faceAt(wr, wp, b.hand_r, [0, 0, 0], true), head = this.faceAt(wr, wp, b.hand_r, [0, 0, 0], false), hd = pt('head');
    this.room = Math.min(this.room, Math.hypot(head[0] - hd[0], head[1] - hd[1] - this.skull * body.size, head[2] - hd[2]));
    // (Not while pausing between runs, nor where the face is not over the anvil: the hammer may be down at the smith's
    // side, or swing past the anvil's near edge lower than the work's top.)
    const a = body.anvilAt, over = !a || (Math.abs(face[0] - a[0]) < ANVIL_HALF[0] && Math.abs(face[2] - a[2]) < ANVIL_HALF[1]);
    if (!st.resting && over) this.low = Math.min(this.low, face[1] - soles - anvil);
    this.since += dt;
    if (st.strikes !== this.blows) {
      if (this.blows >= 0) {
        this.landing.push(this.low);
        if (!st.resting && this.since < 2) this.periods.push(this.since);
        const knee = (t: string, c: string, f: string) => side(sub(pt(c), pt(t)), sub(pt(f), pt(c)));
        this.knees.push((knee('thigh_l', 'calf_l', 'foot_l') + knee('thigh_r', 'calf_r', 'foot_r')) / 2);
        const u = sub(la, ua), v = sub(h, la);
        this.bends.push((Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / Math.hypot(...u) / Math.hypot(...v)))) * 180) / Math.PI);
      }
      if (this.blows >= 0) this.shifts.push(this.shift.hi - this.shift.lo);
      this.blows = st.strikes; this.low = Infinity; this.since = 0; this.shift = span();
    }
  }
}
