/**
 * One person's body (plan 2f): motion matching over the shared database for walking (starts, stops, turns and
 * pivots out of the data, after Daniel Holden), arriving on a spot facing its way; activities at spots (acts.ts)
 * with their ways in and out; every change of what plays inertialized (the old pose's difference and momentum fade
 * on springs, nothing blends or snaps); planted feet held where they came down, on the real ground and floors; the
 * right arm's work; the head turning to what it looks at. The game holds where the body is (its walker) and says
 * what it wants; the body follows it without sliding.
 *
 * Sizes: the database is the reference body's; a body of another size plays it scaled by its legs (`size`), so its
 * strides and its travel agree. Engine-neutral and pure: poses are flat arrays on the person's own skeleton (rig.ts).
 */
import { angleDiff, clamp, deriveSeed } from '@futuremagic/core';
import {
  FootLock, Inertializer, type MatchGoal, type MotionState, MotionMatcher, type MoveGoal, type Mover, type Pose, type PoseSearch,
  arriveGoal, boneIndex, createMover, createPose, predictMover, qMulInv, qToScaledAxis, stepMover, tagMask,
} from '@futuremagic/motion';
import type { Database } from '@futuremagic/motion';
import { ArmStrokes } from './arm';
import type { Posture } from './acts';
import { Gaze, type Place, type Point } from './gaze';
import { ActivityPlayer, type ActSpot } from './player';
import { type BodyRig, LEGS } from './rig';
import { PoseTurner } from './turn';

/** The yaw of the game's walker (0 faces −z) as the body's (0 faces +z), and back. */
export const bodyYaw = (walkerYaw: number): number => walkerYaw + Math.PI;
export const walkerYaw = (body: number): number => body - Math.PI;

/** What a bearing shows on a body (@futuremagic/mind `expression().bearing`; any part may be left out). */
export interface BodyBearing {
  /** Walking pace, times ordinary (0.6..1.5). */
  pace?: number;
  /** 0 slumped, 1 upright (0.5 ordinary). */
  upright?: number;
  /** Small restless moves, 0..1. */
  fidget?: number;
  /** How often the eyes wander, 0..1. */
  glance?: number;
  /** How long someone looked at is held, 0..1. */
  eyeContact?: number;
}

/**
 * What the game says of a body each frame. Yaws are the walker's (0 faces −z; `bodyYaw` turns one round).
 */
export interface BodyState {
  /** Where the game holds the body: its feet on the ground or floor. */
  x: number; y: number; z: number; yaw: number;
  /** How it wants to move (world m/s) and face, from its controls; null or absent: stand. */
  want?: { vx: number; vz: number; yaw: number } | null;
  /** At a spot, doing an activity there (acts.ts ids): the body walks onto the spot and goes into it. `y` the floor (or bed) there. */
  act?: { id: string; posture: Posture; x: number; y: number; z: number; yaw: number } | null;
  /** What it looks at (world), or null. */
  look?: Point | null;
  bearing?: BodyBearing;
  /** What the right hand holds. */
  hold?: 'hammer' | null;
}

export interface BodyOptions {
  /** The person's seed: loops' phases, glances, strokes. */
  seed: number;
  /** The ground or floor under (x, z) (feet are put on it); default flat at the body's height. */
  ground?: (x: number, z: number) => number;
}

/** The shared parts of the people's motion: the database (reference body), its search and rig. */
export interface SharedMotion {
  readonly db: Database;
  readonly search: PoseSearch;
  readonly rig: BodyRig;
}

/** Walking frames only (no activity clips), and no running unless wanted. */
function masks(db: Database): { act: number; run: number } {
  return { act: db.tags.includes('act') ? tagMask(db, ['act']) : 0, run: db.tags.includes('run') ? tagMask(db, ['run']) : 0 };
}

const ARRIVE = 0.12;
/** Back onto the game's place: this share of the gap a second (1/s), at most this fast (m/s), never further than LEASH (m). */
const PULL = 1.5, PULL_MAX = 0.6, LEASH = 0.8;
/** The least a knee is bent before the feet are reached for (rad). */
const MIN_KNEE = 0.08;

export class PersonBody {
  /** The pose to draw on the person's own skeleton (`rig`), relative to `place`. */
  readonly pose: Pose;
  /** Where the body is drawn: its place on the ground (world) and facing (0 along +z). */
  readonly place: Place = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Where the eyes look (world), or null for ahead. */
  eyes: Point | null = null;
  /** What the right hand holds, and how tight it closes (0..1). */
  holding: 'hammer' | null = null;
  grip = 0;
  /** Walking, or at an activity. */
  mode: 'walk' | 'act' = 'walk';
  /** The person's size against the database's body. */
  readonly size: number;
  /** The strokes of the right arm, while it works. */
  arm: ArmStrokes | null = null;

  readonly matcher: MotionMatcher;
  readonly player: ActivityPlayer;
  readonly feet: FootLock;
  private readonly gaze: Gaze;
  private readonly turner: PoseTurner;
  private readonly mover: Mover;
  private readonly masks: { act: number; run: number };
  private readonly inertia: Inertializer;
  private readonly raw: Pose;
  private readonly prevRaw: Pose;
  private readonly rawVel: Float32Array;
  private readonly rootVel = new Float32Array(3);
  private readonly src: MotionState;
  private readonly dst: MotionState;
  private readonly q = new Float64Array(4);
  private first = true;
  private approach: Place | null = null;
  private trying = 0;
  private actKey = '';
  private readonly ground?: (x: number, z: number) => number;
  private readonly spine: number;
  private readonly neck: number;
  private readonly seed: number;
  private armK = 0;

  constructor(readonly shared: SharedMotion, readonly rig: BodyRig, options: BodyOptions) {
    const db = shared.db;
    this.seed = options.seed;
    this.size = rig.leg / shared.rig.leg;
    this.matcher = new MotionMatcher(db, shared.search, { followMaxDistance: 0.6, followRatio: 0.15, followMin: 0.03 });
    this.player = new ActivityPlayer(db, this.size, deriveSeed(options.seed, 'player'));
    this.feet = new FootLock(rig.skeleton, LEGS, options.ground ? { ground: options.ground } : {});
    this.ground = options.ground;
    this.gaze = new Gaze(rig.skeleton, deriveSeed(options.seed, 'gaze'));
    this.turner = new PoseTurner(rig.skeleton);
    this.mover = createMover();
    this.masks = masks(db);
    const nb = db.bones;
    this.inertia = new Inertializer(nb);
    this.pose = createPose(rig.skeleton);
    this.raw = createPose(db.skeleton);
    this.prevRaw = createPose(db.skeleton);
    this.rawVel = new Float32Array(nb * 3);
    const state = (): MotionState => ({ rotations: new Float32Array(nb * 4), angular: new Float32Array(nb * 3), root: new Float32Array(3), rootVelocity: new Float32Array(3), travel: new Float32Array(3), turn: 0 });
    this.src = state(); this.dst = state();
    this.spine = boneIndex(rig.skeleton, 'spine_02');
    this.neck = boneIndex(rig.skeleton, 'neck_01');
    this.knees = [boneIndex(rig.skeleton, 'calf_l'), boneIndex(rig.skeleton, 'calf_r')];
    // Which way the knees bend in the data (about the shin's own x): the foot lock's reach needs a knee never quite straight.
    let sum = 0;
    const k = boneIndex(db.skeleton, 'calf_l');
    for (let f = 0; f < db.frames; f += 7) { const o = (f * db.bones + k) * 4; sum += db.rotations[o] * Math.sign(db.rotations[o + 3] || 1); }
    this.kneeSign = sum >= 0 ? 1 : -1;
  }

  private readonly knees: number[];
  private readonly kneeSign: number;

  /** Knees bent at least a little (a straight leg has no side to bend to, and its reach could fold it either way). */
  private bendKnees(pose: Pose): void {
    for (const b of this.knees) {
      const o = b * 4, r = pose.rotations;
      const w = r[o + 3] < 0 ? -1 : 1, a = 2 * Math.atan2(r[o] * w, r[o + 3] * w) * this.kneeSign;
      if (a >= MIN_KNEE) continue;
      const d = ((MIN_KNEE - a) * this.kneeSign) / 2, sn = Math.sin(d), c = Math.cos(d), x = r[o], y = r[o + 1], z = r[o + 2], ww = r[o + 3];
      // r * rotation about x by 2d
      r[o] = ww * sn + x * c; r[o + 1] = y * c + z * sn; r[o + 2] = z * c - y * sn; r[o + 3] = ww * c - x * sn;
    }
  }

  /** Puts the body somewhere at once (a person first seen, or moved by the game): standing, facing `yaw` (walker's). */
  placeAt(x: number, y: number, z: number, yaw: number): void {
    const s = this.size, by = bodyYaw(yaw);
    this.mode = 'walk';
    this.matcher.place(x / s, z / s, by);
    Object.assign(this.mover, createMover(x / s, z / s, by));
    Object.assign(this.place, { x, y, z, yaw: by });
    this.feet.reset();
    this.inertia.reset();
    this.hasPrev = false;
    this.srcVel = null;
    this.first = true;
  }

  /** Steps the body by dt towards what the game says. */
  update(dt: number, st: BodyState): void {
    if (this.first) this.placeAt(st.x, st.y, st.z, st.yaw);
    const s = this.size;
    const act = st.act ?? null, key = act ? `${act.id}/${act.posture}/${act.x.toFixed(1)},${act.z.toFixed(1)}` : '';
    let switched = this.first;
    this.first = false;
    // Leave an activity when the game no longer has the body at it (or at another).
    if (this.mode === 'act' && key !== this.actKey) this.player.leave();
    if (this.mode === 'act' && this.player.done) {
      // Walking again from where the activity left the body.
      const p = this.player.place;
      this.mode = 'walk';
      this.matcher.place(p.x / s, p.z / s, p.yaw);
      Object.assign(this.mover, createMover(p.x / s, p.z / s, p.yaw));
      Object.assign(this.place, p);
      // The feet stay where they stand: each lets go as it lifts for its first step.
      switched = true;
    }
    if (this.mode === 'walk') {
      if (act && key !== this.actKey) { this.actKey = key; this.trying = 0; this.approach = null; }
      if (!act) { this.actKey = ''; this.approach = null; }
      if (act && !this.approach) this.approach = this.player.approach(this.spot(act));
      switched = this.walk(dt, st, act) || switched;
    } else {
      this.player.step(dt);
      this.raw.rotations.set(this.player.pose.rotations);
      this.raw.root.set(this.player.pose.root);
      Object.assign(this.place, this.player.place);
      if (this.player.switched) { switched = true; this.inertiaHalflife = this.player.halflife; }
    }
    this.blend(dt, switched);
    this.layer(dt, st);
  }

  private inertiaHalflife = 0.15;
  /** How far from its spot the body was when it went into its activity (m; for checks). */
  arrivedOff = 0;

  private spot(a: NonNullable<BodyState['act']>): ActSpot {
    return { id: a.id, posture: a.posture, x: a.x, y: a.y, z: a.z, yaw: bodyYaw(a.yaw) };
  }

  /** Walking (or standing) by motion matching; going into the act once on its spot. Whether the pose jumped. */
  private walk(dt: number, st: BodyState, act: BodyState['act']): boolean {
    const s = this.size, m = this.mover, mm = this.matcher;
    const pace = clamp(st.bearing?.pace ?? 1, 0.6, 1.5);
    let goal: MoveGoal;
    const a = this.approach;
    if (act && a) {
      // Walk onto the way in's start and face it, on the body's own (the game holds it near).
      // Facing the way it goes, and the spot's way for the last steps.
      const near = Math.hypot(a.x / s - m.x, a.z / s - m.z) * s < 0.3;
      goal = arriveGoal(m, a.x / s, a.z / s, (1.25 * pace) / s, near ? a.yaw : undefined);
      stepMover(m, goal, dt);
      this.trying += dt;
    } else {
      // The game's way, and a pull back onto the game's place: the body keeps near where the game holds it, on its own
      // feet (put there outright, it lags at every start and stop and the pull drags its planted feet).
      const w = st.want, gx = st.x / s - m.x, gz = st.z / s - m.z, gd = Math.hypot(gx, gz);
      const pull = Math.min(PULL * gd, PULL_MAX / s) / Math.max(gd, 1e-6);
      goal = w ? { vx: w.vx / s + gx * pull, vz: w.vz / s + gz * pull, yaw: bodyYaw(w.yaw) } : { vx: gx * pull, vz: gz * pull, yaw: bodyYaw(st.yaw) };
      if (Math.hypot(goal.vx, goal.vz) * s < 0.12 && !w) { goal.vx = 0; goal.vz = 0; }
      stepMover(m, goal, dt);
      // Never far from it.
      const far = Math.hypot(st.x / s - m.x, st.z / s - m.z) * s;
      if (far > LEASH) { const k = 1 - LEASH / far; m.x += (st.x / s - m.x) * k; m.z += (st.z / s - m.z) * k; }
    }
    const fast = Math.hypot(goal.vx, goal.vz) * s > 2.6;
    const mg: MatchGoal = { exclude: this.masks.act | (fast ? 0 : this.masks.run), future: (t, out) => { predictMover(m, goal, t, out); } };
    mm.update(dt, mg);
    this.raw.rotations.set(mm.pose.rotations);
    this.raw.root.set(mm.pose.root);
    this.place.x = mm.x * s; this.place.z = mm.z * s; this.place.yaw = mm.yaw;
    this.place.y = this.ground ? this.ground(this.place.x, this.place.z) : st.y;
    // On the spot (or near enough after trying a while): into the activity.
    if (act && a) {
      const d = Math.hypot(this.place.x - a.x, this.place.z - a.z), turn = Math.abs(angleDiff(this.place.yaw, a.yaw));
      const settled = mm.speed() * s < 0.3;
      this.arrivedOff = d;
      if ((d < ARRIVE && turn < 0.3 && settled) || (this.trying > 4 && settled && d < 0.35 && turn < 0.6) || this.trying > 12) {
        this.mode = 'act';
        this.player.start(this.spot(act), { ...this.place });
        this.player.step(0);
        this.raw.rotations.set(this.player.pose.rotations);
        this.raw.root.set(this.player.pose.root);
        Object.assign(this.place, this.player.place);
        this.inertiaHalflife = this.player.halflife;
        return true;
      }
    }
    return false;
  }

  /** The raw pose (matcher or activity) through the body's own inertializer: a jump in what plays fades out. */
  private blend(dt: number, switched: boolean): void {
    const nb = this.shared.db.bones, raw = this.raw, prev = this.prevRaw, q = this.q;
    // The raw motion's own velocity (finite differences).
    if (dt > 0) {
      for (let i = 0; i < nb; i++) {
        qMulInv(raw.rotations, i * 4, prev.rotations, i * 4, q, 0);
        if (q[3] < 0) { q[0] = -q[0]; q[1] = -q[1]; q[2] = -q[2]; q[3] = -q[3]; }
        qToScaledAxis(q, 0, this.rawVel, i * 3);
        for (let k = 0; k < 3; k++) this.rawVel[i * 3 + k] /= dt;
      }
    }
    if (switched && dt > 0 && this.hasPrev) {
      // From what played (and its momentum) to what plays now: the offsets take up the difference.
      const src = this.src, dst = this.dst;
      src.rotations.set(prev.rotations); src.root.set(prev.root); src.angular.set(this.srcVel ?? this.rawVel); src.rootVelocity.set(this.rootVel);
      dst.rotations.set(raw.rotations); dst.root.set(raw.root); dst.angular.fill(0); dst.rootVelocity.fill(0);
      this.inertia.transition(src, dst);
    }
    if (!switched && dt > 0) {
      this.srcVel ??= new Float32Array(nb * 3);
      this.srcVel.set(this.rawVel);
      for (let k = 0; k < 3; k++) this.rootVel[k] = (raw.root[k] - prev.root[k]) / dt;
    }
    this.inertia.update(this.inertiaHalflife, dt);
    this.inertia.apply(raw.rotations, raw.root, this.pose.rotations, this.pose.root);
    prev.rotations.set(raw.rotations);
    prev.root.set(raw.root);
    this.hasPrev = true;
  }

  private hasPrev = false;

  private srcVel: Float32Array | null = null;

  /** Size, bearing, the arm's work, gaze and the feet on top of the pose. */
  private layer(dt: number, st: BodyState): void {
    const pose = this.pose, s = this.size, t = this.turner;
    pose.root[0] *= s; pose.root[1] *= s; pose.root[2] *= s;
    const posture = this.mode === 'act' ? this.player.posture : 'stand';
    // Bearing: a slumped body bends forward at the chest and hangs its head; an upright one stands tall.
    const upright = clamp(st.bearing?.upright ?? 0.5, 0, 1);
    t.fk(pose);
    if (posture !== 'lie') {
      t.turn(pose, this.spine, 1, 0, 0, (0.5 - upright) * 0.28);
      t.turn(pose, this.neck, 1, 0, 0, (0.5 - upright) * 0.22);
    }
    // The right arm's work, faded in and out with the activity.
    const work = this.mode === 'act' ? this.player.def?.arm ?? null : null;
    if (work && (!this.arm || this.arm.work !== work)) this.arm = new ArmStrokes(this.rig.skeleton, work, deriveSeed(this.seed, 'arm', work));
    const goalK = work ? this.player.weight : 0;
    this.armK += clamp(goalK - this.armK, -dt / 0.4, dt / 0.4);
    if (this.arm) { this.arm.apply(dt, pose, t, s, this.armK); if (this.armK <= 0 && !work) this.arm = null; }
    this.holding = st.hold ?? null;
    this.grip = this.holding ? 1 : 0;
    // Gaze.
    const b = st.bearing;
    this.eyes = this.gaze.update(dt, pose, this.place, this.rig.soles, st.look ?? null, b?.glance ?? 0.4, b?.eyeContact ?? 0.5, posture !== 'lie');
    // Feet: planted ones held where they came down, on the ground or floor (standing only).
    if (posture === 'stand') {
      this.bendKnees(pose);
      const planted = this.planted;
      planted[0] = this.mode === 'walk' ? this.matcher.planted(0) : this.player.planted(0);
      planted[1] = this.mode === 'walk' ? this.matcher.planted(1) : this.player.planted(1);
      this.feet.apply(pose, this.place, planted, dt);
    } else { this.feet.reset(); this.planted[0] = this.planted[1] = false; }
  }

  private readonly planted = [false, false];

  /** What plays now: the activity's part and clip, or the clip walking is matched from. */
  get playing(): string {
    const db = this.shared.db;
    return this.mode === 'act' ? this.player.doing : `walk ${db.clips[db.clipOf[this.matcher.frame]]?.name ?? ''}`;
  }

  /** Whether foot k is held by the foot lock now. */
  footLocked(k: number): boolean { return this.feet.locked(k); }

  /** Whether the motion has foot k on the ground now (standing): what a watcher sees as a foot that should not move. */
  footPlanted(k: number): boolean { return this.planted[k]; }
}

export type { Place, Point };
