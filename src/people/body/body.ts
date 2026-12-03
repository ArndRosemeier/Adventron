/**
 * One person's body (plan 2f): motion matching over the shared database for walking (starts, stops, turns and
 * pivots out of the data, after Daniel Holden), arriving on a spot facing its way; activities at spots (acts.ts)
 * with their ways in and out; every change of what plays inertialized (the old pose's difference and momentum fade
 * on springs, nothing blends or snaps); planted feet held where they came down, on the real ground and floors; the
 * hands' work (a smith's blows, strike.ts); the head turning to what it looks at. The game holds where the body is (its walker) and says
 * what it wants; the body follows it without sliding.
 *
 * Sizes: the database is the reference body's; a body of another size plays it scaled by its legs (`size`), so its
 * strides and its travel agree. Engine-neutral and pure: poses are flat arrays on the person's own skeleton (rig.ts).
 */
import { Rng, angleDiff, clamp, deriveSeed, smoothstep } from '@futuremagic/core';
import {
  FootLock, Inertializer, type MatchGoal, type MotionState, MotionMatcher, type MoveGoal, type Mover, type MoverOptions, type Pose, type PoseSearch,
  arriveGoal, boneIndex, createMover, createPose, forward, predictMover, qInvRotate, qNlerp, qMulInv, qToScaledAxis, stepMover, tagMask,
} from '@futuremagic/motion';
import type { Database } from '@futuremagic/motion';
import type { ClipMarks } from './database';
import { toWorld } from '@futuremagic/things';
import { Strike } from './strike';
import { Forged } from './forged';
import { type ActDef, actOf } from './acts';
import { boneWorld } from './measure';
import type { Posture } from './acts';
import { Gaze, type Place, type Point } from './gaze';
import { ActivityPlayer, type ActSpot } from './player';
import { type BodyRig, LEGS, boneQuat } from './rig';
import type { Holds } from './acts';
import { type Rests, restsOf } from './tools';
import { PoseTurner } from './turn';
import { alongWay, nearestAlong, walkOn, wayLength } from '../../world/townWays';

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
  /** The way the game's place walks (world x, z pairs): a body left behind on it follows it there, not straight across. */
  way?: readonly number[] | null;
  /**
   * At a spot, doing an activity there (acts.ts ids): the body walks onto the spot and goes into it when it is near
   * (APPROACH; further off it keeps to the game's place). `y` the floor there; `surface` the top of a seat or bed sat
   * or lain on; `work` the middle of the top of the thing worked at (an anvil's face: the blows land on it).
   */
  act?: { id: string; posture: Posture; x: number; y: number; z: number; yaw: number; surface?: number; work?: Point } | null;
  /** What it looks at (world), or null. */
  look?: Point | null;
  bearing?: BodyBearing;
  /** What the right hand holds at its work, if not what the act holds there (a thing of tools.ts; a hammer is in hand only while at the anvil). */
  hold?: string | null;
  /** Carried in the right hand whatever the body does, walking or at an act (a thing of tools.ts: a hatchet in a fight). */
  carry?: string | null;
  /**
   * Whether the body can be seen now (in the camera's view): one left far behind the game's place (FAR) is put there
   * only while unseen, else it walks after it. Absent: unseen.
   */
  seen?: boolean;
}

export interface BodyOptions {
  /** The person's seed: loops' phases, glances, strokes. */
  seed: number;
  /** The ground or floor under (x, z) (feet are put on it); default flat at the body's height. */
  ground?: (x: number, z: number) => number;
  /** Whether a body `r` across (m) standing at (x, z) would be inside something solid (furniture, a wall): it never steps there. */
  blocked?: (x: number, z: number, r: number) => boolean;
}

/** The shared parts of the people's motion: the database (reference body), its search and rig. */
export interface SharedMotion {
  readonly db: Database;
  readonly search: PoseSearch;
  readonly rig: BodyRig;
  /** Marked frames of a smith's captured blows, by clip (BodyDatabase `marks`). */
  readonly marks?: Readonly<Record<string, ClipMarks>>;
}

/** Walking frames only (no activity clips), and no running unless wanted. */
function masks(db: Database): { act: number; run: number; stand: number } {
  const of = (t: string) => (db.tags.includes(t) ? tagMask(db, [t]) : 0);
  // (Crouched frames of walking takes count as activity: never played walking, database.ts markCrouched.)
  return { act: of('act') | of('crouch'), run: of('run'), stand: of('stand') };
}

const ARRIVE = 0.12;
/** The body walks onto an act's spot by itself only from this near (m); further off it keeps to where the game holds it. */
export const APPROACH = 1.2;
/** An activity this near the spot of the one the body is at (m), in the same posture, follows it there without getting up. */
const SAME_SPOT = 0.2;
/** How far round a body keeps from solid things (m). */
const BODY_R = 0.18;
/**
 * A body already in something solid (stood up on a bench's footprint) steps out of it, never deeper (m: no more than
 * this deeper a step); the clear floor it is out to is at least ESCAPE_R round (not the hand's breadth between a bench
 * and its table).
 */
const DEEPER = 0.01, ESCAPE_R = 0.1;
/** Stepping off a bench's footprint onto the free floor (m/s): an unhurried step. */
const STEP_OFF = 0.7;
/** The game's place this far (m) from the spot the body just got up from is no longer on it: the body goes after it. */
const LEFT = 0.3;
/** The points a body goes round by to the place before an act's spot (to its side, behind it; m, its own frame). */
const DETOURS: readonly (readonly [number, number])[] = [[0, 0.7], [0.7, 0.5], [-0.7, 0.5], [0.9, 0], [-0.9, 0], [0.9, -0.6], [-0.9, -0.6]];
/**
 * Back onto the game's place: this share of the gap a second (1/s), at most PULL_MAX (m/s) while within LEASH (m);
 * further behind (the game's place went on while the body was still getting up), a brisk walk after it, up to CATCH
 * (m/s). Never put there at once while it can be seen; unseen, beyond FAR (m).
 */
const PULL = 1.5, PULL_MAX = 0.6, LEASH = 0.8, CATCH = 1.8, FAR = 8;
/** Up or down steps (or a slope): how fast the body climbs at most (m/s), the ground's rise taken over this far either side of it (m, about a stride). */
const STAIR_CLIMB = 0.4, STAIR_LOOK = 0.5;
/** A body left behind on the game's way makes for the point this far ahead of it on the way (m). */
const FOLLOW = 1;
/** And this far ahead where a corner stands between it and the further point (m). */
const FOLLOW_TIGHT = 0.25;
/** Walking a way: steered towards the point this far ahead on it (m), braking for its end at this (m/s²). */
const WAY_AHEAD = 0.8, WAY_BRAKE = 1.1;
/** Stepping onto where the game stands it: braking at this (m/s²); and closer than this (m), still, it does not step at all. */
const ARRIVE_BRAKE = 1.1, STILL_GAP = 0.12;
/** Still this long (s), the body stands about (the standing loop). */
const STAND_AFTER = 0.4;
/** A body come to a stop this near where the game stands it stands there (m). */
const STAND_OFF = 0.4;
/** The second ahead the search is shown, worked out in steps of this rate (1/s). */
const TRACK_SECS = 1, TRACK_RATE = 30;
/** First seen this near its activity's spot, the body is at it already (m). */
const AT_ONCE = 0.5;
/** A step into something solid is tried turned this much along its edge, the least first (rad). */
const SLIDE_TURNS = [0.5, -0.5, 1, -1, 1.5, -1.5];
/** A step slid along one way alone keeps at least this share of its larger part, else it is turned instead. */
const SLIDE_SHARE = 0.3;
/** How far the body may get from a planted foot before the foot lock lets it go (m, at the database's size). */
const UNLOCK = 0.3;
/** Sooner sideways (m): a foot held well out to the side as the body goes on reads as a lunge. */
const UNLOCK_ACROSS = 0.12;
/** The most the hips sink for a held foot (m): one that would need more is let go (a body hurrying after its place sank into a crouch at every step). */
const MAX_DROP = 0.06;
/** How high a foot stepping back under the body is lifted at most (m, at the database's size). */
const STEP_LIFT = 0.08;
/** How far a wrist bends with ease, and at most (radians, the hand's turn on its forearm from straight). */
const WRIST_EASY = 0.87, WRIST_MOST = 1.15;
/** No turn (a quaternion, xyzw). */
const NO_TURN = new Float32Array([0, 0, 0, 1]);
/** Which way the elbows point reaching to a table: down, back and out. */
const ELBOW_R = [-0.6, -0.4, -1], ELBOW_L = [0.6, -0.4, -1];
/** Which way the elbows point with the hands bound behind the back: out to the side and a little back. */
const BOUND_ELBOW_R = [-1, -0.2, -0.5], BOUND_ELBOW_L = [1, -0.2, -0.5];
/** Bound hands: crossed at the small of the back, this far behind the hips and up from them, this far apart (m, for a body of the shared rig's size). */
const BOUND_BACK = 0.2, BOUND_UP = 0.08, BOUND_APART = 0.05;
/** How far into the hands' work at the anvil (`armK`) the hammer and tongs are in hand (taken up or laid down there). */
const TOOLS_TAKEN = 0.3;
/** The least time the hands take from the work down to the hammer and tongs on the anvil, or up from them (s). */
const TOOLS_REACH = 0.2;
/** How fast the hands' work goes from nothing to all (1/s) about the moment the tools are taken up or laid down in a
 * captured way in or out: the hands are at them from 0.5 s before to 0.6 s after (`toolReach`). */
const TOOLS_PACE = 0.6;

/** How far the hands are down at the tools lying on the anvil, by how far into the work (`k`): all the way as they take or lay them down. */
function toolReach(k: number): number {
  return k < TOOLS_TAKEN ? smoothstep(0.02, TOOLS_TAKEN, k) : 1 - smoothstep(TOOLS_TAKEN, 0.65, k);
}

/** Walking up or down (a step, a sill): how quickly the body follows the ground's height (half-life, s), and at most (m/s). */
const RISE_HALFLIFE = 0.06, RISE = 2;

/** How long a draw of the thread takes, sewing (s). */
const SEW_DRAW = 0.9;
/** Which way a straight knee bends: forward. */
const KNEE_POLE = [0, 0, 1];
/** The least a knee is bent before the feet are reached for (rad). */
const MIN_KNEE = 0.08;

export class PersonBody {
  /** The pose to draw on the person's own skeleton (`rig`), relative to `place`. */
  readonly pose: Pose;
  /** Where the body is drawn: its place on the ground (world) and facing (0 along +z). */
  readonly place: Place = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Where the eyes look (world), or null for ahead. */
  eyes: Point | null = null;
  /** What the right hand holds (a thing of tools.ts), and how tight it closes (0..1); what the left holds. */
  holding: string | null = null;
  holdingLeft: string | null = null;
  grip = 0;
  /** Walking, or at an activity. */
  mode: 'walk' | 'act' = 'walk';
  /** The person's size against the database's body. */
  readonly size: number;
  /** The blows at the anvil, while at them. */
  strike: Strike | null = null;
  /** A smith's captured blows fitted to the anvil, while at them. */
  forged: Forged | null = null;
  /** The blows at the anvil, fitted or captured (for checks). */
  get blows(): Strike | Forged | null { return this.strike ?? this.forged; }

  readonly matcher: MotionMatcher;
  readonly player: ActivityPlayer;
  readonly feet: FootLock;
  private readonly gaze: Gaze;
  private readonly turner: PoseTurner;
  private readonly mover: Mover;
  private readonly masks: { act: number; run: number; stand: number };
  /** Where the body stands, come to a stop near the game's place (its x, z; the game's place's x, z then), till that moves on. */
  private standAt: number[] | null = null;
  /** How long the body has stood still, facing the way it should, with nowhere to go (s). */
  private stillFor = 0;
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
  private readonly blocked?: (x: number, z: number, r: number) => boolean;
  /** The work's middle (model frame) while at it. */
  private readonly workAt = [0, 0, 0];
  /** The work (world) while at it, kept while the body leaves it. */
  private workWorld: Point | null = null;
  private readonly spine: number;
  private readonly neck: number;
  private readonly seed: number;
  private armK = 0;

  constructor(readonly shared: SharedMotion, readonly rig: BodyRig, options: BodyOptions) {
    const db = shared.db;
    this.seed = options.seed;
    this.size = rig.leg / shared.rig.leg;
    this.matcher = new MotionMatcher(db, shared.search, { followMaxDistance: 0.6, followRatio: 0.15, followMin: 0.03, followMaxAngle: Math.PI });
    this.player = new ActivityPlayer(db, this.size, deriveSeed(options.seed, 'player'), shared.marks);
    // A planted foot is held until the motion lifts it, a long stride away if need be (let go while down, it glides).
    this.feet = new FootLock(rig.skeleton, LEGS, { unlockRadius: UNLOCK * this.size, maxDrop: MAX_DROP * this.size, unlockAcross: UNLOCK_ACROSS * this.size, ...(options.ground ? { ground: options.ground } : {}) });
    this.ground = options.ground;
    this.blocked = options.blocked;
    this.gaze = new Gaze(rig.skeleton, deriveSeed(options.seed, 'gaze'));
    this.sewRng = new Rng(deriveSeed(options.seed, 'sew'));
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
    this.footBones = [boneIndex(db.skeleton, 'foot_l'), boneIndex(db.skeleton, 'foot_r')];
    this.fkRot = new Float64Array(nb * 4); this.fkPos = new Float64Array(nb * 3);
    this.footIk = [boneIndex(rig.skeleton, 'foot_l'), boneIndex(rig.skeleton, 'foot_r')];
    this.legBones = LEGS.flatMap((l) => [boneIndex(rig.skeleton, l.hip), boneIndex(rig.skeleton, l.knee), boneIndex(rig.skeleton, l.foot)]);
    this.armsR = ['upperarm_r', 'lowerarm_r', 'hand_r'].map((n) => boneIndex(rig.skeleton, n));
    this.armsL = ['upperarm_l', 'lowerarm_l', 'hand_l'].map((n) => boneIndex(rig.skeleton, n));
    this.pelvis = boneIndex(rig.skeleton, 'pelvis');
    this.legsWere = new Float32Array(this.legBones.length * 4);
    this.fkRot2 = new Float64Array(rig.skeleton.names.length * 4); this.fkPos2 = new Float64Array(rig.skeleton.names.length * 3);
    // The ankle's height standing (the bind pose stands on the ground).
    forward(rig.skeleton, rig.skeleton.rotations, 0, rig.skeleton.offsets.subarray(rig.skeleton.root * 3, rig.skeleton.root * 3 + 3), 0, this.fkRot2, this.fkPos2);
    this.ankleStand = this.fkPos2[this.footIk[0] * 3 + 1];
    this.ballIk = [boneIndex(rig.skeleton, 'ball_l'), boneIndex(rig.skeleton, 'ball_r')];
    this.ballStand = this.fkPos2[this.ballIk[0] * 3 + 1];
    this.headB = boneIndex(rig.skeleton, 'head');
    this.headStand = this.fkPos2[this.headB * 3 + 1] - this.ankleStand;
    // Which way the knees bend in the data (about the shin's own x): the foot lock's reach needs a knee never quite straight.
    let sum = 0;
    const k = boneIndex(db.skeleton, 'calf_l');
    for (let f = 0; f < db.frames; f += 7) { const o = (f * db.bones + k) * 4; sum += db.rotations[o] * Math.sign(db.rotations[o + 3] || 1); }
    this.kneeSign = sum >= 0 ? 1 : -1;
  }

  private readonly knees: number[];
  private readonly footBones: number[];
  private readonly footIk: number[];
  private readonly fkRot2: Float64Array;
  private readonly fkPos2: Float64Array;
  private readonly ankleStand: number;
  private readonly headB: number;
  private readonly headStand: number;

  /**
   * How tall the body is drawn now, against standing (the head over the lower ankle; 1 standing, under 0.8 reads as
   * crouched), and how far the foot lock has the hips down (m): for checks of what is seen.
   */
  stature(): { tall: number; lowered: number } {
    const t = this.turner, f = this.footIk;
    t.fk(this.pose);
    const wp = t.wp;
    return { tall: (wp[this.headB * 3 + 1] - Math.min(wp[f[0] * 3 + 1], wp[f[1] * 3 + 1])) / this.headStand, lowered: this.feet.lowered() };
  }
  private readonly ballIk: number[];
  private readonly ballStand: number;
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
    this.standAt = null;
    this.stillFor = 0;
    this.first = true;
  }

  /** Steps the body by dt towards what the game says. */
  update(dt: number, st: BodyState): void {
    if (this.first) this.placeAt(st.x, st.y, st.z, st.yaw);
    const s = this.size;
    const act = st.act ?? null, key = act ? `${act.id}/${act.posture}/${act.x.toFixed(1)},${act.z.toFixed(1)}` : '';
    let switched = this.first;
    // First seen where the game has it at its activity (the game loaded, met in bed or at the anvil): at it already,
    // not getting into bed or taking up the tools before the watcher's eyes.
    if (this.first && act && !st.want && Math.hypot(act.x - st.x, act.z - st.z) < AT_ONCE) { this.actKey = key; this.enterAct(act, true); }
    this.first = false;
    if (this.followOn(act, key)) switched = true;
    // Leave an activity when the game no longer has the body at it (or at another).
    if (this.mode === 'act' && key !== this.actKey) this.player.leave();
    if (this.mode === 'act' && this.player.done) {
      // Walking again from where the activity left the body.
      const p = this.player.place, sp = this.player.spot;
      // (The game may still hold its place at the spot left, on the bed or the seat, until the body is up: not a place
      // to be pulled back to.)
      this.leftAt = sp ? [sp.x, sp.z] : null;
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
      if (act && !this.approach) this.approach = this.player.approach(this.actSpot(act), this.place, this.blocked);
      switched = this.walk(dt, st, act) || switched;
    } else {
      this.setDrive();
      this.stepAct(dt);
      this.raw.rotations.set(this.player.pose.rotations);
      this.raw.root.set(this.player.pose.root);
      Object.assign(this.place, this.player.place);
      if (this.player.switched) { switched = true; this.inertiaHalflife = this.player.halflife; }
    }
    this.blend(dt, switched);
    this.layer(dt, st);
  }

  private inertiaHalflife = 0.15;
  /** The spot of the activity last left (world x, z), while the game's place is still on it. */
  private leftAt: number[] | null = null;
  /** How far from its spot the body was when it went into its activity (m; for checks). */
  arrivedOff = 0;

  private actSpot(a: NonNullable<BodyState['act']>): ActSpot {
    // A smith's captured blows: stood back off the spot so that they land on the work (forged.ts).
    const def = actOf(a.id, a.posture, (c) => this.shared.db.clips.some((x) => x.name === c)).def;
    const forged = a.work ? this.forgedFor(def) : null;
    // (A captured stance that steps in to the work: stood back from the spot, away from the work, as far as it steps.)
    const w = a.work, wd = w ? Math.hypot(w.x - a.x, w.z - a.z) : 0, back = def.back && w && wd > 0 ? def.back / wd : 0;
    const at = forged && w ? forged.stance(a, w, this.rig.soles) : back && w ? { x: a.x - (w.x - a.x) * back, z: a.z - (w.z - a.z) * back } : a;
    return { id: a.id, posture: a.posture, x: at.x, y: a.y, z: at.z, yaw: bodyYaw(a.yaw), ...(a.surface !== undefined ? { surface: a.surface } : {}) };
  }

  /** The fit of an act's captured blows (its loop's clip has its blows marked), made once per body; else null. */
  private forgedFor(def: ActDef | null | undefined): Forged | null {
    const clip = def?.hold?.right && def.hold.rests && !def.drive ? def.loop[0]?.clip : undefined, marks = clip ? this.shared.marks?.[clip] : undefined;
    if (!clip || !marks?.blows.length) return null;
    if (this.forgedClip !== clip) { this.forgedFit = new Forged(this.rig.skeleton, this.shared.db, clip, marks, this.size); this.forgedClip = clip; }
    return this.forgedFit;
  }

  private forgedFit: Forged | null = null;
  private forgedClip = '';

  /** Walking (or standing) by motion matching; going into the act once on its spot. Whether the pose jumped. */
  private walk(dt: number, st: BodyState, act: BodyState['act']): boolean {
    const s = this.size, m = this.mover, mm = this.matcher;
    const pace = clamp(st.bearing?.pace ?? 1, 0.6, 1.5);
    let goal: MoveGoal;
    /**
     * How the body steers from where a mover is, `t` seconds on (the same rule that steers it now, so that the second
     * the search is shown is the one the body will walk: a stop or a corner ahead seen before it is there). Null: the
     * goal now holds.
     */
    let steer: ((n: Mover, t: number) => MoveGoal) | null = null;
    const a = this.approach;
    // Only from near the spot (else the way straight there could cross a bed or a wall): further off, the game's way.
    const near = !!a && Math.hypot(a.x - this.place.x, a.z - this.place.z) < APPROACH;
    if (act && a && near) {
      // Walk onto the way in's start and face it, on the body's own (the game holds it near).
      // Facing the way it goes, and the spot's way for the last steps.
      const close = Math.hypot(a.x / s - m.x, a.z / s - m.z) * s < 0.3;
      // (Round what stands between, the anvil itself coming at it from the far side: by a point beside or behind the
      // way in that both legs of the way are open to.)
      const via = this.detour(a);
      // (The search is shown the goal now held for a second, not the braking to come: it overstates the way left,
      // so a step or two onto the spot is still taken as steps, not as a shuffle in the stance the body stands in.)
      goal = via ? arriveGoal(m, via.x / s, via.z / s, (1.25 * pace) / s, undefined) : arriveGoal(m, a.x / s, a.z / s, (1.25 * pace) / s, close ? a.yaw : undefined);
      // (Onto a spot up or down steps, too: no quicker than a stair is walked.)
      this.stairCap(goal);
      stepMover(m, goal, dt, turning(m, goal, s));
      this.trying += dt;
    } else {
      // The game's way, and a pull back onto the game's place: the body keeps near where the game holds it, on its own
      // feet (put there outright, it lags at every start and stop and the pull drags its planted feet).
      // The game's place still at the spot just left (getting up from a bed or seat and walking off): the body goes its
      // own way from where it stood up, not back onto the spot, till that place moves off it.
      if (this.leftAt && Math.hypot(st.x - this.leftAt[0], st.z - this.leftAt[1]) > LEFT) this.leftAt = null;
      const held = !!this.leftAt;
      let w = st.want, gx = held ? 0 : st.x / s - m.x, gz = held ? 0 : st.z / s - m.z;
      const gd = Math.hypot(gx, gz), gap = gd * s;
      if (gap > FAR && !st.seen) { this.placeAt(st.x, st.y, st.z, st.yaw); this.first = false; return true; }
      // Left behind on the game's way (still getting up as the place walked on): after it along the way, a stride
      // ahead at a time, at the way's own heading, not straight at the place across what the way goes round (the
      // side of a flight of steps, a corner).
      // (Also once the place is on its spot at the way's end: the body still behind takes the way there, round the
      // house to its door, not straight at the spot through a wall; at the way's own heading.)
      // (Still in what it stood up from, a bench's footprint, off its seat: first out of it the shortest way, onto the
      // free floor, never along the bench or on across the table at the place.)
      const out = !held && this.blocked?.(this.place.x, this.place.z, BODY_R) ? this.escapeOf(this.place.x, this.place.z, st.x, st.z) : null;
      if (out) {
        const tx = out.x / s - m.x, tz = out.z / s - m.z, td = Math.max(Math.hypot(tx, tz), 1e-6);
        gx = (tx / td) * Math.max(gd, STEP_OFF / s); gz = (tz / td) * Math.max(gd, STEP_OFF / s); w = null;
      } else if (st.way && !held && gap > LEASH) {
        // (Where a wall's corner stands between it and that stride ahead, a short step ahead along the way: round the
        // corner as the way goes, never across it.)
        const mine = nearestAlong(st.way, this.place.x, this.place.z), end = nearestAlong(st.way, st.x, st.z);
        let ahead = alongWay(st.way, Math.min(end, mine + FOLLOW));
        if (!this.openBetween(this.place.x, this.place.z, ahead.x, ahead.z)) ahead = alongWay(st.way, Math.min(end, mine + FOLLOW_TIGHT));
        // (Pressed off the way against what it goes round, even that blocked: back onto the way first, beside it.)
        if (!this.openBetween(this.place.x, this.place.z, ahead.x, ahead.z)) ahead = alongWay(st.way, mine);
        const tx = ahead.x / s - m.x, tz = ahead.z / s - m.z, td = Math.hypot(tx, tz);
        if (td > 1e-6) { gx = (tx / td) * gd; gz = (tz / td) * gd; }
        const here = alongWay(st.way, mine);
        w = w ? walkOn(here, Math.hypot(w.vx, w.vz), w.yaw) : walkOn(here, 0);
      }
      // Walking the game's way with it: along the way, at its pace, catching up what it is behind, and braking for the
      // way's end so it stops there and does not walk on past it and back (the game's place stops at once).
      const following = !!(w && st.way && !held && gap <= LEASH);
      if (w || held || gap > LEASH) this.standAt = null;
      // Within the leash a gentle pull; behind it, walking after the place, the further the brisker.
      const most = out ? STEP_OFF : gap > LEASH ? Math.min(CATCH, PULL_MAX + (gap - LEASH) * PULL) : PULL_MAX;
      const pull = Math.min(PULL * gd, most / s) / Math.max(gd, 1e-6);
      goal = w ? { vx: w.vx / s + gx * pull, vz: w.vz / s + gz * pull, yaw: bodyYaw(w.yaw) } : { vx: gx * pull, vz: gz * pull, yaw: bodyYaw(st.yaw) };
      if (following && w && st.way) {
        const way = st.way, len = wayLength(way), v = Math.hypot(w.vx, w.vz), from = nearestAlong(way, st.x, st.z);
        steer = (n, t) => this.alongTheWay(n, way, len, Math.min(len, from + v * t), v);
        goal = steer(m, 0);
      } else if (!w && !held && gap <= LEASH) {
        // Standing: onto the game's place and its facing, braking so as to stop on it, not past it and back. A body
        // that came to a stop a little short of it or past it (its steps are the capture's, not the game's) stands
        // where it stopped: stepping back the last few tenths of a metre looks like a stumble.
        // (Kept so while the game's place stays put: not let go and taken up again as the body sways about the edge.)
        const drawn = Math.hypot(mm.x * s - st.x, mm.z * s - st.z), sa = this.standAt;
        if (sa && Math.hypot(st.x - sa[2], st.z - sa[3]) > STAND_OFF / 2) this.standAt = null;
        if (!this.standAt && drawn < STAND_OFF && mm.speed() * s < 0.6) this.standAt = [mm.x, mm.z, st.x, st.z];
        if (this.standAt && mm.speed() * s < 0.6) { m.x = mm.x; m.z = mm.z; }
        const at = this.standAt ? { x: mm.x, z: mm.z } : { x: st.x / s, z: st.z / s }, yaw = bodyYaw(st.yaw);
        steer = (n) => arriveGoal(n, at.x, at.z, most / s, yaw, ARRIVE_BRAKE);
        goal = steer(m, 0);
      }
      // Caught up walking: never faster than the place goes or a brisk walk, whichever is more.
      const sp = Math.hypot(goal.vx, goal.vz) * s, top = Math.max(CATCH, w ? Math.hypot(w.vx, w.vz) : 0);
      if (sp > top) { goal.vx *= top / sp; goal.vz *= top / sp; }
      // Up or down steps no quicker than a stair is walked, after the place or not (the place may be on the level
      // floor beyond already, walked at a flat walk's pace).
      this.stairCap(goal);
      // Far behind, facing the way it goes (not the place's facing: walking backwards after it).
      if ((gap > LEASH || out) && !w) goal.yaw = Math.atan2(goal.vx, goal.vz);
      // (Near enough and still: no shuffle for the last few centimetres.)
      if (!w && !out && gap < STILL_GAP && Math.hypot(m.vx, m.vz) * s < 0.1) { goal.vx = 0; goal.vz = 0; steer = null; }
      stepMover(m, goal, dt, turning(m, goal, s));
    }
    const fast = Math.hypot(goal.vx, goal.vz) * s > 2.6;
    const plan = steer, now = goal;
    this.track = null;
    // Standing about (nowhere to go, facing the way it should): from the standing loop, not from the few still frames
    // of one take after another (each a jump to another stance a few tenths of a second later).
    // (Where the mover stands, too: a body short of it still has a step to take.)
    const still = Math.hypot(goal.vx, goal.vz) * s < 0.05 && Math.hypot(m.vx, m.vz) * s < 0.1 && mm.speed() * s < 0.25 && Math.abs(angleDiff(mm.yaw, goal.yaw)) < 0.35
      && Math.hypot(mm.x - m.x, mm.z - m.z) * s < STILL_GAP;
    this.stillFor = still ? this.stillFor + dt : 0;
    const stand = this.stillFor > STAND_AFTER ? this.masks.stand : 0;
    // (Favouring what plays only on a walk or standing about: stepping onto a spot, or after where the body should stand
    // and is not, a step must win over the stance it stands in.)
    const steady = !(act && a && near) && Math.hypot(mm.x - m.x, mm.z - m.z) * s < 0.25;
    const mg: MatchGoal = { ...(stand ? { require: stand } : {}), steady, exclude: this.masks.act | (fast ? 0 : this.masks.run), future: (t, out) => { if (plan && t > 0) this.ahead(t, out, plan); else predictMover(m, now, t, out, turning(m, now, s)); } };
    const x0 = mm.x, z0 = mm.z, yaw0 = mm.yaw, f0 = mm.frame;
    mm.update(dt, mg);
    this.pivot(x0, z0, yaw0, f0, dt);
    this.keepOut(x0, z0);
    this.raw.rotations.set(mm.pose.rotations);
    this.raw.root.set(mm.pose.root);
    this.place.x = mm.x * s; this.place.z = mm.z * s; this.place.yaw = mm.yaw;
    // Up and down with the ground or floor under the body (its own, not the game's place a step ahead): over a sill,
    // up a doorstep or the steps to a door as one climbs them, eased and never faster than a quick step goes up.
    const gy = this.ground ? this.ground(this.place.x, this.place.z) : st.y, dy = gy - this.place.y;
    this.place.y += clamp(dy * (1 - 2 ** (-dt / RISE_HALFLIFE)), -RISE * dt, RISE * dt);
    // On the spot (or near enough after trying a while): into the activity.
    if (act && a && near) {
      const d = Math.hypot(this.place.x - a.x, this.place.z - a.z), turn = Math.abs(angleDiff(this.place.yaw, a.yaw));
      const settled = mm.speed() * s < 0.3;
      this.arrivedOff = d;
      if ((d < ARRIVE && turn < 0.3 && settled) || (this.trying > 4 && settled && d < 0.35 && turn < 0.6) || this.trying > 12) {
        this.enterAct(act, false);
        return true;
      }
    }
    return false;
  }

  /**
   * Another activity on the same seat or spot, in the same posture (sitting on to talk after a drink): straight from
   * the one into the other, not up off the seat and round the bench to sit down on it again. Whether it did.
   */
  private followOn(act: BodyState['act'], key: string): boolean {
    const sp = this.player.spot;
    if (this.mode !== 'act' || !act || key === this.actKey || this.player.leaving || act.posture !== this.player.posture || act.posture === 'lie') return false;
    if (!sp || Math.hypot(act.x - sp.x, act.z - sp.z) >= SAME_SPOT) return false;
    this.actKey = key;
    this.enterAct(act, true);
    return true;
  }

  /**
   * The activity on by dt. Getting up, the way out's own steps never carry the body into what stands before it (up off
   * a bench and forward into the table): it stands up where it sat, and walks out of the bench's footprint after.
   */
  private stepAct(dt: number): void {
    const pp = this.player.place, ox = pp.x, oz = pp.z, b = this.blocked;
    this.player.step(dt);
    if (this.player.leaving && b && (pp.x !== ox || pp.z !== oz) && b(pp.x, pp.z, BODY_R) && this.depthIn(pp.x, pp.z) > this.depthIn(ox, oz) + DEEPER) { pp.x = ox; pp.z = oz; }
  }

  /** Into the activity `act` from where the body stands (`already`: first seen at it, in its loop at once). */
  private enterAct(act: NonNullable<BodyState['act']>, already: boolean): void {
    this.mode = 'act';
    this.player.start(this.actSpot(act), { ...this.place }, already);
    this.setDrive();
    this.player.step(0);
    this.raw.rotations.set(this.player.pose.rotations);
    this.raw.root.set(this.player.pose.root);
    Object.assign(this.place, this.player.place);
    this.inertiaHalflife = this.player.halflife;
  }

  /** The mover's next second as `steer` would walk it (x, z, yaw at each 1/TRACK_RATE s), made once a step. */
  private track: Float64Array | null = null;

  /** Where the mover will be after t seconds, steered by `steer` all the way (out = [x, z, yaw]). */
  private ahead(t: number, out: number[], steer: (n: Mover, t: number) => MoveGoal): void {
    const n = Math.round(TRACK_SECS * TRACK_RATE);
    if (!this.track) {
      const tr = (this.track = new Float64Array((n + 1) * 3)), sim = { ...this.mover }, h = 1 / TRACK_RATE;
      tr[0] = sim.x; tr[1] = sim.z; tr[2] = sim.yaw;
      for (let k = 1; k <= n; k++) {
        const g = steer(sim, (k - 1) * h);
        this.stairCap(g);
        stepMover(sim, g, h, turning(sim, g, this.size));
        tr[k * 3] = sim.x; tr[k * 3 + 1] = sim.z; tr[k * 3 + 2] = sim.yaw;
      }
    }
    const f = Math.min(n, t * TRACK_RATE), i = Math.min(n - 1, Math.floor(f)), u = f - i, tr = this.track;
    out[0] = tr[i * 3] + (tr[i * 3 + 3] - tr[i * 3]) * u;
    out[1] = tr[i * 3 + 1] + (tr[i * 3 + 4] - tr[i * 3 + 1]) * u;
    out[2] = tr[i * 3 + 2] + angleDiff(tr[i * 3 + 2], tr[i * 3 + 5]) * u;
  }

  /**
   * Walking the game's way (world x, z pairs, `len` long) with the game's place, which is `game` along it now and goes on
   * at `pace` (m/s): towards a point a little ahead on the way (so corners are rounded as people round them), at the
   * place's pace and what it takes to keep up with it, and slowing for the way's end so as to stop on it. For a mover in
   * the database's units.
   */
  private alongTheWay(n: Mover, way: readonly number[], len: number, game: number, pace: number): MoveGoal {
    const s = this.size, x = n.x * s, z = n.z * s;
    const mine = nearestAlong(way, x, z), left = len - mine;
    const p = alongWay(way, Math.min(len, mine + WAY_AHEAD));
    let dx = p.x - x, dz = p.z - z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return { vx: 0, vz: 0, yaw: n.yaw };
    dx /= d; dz /= d;
    // At the place's pace, faster the further behind it (slower ahead of it); and no faster than stops on the way's end.
    const behind = game - mine;
    let v = pace + clamp(behind * PULL, -0.5 * pace, CATCH - pace);
    const closing = (n.vx * dx + n.vz * dz) * s;
    v = Math.max(0, Math.min(v, Math.sqrt(2 * WAY_BRAKE * Math.max(0, left - closing * 0.2)), d / 0.25));
    return { vx: (dx * v) / s, vz: (dz * v) / s, yaw: Math.atan2(dx, dz) };
  }

  /**
   * The quickest the body goes on along (vx, vz) over the ground under it (m/s): a flat walk's or more on the level,
   * slower where the ground rises or falls by steps, so that it climbs no quicker than STAIR_CLIMB.
   */
  /** `goal` (model units) slowed to the stair's pace where it goes up or down steps (stairPace). */
  private stairCap(goal: MoveGoal): void {
    const stair = this.stairPace(goal.vx, goal.vz), now = Math.hypot(goal.vx, goal.vz) * this.size;
    if (now > stair) { goal.vx *= stair / now; goal.vz *= stair / now; }
  }

  private stairPace(vx: number, vz: number): number {
    const g = this.ground, v = Math.hypot(vx, vz);
    if (!g || v < 1e-6) return Infinity;
    const dx = vx / v, dz = vz / v, p = this.place, d = STAIR_LOOK;
    // (Under it, and the stride after: slowed before the first step, not on it. Over half a stride too: a short steep
    // flight, the first step a tall one off the ground, is not averaged out over the level either side.)
    const y = (k: number) => g(p.x + dx * k, p.z + dz * k), y0 = y(0), y1 = y(d), y2 = y(2 * d);
    // (And the stride after that, coming on quick to catch up: slowed in time.)
    const slope = Math.max(Math.abs(y1 - y(-d)) / 2, Math.abs(y2 - y0) / 2, Math.abs(y(3 * d) - y1) / 2, Math.abs(y(4 * d) - y2) / 2, Math.abs(y1 - y0), Math.abs(y2 - y1)) / d;
    return slope > 1e-3 ? STAIR_CLIMB / slope : Infinity;
  }

  /** At the anvil the blows set the chop's pace (from the act's first frame: else it starts at the loop's own phase). */
  private setDrive(): void {
    const hammer = this.player.def?.drive === 'strike';
    if (hammer && !this.strike) this.strike = new Strike(this.rig.skeleton, this.shared.db, deriveSeed(this.seed, 'strike'));
    const strike = this.strike;
    this.player.drive = hammer && strike ? (d, n) => strike.drive(d, n) : null;
    this.forged = this.forgedFor(this.player.def) ?? this.forged;
  }

  /**
   * Never into something solid (`blocked`): a step that would go in is taken only as far along each way as stays out
   * (sliding along the thing), and the way the body was going stopped there.
   */
  /**
   * Whether nothing solid stands on the straight way from (x0, z0) to (x1, z1) (sampled every 10 cm), for a body BODY_R
   * round.
   */
  private openBetween(x0: number, z0: number, x1: number, z1: number): boolean {
    const b = this.blocked;
    if (!b) return true;
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1);
    for (let i = 1; i <= n; i++) if (b(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, BODY_R)) return false;
    return true;
  }

  /**
   * The way onto the place `a` before an act's spot when something solid stands straight between: by the nearest of a
   * few points behind it and to its sides that is open both from the body and to `a`. Null when the way is open (or no
   * such point is).
   */
  private detour(a: Place): { x: number; z: number } | null {
    const p = this.place;
    if (this.openBetween(p.x, p.z, a.x, a.z)) return null;
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    let best: { x: number; z: number } | null = null, bestD = Infinity;
    for (const [side, back] of DETOURS) {
      const x = a.x - fz * side - fx * back, z = a.z + fx * side - fz * back;
      const d = Math.hypot(x - p.x, z - p.z) + Math.hypot(a.x - x, a.z - z);
      if (d < bestD && this.openBetween(p.x, p.z, x, z) && this.openBetween(x, z, a.x, a.z)) { best = { x, z }; bestD = d; }
    }
    return best;
  }

  private keepOut(x0: number, z0: number): void {
    const b = this.blocked, mm = this.matcher, s = this.size, m = this.mover;
    if (!b) return;
    if (!b(mm.x * s, mm.z * s, BODY_R)) return;
    // Already in something (stood up from a seat on its bench, put there unseen): out of it, never on through it
    // (else a body that once stood in a bench's footprint walked through the table beyond as if it were not there).
    if (b(x0 * s, z0 * s, BODY_R)) {
      if (this.depthIn(mm.x * s, mm.z * s) > this.depthIn(x0 * s, z0 * s) + DEEPER) { mm.x = x0; mm.z = z0; m.x = x0; m.z = z0; m.vx = 0; m.vz = 0; }
      return;
    }
    // (Along one way alone where that keeps a fair share of the step; head on into something round, a person, the
    // share left is next to none and the body stood stuck against it: the step turned round it then.)
    const dx0 = mm.x - x0, dz0 = mm.z - z0, most = Math.max(Math.abs(dx0), Math.abs(dz0)) * SLIDE_SHARE;
    if (Math.abs(dx0) >= most && !b(mm.x * s, z0 * s, BODY_R)) mm.z = z0;
    else if (Math.abs(dz0) >= most && !b(x0 * s, mm.z * s, BODY_R)) mm.x = x0;
    else {
      // (Into a round thing's side, where neither axis alone is open: the same step turned along its edge, the least
      // turn that is open; else no step.)
      const dx = mm.x - x0, dz = mm.z - z0;
      mm.x = x0; mm.z = z0;
      for (const a of SLIDE_TURNS) {
        const c = Math.cos(a), n = Math.sin(a), x = x0 + dx * c - dz * n, z = z0 + dx * n + dz * c;
        if (!b(x * s, z * s, BODY_R)) { mm.x = x; mm.z = z; break; }
      }
    }
    m.x = mm.x; m.z = mm.z; m.vx = 0; m.vz = 0;
  }

  /**
   * The nearest floor clear for the whole body round a body standing in something solid at (x, z) (off a bench's
   * footprint: behind it, not along it), towards (px, pz) where two are as near; null when none is within reach.
   */
  private escapeOf(x: number, z: number, px: number, pz: number): { x: number; z: number } | null {
    const b = this.blocked!;
    for (let d = 0.05; d <= 1.5; d += 0.05) {
      let best: { x: number; z: number } | null = null, bd = Infinity;
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8, ex = x + Math.cos(a) * d, ez = z + Math.sin(a) * d;
        if (b(ex, ez, BODY_R)) continue;
        const to = Math.hypot(px - ex, pz - ez);
        if (to < bd) { best = { x: ex, z: ez }; bd = to; }
      }
      if (best) return best;
    }
    return null;
  }

  /** How deep a body at (x, z) stands in something solid (m): BODY_R less the widest round that is clear there. */
  private depthIn(x: number, z: number): number {
    const b = this.blocked!;
    let lo = 0, hi = BODY_R;
    // (Its middle inside: deeper the further it is to the nearest clear floor.)
    if (b(x, z, 0)) {
      for (let d = 0.05; d <= 1.5; d += 0.05) for (let k = 0; k < 8; k++) if (!b(x + Math.cos(k * Math.PI / 4) * d, z + Math.sin(k * Math.PI / 4) * d, ESCAPE_R)) return BODY_R + d;
      return BODY_R + 1.5;
    }
    for (let i = 0; i < 6; i++) { const r = (lo + hi) / 2; if (b(x, z, r)) hi = r; else lo = r; }
    return BODY_R - lo;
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
      // From what played (and its momentum) to what plays now: the offsets take up the difference. (Just come into
      // view, nothing played long enough to have a momentum: none, not the jump itself over one frame, which flung the
      // legs up for half a second.)
      const src = this.src, dst = this.dst;
      src.rotations.set(prev.rotations); src.root.set(prev.root);
      if (this.srcVel) src.angular.set(this.srcVel); else src.angular.fill(0); src.rootVelocity.set(this.rootVel);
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
    // (Not with a tool or a thing in hand: its hold is the clip's.)
    if (!this.strike && !this.forged && !(this.mode === 'act' && this.player.def?.hold)) this.easeWrists(pose);
    t.fk(pose);
    if (posture !== 'lie') {
      t.turn(pose, this.spine, 1, 0, 0, (0.5 - upright) * 0.28);
      t.turn(pose, this.neck, 1, 0, 0, (0.5 - upright) * 0.22);
    }
    // The hands' work, faded in and out with the activity: the forge's tongs, or blows at the anvil.
    // (What the act holds: things lying at the work are taken up from there; others are in hand while at it.)
    const held = this.mode === 'act' ? this.player.def?.hold ?? null : null, work = held?.rests ? held : null;
    // (A captured way in and out has its own moment the hands are at the tools: TOOLS_TAKEN then.)
    const tools = this.mode === 'act' ? this.player.def?.tools : undefined, pr = this.player.progress;
    const goalK = !work ? 0 : tools && pr?.part === 'enter' ? clamp(TOOLS_TAKEN + (pr.age - tools.take) * TOOLS_PACE, 0, 1)
      : tools && pr?.part === 'exit' ? clamp(TOOLS_TAKEN + (tools.lay - pr.age) * TOOLS_PACE, 0, 1) : this.player.weight;
    // (Into the blows more slowly: the whole body settles into the stance, the feet stepping over to it; out of them
    // more slowly still, the legs letting go of the stance.)
    const fadeIn = tools ? 0.3 : work && this.player.def?.drive ? 0.9 : 0.4, fadeOut = tools ? 0.3 : this.strike ? 1.2 : 0.4;
    this.armK += clamp(goalK - this.armK, -dt / fadeOut, dt / fadeIn);
    const spot = this.mode === 'act' ? this.player.spot : null, act = st.act;
    if (spot && act?.work) this.workWorld = act.work;
    const onWork = (this.strike || this.forged) && this.workWorld ? this.toModel(this.workWorld, this.workAt) : null;
    if (this.strike) { this.strike.apply(pose, t, s, this.armK, onWork, this.mode === 'act' ? smoothstep(0, 1, this.armK) : 0); if (!work?.right && this.armK <= 0) this.strike = null; }
    if (this.forged) {
      this.forged.fit(pose, t, smoothstep(0, 1, this.armK), this.player.frame, this.mode === 'act' ? pr?.part ?? null : null, onWork, dt);
      if (!work?.right && this.armK <= 0) this.forged = null;
    }
    if (!this.strike && !this.forged && !work && this.armK <= 0) this.workWorld = null;
    if (this.mode === 'act' && act?.work) this.table = act.work;
    this.handsOnTable(dt, pose, this.table);
    this.handsBound(dt, pose);
    // The hammer and tongs in hand only at the anvil: taken up from where they lie on it as the body gets to work
    // (the hands down to them, the body bending to them as far as the arms do not reach), laid down there as it leaves.
    // (Where the game's spot says they lie, as they are drawn there: not where a captured stance stands back to.)
    if (spot && act && work) { this.toolSpot = { x: act.x, z: act.z }; this.toolKind = work; }
    // (No quicker than a hand goes from the work to the tools: the blows given up at once, the tools in hand would be
    // carried a good way towards where they lie in a frame or two.)
    const reach = (work || this.strike || this.forged) && this.toolSpot && this.workWorld ? toolReach(this.armK) : 0;
    this.toolsDown += clamp(reach - this.toolsDown, -dt / TOOLS_REACH, dt / TOOLS_REACH);
    if (this.toolsDown > 0) this.reachTools(pose, this.toolsDown, restsOf(this.toolKind.rests!, this.toolSpot!, this.workWorld!));
    const atAnvil = (!!work || !!this.strike || !!this.forged) && this.armK > TOOLS_TAKEN;
    // (Things not lying at the work are in hand while at it, once the body is into it.)
    const carried = held && !work && this.player.weight > 0.5 ? held : null;
    this.holding = atAnvil && this.toolKind.right ? st.hold ?? this.toolKind.right : carried?.right ?? st.carry ?? null;
    this.holdingLeft = atAnvil && (onWork || !this.blows) ? this.toolKind.left ?? null : carried?.left ?? null;
    this.grip = this.holding ? 1 : 0;
    // Gaze: on the work while at it.
    const b = st.bearing, look = atAnvil && this.workWorld ? this.workWorld : st.look ?? null;
    this.eyes = this.gaze.update(dt, pose, this.place, this.rig.soles, look, b?.glance ?? 0.4, b?.eyeContact ?? 0.5, posture !== 'lie');
    // Feet: planted ones held where they came down, on the ground or floor (standing only).
    // (Sitting down and standing up too: the feet stand on the floor until the body is on the seat.)
    // (Sat down, too: the feet stay where sitting down set them, not drawn over the floor to where the sitting clip has
    // them; one lifted is set down again where it goes. And stood up again: held on into what comes next.)
    if (posture === 'stand' || (this.mode === 'act' && posture !== 'kneel' && (this.player.onFeet || this.player.done || (posture === 'sit' && this.player.loopsNow)))) {
      this.bendKnees(pose);
      // (Sitting down on a seat, the body kept up over feet the capture lets sink as it sits.)
      if (posture !== 'stand') this.feetOverFloor(pose);
      const planted = this.planted;
      planted[0] = this.mode === 'walk' ? this.matcher.planted(0) : this.player.planted(0);
      planted[1] = this.mode === 'walk' ? this.matcher.planted(1) : this.player.planted(1);
      this.flatFeet(pose, planted);
      // At the anvil both feet stand through the blows where the stance has them (the chop's own feet shuffle): a foot
      // held elsewhere as the body gets there steps over to it first (lifted, `stepBack`), and is held there.
      if (this.strike && this.mode === 'act') {
        planted[0] = planted[1] = true;
        for (let k = 0; k < 2; k++) if (this.armK < goalK && this.gap[k] > 0.03) this.stepped[k] = true;
      }
      this.feet.apply(pose, this.place, this.stepping(pose, planted), dt);
      this.stepBack(pose, dt);
      this.heelsUp(pose);
      if (this.forged && this.mode === 'act' && this.armK > 0 && this.toolsDown <= 0) this.forged.keepOver(pose, t, onWork);
      for (let i = 0; i < this.legBones.length; i++) this.legsWere.set(boneQuat(pose.rotations, this.legBones[i]), i * 4);
      this.legsHeld = 1;
    } else {
      this.feet.reset(); this.planted[0] = this.planted[1] = this.stepped[0] = this.stepped[1] = false; this.gap[0] = this.gap[1] = this.lift[0] = this.lift[1] = 0;
      // Sitting or lying down from standing: the legs leave where the foot lock had them over a moment, not at once.
      this.legsHeld = Math.max(0, this.legsHeld - dt / 0.3);
      const w = smoothstep(0, 1, this.legsHeld);
      if (w > 0) for (let i = 0; i < this.legBones.length; i++) qNlerp(pose.rotations, this.legBones[i] * 4, this.legsWere, i * 4, w, pose.rotations, this.legBones[i] * 4);
      this.feetOverFloor(pose);
    }
  }

  /**
   * Sitting or lying on something (a bed, a seat): heels and toes kept over the floor in front of it, the body raised
   * as far as one would go under it (a pose made for another height of bed lets a foot hang through the floor).
   */
  private feetOverFloor(pose: Pose): void {
    if (this.mode !== 'act') return;
    const t = this.turner, sk = this.rig.skeleton, under = this.player.floorY - this.place.y;
    t.fk(pose);
    let lift = 0;
    for (let k = 0; k < 2; k++) {
      lift = Math.max(lift, this.ankleStand + under - t.wp[this.footIk[k] * 3 + 1], this.ballStand + under - t.wp[this.ballIk[k] * 3 + 1]);
    }
    if (lift <= 0) return;
    const v = [0, lift, 0], r = sk.root, p = sk.parents[r];
    if (p >= 0) qInvRotate(t.wr, p * 4, v, 0, v, 0);
    pose.root[0] += v[0]; pose.root[1] += v[1]; pose.root[2] += v[2];
  }

  /** The legs' bones, their turns when last standing, and how much of those is still kept (1 to 0). */
  private readonly legBones: number[];
  private readonly legsWere: Float32Array;
  private legsHeld = 0;

  /** Feet let go while still down (the body got too far from them): they step back under it, lifted, until it is
   * under them again or the motion lifts them itself. */
  private readonly stepped = [false, false];
  /** How far each foot is from where the motion has it (m), at the last frame. */
  private readonly gap = [0, 0];
  private readonly lift = [0, 0];
  private readonly heldNow = [false, false];
  private readonly at = [0, 0, 0];
  /** Where each drawn foot was last frame (world x, z). */
  private readonly footWas: number[][] = [[], []];

  /** The planted feet the foot lock is given: none that steps back (held again where it got to, it would only creep). */
  private stepping(pose: Pose, planted: readonly boolean[]): boolean[] {
    const sk = this.rig.skeleton, held = this.heldNow;
    for (let k = 0; k < 2; k++) {
      const animAt = boneWorld(sk, pose, this.place, this.footIk[k], this.fkRot2, this.fkPos2, this.at);
      const last = this.feet.footAt(k);
      this.gap[k] = Math.hypot(last[0] - animAt[0], last[2] - animAt[2]);
      if (!planted[k] || (this.stepped[k] && this.gap[k] < 0.01)) this.stepped[k] = false;
      held[k] = planted[k] && !this.stepped[k];
    }
    return held;
  }

  /**
   * No heel under the ground: a foot the motion puts lower than it stands (the blend out of a crouch into a walk
   * carries the crouch's low hips into the first step) reached up onto it.
   */
  private kneePlane(wp: Float64Array, hip: number, knee: number, foot: number): number[] {
    const pole = [0, 1, 2].map((i) => wp[knee * 3 + i] - (wp[hip * 3 + i] + wp[foot * 3 + i]) / 2);
    return Math.hypot(pole[0], pole[1], pole[2]) > 1e-4 ? pole : KNEE_POLE;
  }

  private heelsUp(pose: Pose): void {
    const t = this.turner, sk = this.rig.skeleton, p = this.place;
    t.fk(pose);
    for (let k = 0; k < 2; k++) {
      const foot = this.footIk[k], wp = t.wp, f = foot * 3;
      const [fx, fz] = toWorld(p.x, p.z, p.yaw, wp[f], wp[f + 2]);
      const floor = (this.ground ? this.ground(fx, fz) : p.y) - p.y, under = this.ankleStand + floor - wp[f + 1];
      // Only what is under beyond a few millimetres, in the plane the knee is bent in now (a fixed pole would turn the
      // leg over the moment it starts).
      const lift = under - 0.005 * this.size;
      if (lift <= 0) continue;
      const leg = LEGS[k], hip = boneIndex(sk, leg.hip), knee = boneIndex(sk, leg.knee);
      t.reach(pose, hip, knee, foot, [wp[f], wp[f + 1] + lift, wp[f + 2]], this.kneePlane(wp, hip, knee, foot));
      t.fk(pose);
    }
  }

  /** A stepping foot lifted as a step lifts it: the more of the way left, the higher (after the foot lock's reach). */
  private stepBack(pose: Pose, dt: number): void {
    for (let k = 0; k < 2; k++) {
      // Let go though given as down: the body went too far from it.
      if (this.heldNow[k] && !this.feet.locked(k)) this.stepped[k] = true;
      const leg = LEGS[k], sk = this.rig.skeleton;
      const hip = boneIndex(sk, leg.hip), knee = boneIndex(sk, leg.knee), foot = this.footIk[k];
      const t = this.turner;
      t.fk(pose);
      const wp = t.wp;
      // A foot shuffled over the floor while the body turns where it stands (the motion barely lifts it), as it steps
      // into its stance at a place of work or out of it (a smith up to his anvil), or steps about at it (in to the forge's
      // fire and back), is lifted as far as a step that quick would lift it.
      const [fx, fz] = toWorld(this.place.x, this.place.z, this.place.yaw, wp[foot * 3], wp[foot * 3 + 2]), was = this.footWas[k];
      const speed = dt > 0 && was.length ? Math.hypot(fx - was[0], fz - was[1]) / dt : 0;
      this.footWas[k] = [fx, fz];
      const still = this.mode === 'walk' ? this.matcher.speed() * this.size < 0.5 : this.player.posture === 'stand' && (this.player.onFeet || this.player.loopsNow);
      const shuffle = !this.heldNow[k] && still
        ? Math.max(0, Math.min(STEP_LIFT, 0.12 * speed) * this.size - (wp[foot * 3 + 1] - this.ankleStand)) / this.size : 0;
      const goal = Math.max(shuffle, this.stepped[k] ? Math.min(STEP_LIFT, 0.5 * this.gap[k]) : 0);
      this.lift[k] += clamp(goal - this.lift[k], -dt * 0.6, dt * 0.6);
      if (this.lift[k] <= 0) continue;
      t.reach(pose, hip, knee, foot, [wp[foot * 3], wp[foot * 3 + 1] + this.lift[k] * this.size, wp[foot * 3 + 2]], this.kneePlane(wp, hip, knee, foot));
    }
  }

  private readonly planted = [false, false];
  /** Each foot's height (model) last frame. */
  private readonly footY = [0, 0];

  /**
   * Walking slowly, a foot flat on the ground and still in height is down, whatever the capture's contacts say: a
   * stop that turns drags the other foot round on the floor (the capture marks it up), and held, it is stepped.
   */
  private flatFeet(pose: Pose, planted: boolean[]): void {
    const t = this.turner, slow = this.mode === 'walk' && this.matcher.speed() * this.size < 1.2;
    t.fk(pose);
    for (let k = 0; k < 2; k++) {
      const y = t.wp[this.footIk[k] * 3 + 1], was = this.footY[k];
      this.footY[k] = y;
      if (slow && !planted[k] && y - this.ankleStand < 0.01 * this.size && Math.abs(y - was) < 0.002 * this.size) planted[k] = true;
    }
  }
  private readonly fkRot: Float64Array;
  private readonly fkPos: Float64Array;

  /**
   * The turn the matcher put on the body beyond its clip's own (pulling it round to the way the game faces it) taken
   * about the foot it stands on, not about its middle: a person turning where they stand pivots on a planted foot, and
   * turned about the hips the planted foot would be swept round the floor.
   */
  private pivot(x0: number, z0: number, yaw0: number, f0: number, dt: number): void {
    const mm = this.matcher, db = this.shared.db, sk = db.skeleton;
    const extra = angleDiff(yaw0 + db.turn[f0] * dt, mm.yaw);
    if (Math.abs(extra) < 1e-5 || Math.hypot(mm.x - x0, mm.z - z0) > 0.1) return;
    const down = [mm.planted(0), mm.planted(1)];
    if (!down[0] && !down[1]) return;
    const wr = this.fkRot, wp = this.fkPos;
    forward(sk, mm.pose.rotations, 0, mm.pose.root, 0, wr, wp);
    let lx = 0, lz = 0, n = 0;
    for (let k = 0; k < 2; k++) if (down[k]) { const o = this.footBones[k] * 3; lx += wp[o]; lz += wp[o + 2]; n++; }
    lx /= n; lz /= n;
    const [ax, az] = toWorld(mm.x, mm.z, mm.yaw - extra, lx, lz), [bx, bz] = toWorld(mm.x, mm.z, mm.yaw, lx, lz);
    mm.x += ax - bx; mm.z += az - bz;
  }

  /** What plays now: the activity's part and clip, or the clip walking is matched from. */
  get playing(): string {
    const db = this.shared.db;
    return this.mode === 'act' ? this.player.doing : `walk ${db.clips[db.clipOf[this.matcher.frame]]?.name ?? ''}`;
  }

  /** How far the hands are on the table (0..1, fading in as the body sits to it, out as it gets up). */
  private tableK = 0;
  private readonly tableAt = [0, 0, 0];
  /** The table's top last given (kept while the hands come off it after the game has let the meal go). */
  private table: Point | null = null;
  private readonly armsR: number[];
  private readonly armsL: number[];
  private readonly pelvis: number;
  /** How far the hands are bound behind the back (0..1, eased). */
  private boundK = 0;

  /** Bound (an act whose `hands` is 'bound': one held by raiders): both hands reached behind the back, crossed at the wrists. */
  private handsBound(dt: number, pose: Pose): void {
    const on = this.mode === 'act' && this.player.def?.hands === 'bound';
    this.boundK += clamp((on ? 1 : 0) - this.boundK, -dt / 0.4, dt / 0.8);
    if (this.boundK <= 0 || this.pelvis < 0) return;
    const t = this.turner, s = this.size, k = smoothstep(0, 1, this.boundK), was = this.handWas;
    t.fk(pose);
    const wp = t.wp, h = this.pelvis * 3;
    for (const [side, [ua, la, hand]] of [this.armsR, this.armsL].entries()) {
      const target = [wp[h] + (side === 0 ? -1 : 1) * BOUND_APART * s, wp[h + 1] + BOUND_UP * s, wp[h + 2] - BOUND_BACK * s];
      [ua, la, hand].forEach((b, i) => was.set(boneQuat(pose.rotations, b), i * 4));
      t.reach(pose, ua, la, hand, target, side === 0 ? BOUND_ELBOW_R : BOUND_ELBOW_L);
      [ua, la, hand].forEach((b, i) => qNlerp(was, i * 4, pose.rotations, b * 4, k, pose.rotations, b * 4));
      t.fk(pose);
    }
  }

  /**
   * Wrists bent no further than a wrist goes with ease: the capture played on another body bends some past it
   * (talking with the palms turned up, eating, getting up), and a hand then looks broken off at the wrist. A bend
   * past WRIST_EASY is let through ever less, never past WRIST_MOST (the hand's turn on its forearm, from straight).
   */
  private easeWrists(pose: Pose): void {
    const r = pose.rotations;
    for (const hand of [this.armsR[2], this.armsL[2]]) {
      const o = hand * 4, a = 2 * Math.acos(Math.min(1, Math.abs(r[o + 3])));
      if (a <= WRIST_EASY) continue;
      const to = Math.min(WRIST_MOST, WRIST_EASY + (a - WRIST_EASY) * 0.4);
      qNlerp(NO_TURN, 0, r, o, to / a, r, o);
    }
  }

  /**
   * At a meal: the hands on the table's top before the body (`work` its middle), within an easy reach of the
   * shoulders; the right one let go of while `upper` lifts it (a spoon to the mouth), so it goes up from the table and
   * comes back down onto it.
   */
  private handsOnTable(dt: number, pose: Pose, work: Point | null): void {
    const hands = this.mode === 'act' && this.player.def?.hands !== 'bound' ? this.player.def?.hands : undefined, on = !!hands && this.player.loopsNow && !!work;
    if (hands) this.sewing = hands === 'sewing';
    // The arms as the meal's sitting has them as it begins: each hand is reached to the table from there, not from
    // wherever the clip has the arm (from an arm up in the air or swinging as the body stands, the reach would flip the
    // elbow over from one frame to the next).
    if (on && this.tableK <= 0) for (const [i, b] of [...this.armsR, ...this.armsL].entries()) this.tableArms.set(boneQuat(pose.rotations, b), i * 4);
    this.tableK += clamp((on ? 1 : 0) - this.tableK, -dt / 0.5, dt / 0.8);
    if (this.tableK <= 0 || !work) return;
    const t = this.turner, s = this.size, top = this.toModel(work, this.tableAt);
    t.fk(pose);
    const k = smoothstep(0, 1, this.tableK);
    for (const [side, [ua, la, hand]] of [this.armsR, this.armsL].entries()) {
      const wp = t.wp, sh = ua * 3;
      const full = Math.hypot(wp[la * 3] - wp[sh], wp[la * 3 + 1] - wp[sh + 1], wp[la * 3 + 2] - wp[sh + 2]) + Math.hypot(wp[hand * 3] - wp[la * 3], wp[hand * 3 + 1] - wp[la * 3 + 1], wp[hand * 3 + 2] - wp[la * 3 + 2]);
      // Straight ahead of the shoulder towards the table's middle, as far as a bent arm reaches, on its top.
      const dx = top[0] - wp[sh], dz = top[2] - wp[sh + 2], d = Math.hypot(dx, dz) || 1;
      const y = top[1] + 0.03 * s, drop = Math.max(0, wp[sh + 1] - y), flat = Math.sqrt(Math.max(0, (0.8 * full) ** 2 - drop * drop));
      const ahead = Math.min(d, flat, 0.45 * full);
      const target = [wp[sh] + (dx / d) * ahead, y, wp[sh + 2] + (dz / d) * ahead];
      if (this.sewing) this.sew(dt, side, target, dx / d, dz / d);
      // A hand the clip lifts (to the mouth; the left in a mirrored meal) is let go of: the higher over the table, the less held.
      // (Eased: the hand goes up and comes down over a moment, not as fast as the clip lifts it.)
      // (Over how far the mouth is over the table, not a fixed height: a short body sat at a table has its mouth
      // nearer the top, and its hand going to it was held halfway down.)
      const mouth = Math.max(0.12 * s, wp[sh + 1] - y), rise = wp[hand * 3 + 1] - y, hw = this.handW;
      hw[side] += clamp(1 - smoothstep(0.2 * mouth, 0.7 * mouth, rise) - hw[side], -dt / 0.2, dt / 0.35);
      const w = k * smoothstep(0, 1, hw[side]);
      if (w <= 0) continue;
      const was = this.handWas, bones = [ua, la, hand];
      bones.forEach((b, i) => { was.set(boneQuat(pose.rotations, b), i * 4); pose.rotations.set(this.tableArms.subarray((side * 3 + i) * 4, (side * 3 + i) * 4 + 4), b * 4); });
      t.fk(pose);
      t.reach(pose, ua, la, hand, target, side === 0 ? ELBOW_R : ELBOW_L);
      [ua, la, hand].forEach((b, i) => qNlerp(was, i * 4, pose.rotations, b * 4, w, pose.rotations, b * 4));
      t.fk(pose);
    }
  }
  /**
   * How far the hands are down at the hammer and tongs lying on the anvil (0..1): 1 as they are taken up or laid down,
   * when the tools in hand are where they lie (the render side lays them so over the reach).
   */
  toolsDown = 0;
  /** Where the hammer and tongs lie on the anvil the body works at (while it is at it). */
  get toolsRest(): Rests | null {
    return this.toolSpot && this.workWorld && this.toolKind.rests ? restsOf(this.toolKind.rests, this.toolSpot, this.workWorld) : null;
  }

  /** What the tools last worked with are, and where they lie (an anvil's hammer and tongs, a forge's tongs). */
  private toolKind: Holds = { right: 'hammer', left: 'tongs', rests: 'anvil' };

  /** The spot before the anvil the body last worked at (where its hammer and tongs lie). */
  private toolSpot: { x: number; z: number } | null = null;
  private readonly toolAt = [[0, 0, 0], [0, 0, 0]];
  private readonly toolWas = new Float32Array(12);

  /** The hands down to the hammer and tongs lying on the anvil (`rest`), by `w`: the right to the hammer, the left to the tongs. */
  private reachTools(pose: Pose, w: number, rest: Rests): void {
    const t = this.turner, s = this.size, wp = t.wp;
    // (No hammer, at a forge: the right hand stays as it is.)
    const targets = [rest.right ? this.toModel(rest.right.hand, this.toolAt[0]) : null, rest.left ? this.toModel(rest.left.hand, this.toolAt[1]) : null];
    t.fk(pose);
    // Bent forward at the waist as far as the arms are short of the tools (again, by what the first bend left short:
    // a smith standing back off his anvil reaches far).
    let bent = 0;
    for (let pass = 0; pass < 2; pass++) {
      let short = 0;
      for (const [side, [ua, la, hand]] of [this.armsR, this.armsL].entries()) {
        const sh = ua * 3, g = targets[side];
        if (!g) continue;
        const full = Math.hypot(wp[la * 3] - wp[sh], wp[la * 3 + 1] - wp[sh + 1], wp[la * 3 + 2] - wp[sh + 2]) + Math.hypot(wp[hand * 3] - wp[la * 3], wp[hand * 3 + 1] - wp[la * 3 + 1], wp[hand * 3 + 2] - wp[la * 3 + 2]);
        short = Math.max(short, Math.hypot(g[0] - wp[sh], g[1] - wp[sh + 1], g[2] - wp[sh + 2]) - 0.92 * full);
      }
      const bend = Math.min(0.8 - bent, short / (0.45 * s));
      if (bend <= 0) break;
      t.turn(pose, this.spine, 1, 0, 0, bend * w);
      bent += bend;
    }
    for (const [side, [ua, la, hand]] of [this.armsR, this.armsL].entries()) {
      const was = this.toolWas, g = targets[side];
      if (!g) continue;
      [ua, la, hand].forEach((b, i) => was.set(boneQuat(pose.rotations, b), i * 4));
      t.reach(pose, ua, la, hand, g, side === 0 ? ELBOW_R : ELBOW_L);
      [ua, la, hand].forEach((b, i) => qNlerp(was, i * 4, pose.rotations, b * 4, w, pose.rotations, b * 4));
      t.fk(pose);
    }
  }

  /** Whether the hands at the table are sewing (not eating). */
  private sewing = false;
  /** Sewing: the time into the right hand's draw of the thread, and the pause till the next. */
  private sewT = -1;
  private sewNext = 1;
  private readonly sewRng: Rng;

  /**
   * Sewing: the hand `side`'s place on the table (`target`, model frame; `ax`, `az` the way to the table) moved with
   * the work: the right one draws the thread through now and then, up and out to the side over most of a second and
   * back down to the work; the left one holds the work, moving a little with it.
   */
  private sew(dt: number, side: number, target: number[], ax: number, az: number): void {
    const s = this.size;
    if (side === 0) {
      if (this.sewT < 0) { this.sewNext -= dt; if (this.sewNext <= 0) this.sewT = 0; }
      else if ((this.sewT += dt) > SEW_DRAW) { this.sewT = -1; this.sewNext = this.sewRng.range(0.8, 2.4); }
    }
    const u = this.sewT < 0 ? 0 : Math.sin(Math.PI * (this.sewT / SEW_DRAW)) ** 2;
    // (The model's right is -x of facing +z: out to the side across the way to the table, back towards the body.)
    if (side === 0) {
      target[0] += (-az * 0.16 - ax * 0.06) * s * u; target[1] += 0.14 * s * u; target[2] += (ax * 0.16 - az * 0.06) * s * u;
    } else {
      target[0] += ax * 0.02 * s * u; target[2] += az * 0.02 * s * u;
    }
  }
  private readonly handWas = new Float32Array(12);
  private readonly tableArms = new Float32Array(24);
  /** How much each hand (right, left) is held on the table now. */
  private readonly handW = [1, 1];

  /** A world point in the body's model frame (into `out`): turned back by its facing, the ground at its soles. */
  private toModel(p: Point, out: number[]): number[] {
    const [x, z] = toWorld(0, 0, -this.place.yaw, p.x - this.place.x, p.z - this.place.z);
    out[0] = x; out[1] = p.y - this.place.y + this.rig.soles; out[2] = z;
    return out;
  }

  /** How far into its hands' work the body is (0..1: fading in as it gets to it, out as it leaves). */
  get working(): number { return this.armK; }

  /** The middle of the anvil's face (model frame) while the hammer is at it, or null. */
  get anvilAt(): readonly number[] | null { return (this.strike || this.forged) && this.workWorld ? this.workAt : null; }

  /** Whether foot k is held by the foot lock now. */
  footLocked(k: number): boolean { return this.feet.locked(k); }

  /** Whether the motion has foot k on the ground now (standing) and it is not stepping back under the body: what a
   * watcher sees as a foot that should not move. */
  footPlanted(k: number): boolean { return this.planted[k] && !this.stepped[k]; }
}

export type { Place, Point };

/** Turning: as fast as a walk turns while going, slower on the spot, so that steps can carry the turn (a body that
 * spins round where it stands drags its planted feet). */
function turning(m: Mover, goal: MoveGoal, size: number): MoverOptions {
  const speed = Math.max(Math.hypot(m.vx, m.vz), Math.hypot(goal.vx, goal.vz)) * size;
  return { turnHalflife: 0.27 + 0.4 * (1 - Math.min(1, speed / 0.6)) };
}
