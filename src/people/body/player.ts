/**
 * A body at a spot: plays an activity's clips from the shared motion database (acts.ts) going in, while at it and
 * coming out, moving the body's place with each clip's own travel (sitting down moves it back onto the seat) and
 * bringing it exactly onto the spot by the end of the way in. A loop starts at a seeded phase, so no two people
 * are in step. Lying down is sitting on the bed's edge, then down onto it; getting up the same way back. Every jump
 * between stretches is marked (`switched`) for the body's inertialization. Pure.
 */
import { Rng, angleDiff, deriveSeed, smoothstep } from '@futuremagic/core';
import { type Database, type Pose, bindPose, boneIndex, createPose, forward, qNlerp, samplePose } from '@futuremagic/motion';
import { type ActDef, type Posture, type Segment, actOf } from './acts';
import { type ClipMarks, clipRange } from './database';
import type { Place } from './gaze';
import { boneQuat } from './rig';
import { toLocal, toWorld } from '@futuremagic/things';

/** A body's activity at a spot: what, how, where its place is to be (world; yaw: facing, 0 along +z). */
/** How high the sit clips sit (m, the database's body): the thighs' underside over the ground, the pelvis 0.51 m up
 * in 'sit' and 8 cm over them. */
const SEAT = 0.43;
/**
 * Getting off a bed: how far into the swing round to its edge (a share of the stage) the body has turned. The turn,
 * and the legs folding from lying to sitting, are over while the feet are still in the air over the floor (swung
 * round, not dragged along it); they come down onto it as the body stands up.
 */
const TURNED = 0.5;
/** How long between plays of an act's `upper` clip unless it says (s, least and most). */
/** How long one of an act's loops plays before another of them may (s). */
const LOOP_STAY: [number, number] = [8, 20];
const UPPER_REST: readonly [number, number] = [4, 11];

export interface ActSpot extends Place {
  readonly id: string;
  readonly posture: Posture;
  /** Sitting or lying on something: the height of its top (world y; `y` is the floor before it). */
  readonly surface?: number;
}

interface Stretch {
  readonly start: number;
  /** Frames (a loop's last runs on into its first). */
  readonly frames: number;
  readonly loop: boolean;
  readonly hold: boolean;
}

interface Stage {
  readonly stretch: Stretch;
  /** Seconds it lasts (a hold or a loop stretch played to move the place); else the stretch played once. */
  readonly dur?: number;
  /** Where the place is at its end (null: wherever the clip's travel takes it). */
  readonly to: Place | null;
  /** The way into the act's loop, the loop, or out. */
  readonly part: 'enter' | 'loop' | 'exit';
  /** How quickly a jump into it is smoothed (s). */
  readonly halflife: number;
  /**
   * Turned about the hips, not about the place (onto a bed and off it: the body sits on its edge and swings round on
   * it; turned about the place between the feet, the hips and feet would sweep round the bed): 'up', the feet lifted
   * off the floor before it turns; 'down', turned before they come down onto it.
   */
  readonly pivot?: 'up' | 'down';
}

/** The way a segment of an act moves the place: (dx, dz) in its start's frame, and its turn. */
export function stretchTravel(db: Database, s: Stretch): { dx: number; dz: number; dyaw: number } {
  let x = 0, z = 0, yaw = 0;
  const dt = 1 / db.fps;
  if (s.hold) return { dx: 0, dz: 0, dyaw: 0 };
  for (let i = 0; i < s.frames - 1; i++) {
    const f = s.start + i, tx = db.travel[f * 3], tz = db.travel[f * 3 + 2], turn = db.turn[f];
    [x, z] = toWorld(x, z, yaw + 0.5 * turn * dt, tx * dt, tz * dt);
    yaw += turn * dt;
  }
  return { dx: x, dz: z, dyaw: yaw };
}

/** `at` moved by (dx, dz) in its own frame (scaled by `k`). */
/**
 * Where a way in starts, out of what stands round its spot: a seat's way in a short step before it falls inside the
 * bench it is on (or the table behind), where no body can stand, and a body sent there pushed against them till it
 * gave up. Then from as far back from the spot as the body first stands clear (behind the bench), else as far to a
 * side (past its end); the way in's own travel makes up the rest as it sits down.
 */
function clearOf(at: Place, spot: Place, blocked: (x: number, z: number, r: number) => boolean): Place {
  if (!blocked(at.x, at.z, CLEAR_R)) return at;
  // Back from the spot (behind the seat, the way one sits down onto it), to either side, and the way in's own way back
  // (in the spot's frame: +z ahead); the nearest clear, the back a little sooner than a side (past a bench's end).
  const [lx, lz] = toLocal(spot.x, spot.z, spot.yaw, at.x, at.z), ld = Math.hypot(lx, lz);
  const ways: [number, number, number][] = [[0, -1, 1], [1, 0, CLEAR_ASIDE], [-1, 0, CLEAR_ASIDE]];
  if (ld > 0.05) ways.push([lx / ld, lz / ld, 1]);
  let best: Place = at, far = Infinity;
  for (const [ux, uz, cost] of ways) {
    for (let d = CLEAR_STEP; d <= CLEAR_MOST && d * cost < far; d += CLEAR_STEP) {
      const [x, z] = toWorld(spot.x, spot.z, spot.yaw, ux * d, uz * d);
      if (!blocked(x, z, CLEAR_R)) { best = { ...at, x, z }; far = d * cost; break; }
    }
  }
  return best;
}

/** A body's round kept clear of what stands (body.ts BODY_R), how far back or aside a way in's start is looked for, by what steps (m). */
const CLEAR_R = 0.18, CLEAR_MOST = 1.2, CLEAR_STEP = 0.05;
/** A side (past a bench's end) counts this much further than behind (the way one sits down). */
const CLEAR_ASIDE = 1.5;

function moved(at: Place, dx: number, dz: number, k: number): Place {
  const [x, z] = toWorld(at.x, at.z, at.yaw, dx * k, dz * k);
  return { x, y: at.y, z, yaw: at.yaw };
}

export class ActivityPlayer {
  readonly pose: Pose;
  /** The body's place now (world). */
  readonly place: Place = { x: 0, y: 0, z: 0, yaw: 0 };
  /** The frame playing and the share towards the next. */
  frame = 0; u = 0;
  /** A jump to another stretch happened in the last step (with this half-life). */
  switched = false;
  halflife = 0.15;
  /** Playing the way out is over. */
  done = false;
  /** How far into its loop the activity is (0 going in, 1 at it, back to 0 coming out): for what goes on top. */
  weight = 0;
  def: ActDef | null = null;
  spot: ActSpot | null = null;
  posture: Posture = 'stand';
  mirrored = false;
  /**
   * While at it, which frame of the loop plays (from 0, of `frames`), given from outside instead of the clock (a
   * smith's blows set the chop's pace, strike.ts): `at`, blended by `1 - k` towards the frame `rest`.
   */
  drive: ((dt: number, frames: number) => { at: number; rest: number; k: number }) | null = null;

  private stages: Stage[] = [];

  /** What plays now (the activity, its part and the clip), for checks and debugging. */
  get doing(): string {
    const st = this.stages[this.stage];
    return st ? `${this.spot?.id ?? ''}/${st.part} ${this.db.clips[this.db.clipOf[this.frame]]?.name ?? ''}` : '';
  }
  private exitStages: Stage[] = [];
  private stage = 0;
  private t = 0;
  /** Seconds into the stage (the clip's time `t` may start at a loop's seeded phase). */
  private age = 0;
  private from: Place = { x: 0, y: 0, z: 0, yaw: 0 };
  /** The correction spread over a stage to land on its `to` (world dx, dz, dyaw, dy). */
  private fix = [0, 0, 0, 0];
  /** Times round the loop (its later rounds make up their drift slowly). */
  private rounds = 0;
  private readonly rng: Rng;
  private upperNext = 0;
  private upperT = -1;
  private upperStretch: Stretch | null = null;
  private readonly upper: Pose;
  private readonly upperBones: number[];
  private breath = 0;
  /** Which of the act's loops plays, how long it has, and how long it has played (s): `LOOP_STAY`. */
  private loopIdx = 0;
  private loopFor = 0;
  private loopAge = 0;
  private readonly spine: number;
  private readonly seed: number;

  /** `marks`: a smith's captured blows' marked frames by clip (a loop with seams is left only at one of them). */
  constructor(readonly db: Database, readonly size: number, seed: number, private readonly marks: Readonly<Record<string, ClipMarks>> = {}) {
    this.pose = createPose(db.skeleton);
    this.upper = createPose(db.skeleton);
    this.rng = new Rng(deriveSeed(seed, 'acts'));
    this.seed = seed;
    const names = db.skeleton.names;
    this.upperBones = names.map((n, i) => (/clavicle|upperarm|lowerarm|hand|neck|head/.test(n) ? i : -1)).filter((i) => i >= 0);
    this.spine = boneIndex(db.skeleton, 'spine_02');
  }

  /** Whether the database has a clip (an act's captured form plays when it has all of its clips). */
  private readonly has = (clip: string): boolean => this.db.clips.some((c) => c.name === clip);

  /** The part of the activity playing and how far into it (s), or null when none plays. */
  get progress(): { part: 'enter' | 'loop' | 'exit'; age: number } | null {
    const st = this.stages[this.stage];
    return st && !this.done ? { part: st.part, age: this.age } : null;
  }

  private stretchOf(seg: Segment): Stretch {
    const r = clipRange(this.db, seg.clip, this.mirrored), fps = this.db.fps, n = r.end - r.start;
    const a = seg.from ? Math.min(n - 2, Math.round(seg.from * fps)) : 0;
    const b = seg.to ? Math.min(n, Math.round(seg.to * fps)) : n;
    const whole = a === 0 && b === n;
    return { start: r.start + a, frames: b - a, loop: whole && r.loop, hold: !!seg.hold };
  }

  /**
   * The place a body must walk to and face for `spot` before going in: the spot less the way in's travel (a seat:
   * a step before it; a bed: before its edge, on the side the body comes from, `from`, and not into something solid,
   * `blocked`). Also fixes the act's clips for this person.
   */
  approach(spot: ActSpot, from?: { x: number; z: number }, blocked?: (x: number, z: number, r: number) => boolean): Place {
    const { def, posture } = actOf(spot.id, spot.posture, this.has);
    // Mirrored or not: per person and activity, seeded; never with something held in one hand.
    this.mirrored = !!def.mirror && new Rng(deriveSeed(this.seed, 'mirror', spot.id)).chance(0.5);
    let end: Place = spot;
    if (posture === 'lie' && from) {
      // Into bed from the side the body is on (the room's, not the wall's), unless that side is shut.
      const out = (side: number) => { const a = spot.yaw - (side * Math.PI) / 2; return [spot.x + Math.sin(a) * 0.8, spot.z + Math.cos(a) * 0.8]; };
      const near = (side: number) => { const [x, z] = out(side); return Math.hypot(x - from.x, z - from.z); };
      const open = (side: number) => { const [x, z] = out(side); return !blocked?.(x, z, 0.18); };
      this.side = near(1) <= near(-1) ? (open(1) || !open(-1) ? 1 : -1) : (open(-1) || !open(1) ? -1 : 1);
    }
    if (posture === 'lie') end = this.bedEdge(spot);
    const enter = def.enter?.[0];
    if (!enter) return { ...end };
    const tr = stretchTravel(this.db, this.stretchOf(enter));
    const startYaw = end.yaw - tr.dyaw;
    const at = moved({ ...end, yaw: startYaw }, -tr.dx, -tr.dz, this.size);
    return blocked ? clearOf(at, end, blocked) : at;
  }

  /** Which side of a bed the body gets in and out on (1: the lying spot's right, -1 its left). */
  private side = 1;

  /** Where one sits on a bed's edge to lie down on it (lying spot `s`: along the bed; `side` its side). */
  private bedEdge(s: ActSpot): Place {
    const front = s.yaw - (this.side * Math.PI) / 2;
    return { x: s.x + Math.sin(front) * 0.3, y: s.y, z: s.z + Math.cos(front) * 0.3, yaw: front };
  }

  /**
   * Starts `spot`'s activity from the body's place `from` (world); `floor`: the ground there. `already`: the body is
   * first seen at it (the game loaded, the person met already in bed or at work): in its loop at once, no way in.
   */
  start(spot: ActSpot, from: Place, already = false): void {
    const { def, posture } = actOf(spot.id, spot.posture, this.has);
    this.def = def; this.spot = spot; this.posture = posture; this.done = false; this.leaveAtSeam = false;
    this.approach(spot);
    const rng = new Rng(deriveSeed(this.seed, 'loop', spot.id));
    this.loopIdx = rng.int(0, def.loop.length - 1);
    this.loopFor = new Rng(deriveSeed(this.seed, 'stay', spot.id)).range(...LOOP_STAY);
    this.loopAge = 0;
    const loopSeg = def.loop[this.loopIdx];
    const loop = this.stretchOf(loopSeg);
    this.stages = [];
    this.exitStages = [];
    if (posture === 'lie') {
      // On the bed's edge at the height it sits at, then lying on the bed's top, not on the floor under it.
      const edge = { ...this.bedEdge(spot), y: this.seatY(spot) }, lying = { ...this.lyingPlace(loop, spot), y: spot.surface ?? spot.y };
      this.stages.push({ stretch: this.stretchOf(def.enter![0]), to: edge, part: 'enter', halflife: 0.15 });
      this.stages.push({ stretch: loop, dur: 2.0, to: lying, part: 'enter', halflife: 0.45, pivot: 'up' });
      this.stages.push({ stretch: loop, to: lying, part: 'loop', halflife: 0.2 });
      const sit = this.stretchOf({ clip: 'sit', hold: true });
      this.exitStages.push({ stretch: sit, dur: 3, to: edge, part: 'exit', halflife: 0.4, pivot: 'down' });
      this.exitStages.push({ stretch: this.stretchOf(def.exit![0]), to: null, part: 'exit', halflife: 0.15 });
    } else {
      const at = posture === 'sit' ? { ...spot, y: this.seatY(spot) } : spot;
      for (const s of def.enter ?? []) this.stages.push({ stretch: this.stretchOf(s), to: at, part: 'enter', halflife: 0.15 });
      this.stages.push({ stretch: loop, to: at, part: 'loop', halflife: 0.18 });
      for (const s of def.exit ?? []) this.exitStages.push({ stretch: this.stretchOf(s), to: null, part: 'exit', halflife: 0.15 });
    }
    this.floor = spot.y;
    Object.assign(this.place, from);
    if (already) {
      this.stages = this.stages.filter((st) => st.part === 'loop');
      Object.assign(this.place, this.stages[0].to ?? from);
    }
    this.upperNext = this.rng.range(2, 6);
    this.upperT = -1;
    this.upperStretch = def.upper ? this.stretchOf({ clip: def.upper }) : null;
    // (A loop gone straight into starts at a seeded phase; a way into it (sitting down) is played from its start, the
    // whole of its travel: the place it starts from was chosen for that, `approach`.)
    this.begin(0, this.stages[0].part === 'loop' && loop.loop ? rng.int(0, loop.frames - 1) / this.db.fps : 0);
  }

  /**
   * The height the body is put at to sit on the spot's seat (or bed's edge): the seat's top less the height the sit
   * clips sit at for this body; never under the floor (a tall body on a low seat sits a little high, a short one on a
   * high seat lets its feet hang).
   */
  private seatY(spot: ActSpot): number {
    return spot.surface === undefined ? spot.y : Math.max(spot.y, spot.surface - SEAT * this.size);
  }

  /** The floor before the spot: where the way out stands up onto. */
  private floor = 0;
  get floorY(): number { return this.floor; }

  /** The lying place for a lying pose (the hold's frame): its hips on the spot, the body along the spot's facing. */
  private lyingPlace(s: Stretch, spot: ActSpot): Place {
    const sk = this.db.skeleton, n = sk.names.length, wr = new Float64Array(n * 4), wp = new Float64Array(n * 3);
    const p = samplePose(this.db, s.start, 0, bindPose(sk));
    forward(sk, p.rotations, 0, p.root, 0, wr, wp);
    const hip = boneIndex(sk, 'pelvis'), head = boneIndex(sk, 'head');
    // Head to hips, in the place's frame: the body's length lies that way; it is turned onto the spot's facing.
    const along = Math.atan2(wp[hip * 3] - wp[head * 3], wp[hip * 3 + 2] - wp[head * 3 + 2]);
    const yaw = spot.yaw - along;
    const [x, z] = toWorld(spot.x, spot.z, yaw, -wp[hip * 3] * this.size, -wp[hip * 3 + 2] * this.size);
    return { x, y: spot.y, z, yaw };
  }

  /** Where the hips are (x, z in the place's frame, m) in frame `f`. */
  private hipsIn(f: number, out: number[]): void {
    const sk = this.db.skeleton, n = sk.names.length, wr = new Float64Array(n * 4), wp = new Float64Array(n * 3);
    const p = samplePose(this.db, f, 0, bindPose(sk));
    forward(sk, p.rotations, 0, p.root, 0, wr, wp);
    const hip = boneIndex(sk, 'pelvis');
    out[0] = wp[hip * 3] * this.size; out[1] = wp[hip * 3 + 2] * this.size;
  }

  /** A pivoting stage's hips (place frame) in the pose it starts from and the one it goes to. */
  private readonly hipsFrom = [0, 0];
  private readonly hipsTo = [0, 0];

  /**
   * Begins the way out (no-op if already on it). A loop of takes that meet in one stance (a smith's blows: `marks`
   * seams) plays on to where the next take would begin, and the way out (which starts in that stance) from there.
   */
  leave(): void {
    if (this.stages[this.stage]?.part === 'exit' || this.done) return;
    if (this.stages[this.stage]?.part === 'loop' && this.seamsNow()) { this.leaveAtSeam = true; return; }
    this.leaveNow();
  }

  /** Leaving at the loop's next seam. */
  private leaveAtSeam = false;

  /** The seams of the loop playing, if it has them. */
  private seamsNow(): readonly number[] | null {
    const st = this.stages[this.stage];
    return st ? this.marks[this.db.clips[this.db.clipOf[st.stretch.start]]?.name ?? '']?.seams ?? null : null;
  }

  private leaveNow(): void {
    this.leaveAtSeam = false;
    this.stages = this.exitStages;
    if (!this.stages.length) { this.done = true; return; }
    this.begin(0, 0);
    this.leftNow = true;
  }

  /** The way out began between steps: the next step tells of the jump. */
  private leftNow = false;

  /** At it (its loop playing), not going in or coming out. */
  get loopsNow(): boolean { return !this.done && this.stages[this.stage]?.part === 'loop'; }

  /**
   * Going into or out of it on the feet (sitting down, standing up: a clip played, not a pose held while getting
   * onto a bed or off it).
   */
  get onFeet(): boolean {
    const st = this.stages[this.stage];
    return !this.done && !!st && st.part !== 'loop' && !st.stretch.hold && !st.dur;
  }

  get leaving(): boolean { return this.done || this.stages[this.stage]?.part === 'exit'; }

  private begin(i: number, t0: number): void {
    this.stage = i; this.t = t0; this.age = 0; this.rounds = 0;
    this.switched = true;
    const st = this.stages[i];
    this.halflife = st.halflife;
    Object.assign(this.from, this.place);
    // What the clip's own travel will not do of the way to `to`, spread over the stage.
    // Coming out onto the floor: down from a seat or a bed.
    this.fix = [0, 0, 0, st.part === 'exit' && !st.to ? this.floor - this.place.y : 0];
    if (st.to) {
      const tr = st.dur || st.stretch.hold || st.stretch.loop ? { dx: 0, dz: 0, dyaw: 0 } : stretchTravel(this.db, st.stretch);
      const end = moved(this.place, tr.dx, tr.dz, this.size);
      this.fix = [st.to.x - end.x, st.to.z - end.z, angleDiff(this.place.yaw + tr.dyaw, st.to.yaw), st.to.y - this.place.y];
    }
    if (st.pivot) { this.hipsIn(this.frame, this.hipsFrom); this.hipsIn(st.stretch.start, this.hipsTo); }
  }

  /** Plays on by dt. */
  step(dt: number): void {
    this.switched = this.leftNow;
    this.leftNow = false;
    if (this.done) return;
    const db = this.db, st = this.stages[this.stage], s = st.stretch, fps = db.fps;
    const len = st.dur ?? (s.hold ? Infinity : s.frames / fps);
    const before = this.t, was = this.age;
    this.t += dt; this.age += dt;
    // The clip's own travel this step, then the correction's share of it.
    // (Not in a loop played to another's time: its frames come in another order than its travel was taken in.)
    if (!s.hold && !st.dur && !(st.part === 'loop' && s.loop && this.drive)) {
      const f = s.start + Math.min(s.frames - 1, Math.floor((before * fps) % s.frames)), tx = db.travel[f * 3], tz = db.travel[f * 3 + 2], turn = db.turn[f];
      // In a loop too: a weight shifted from foot to foot, a step aside while talking, moves the body, not its feet.
      const k = dt * this.size;
      [this.place.x, this.place.z] = toWorld(this.place.x, this.place.z, this.place.yaw + 0.5 * turn * dt, tx * k, tz * k);
      this.place.yaw += turn * dt;
    }
    const span = st.part === 'loop' ? (this.rounds > 0 ? Math.min(2, len) : 0.5) : Number.isFinite(len) ? len : 0.5;
    const k = smoothstep(0, 1, Math.min(1, this.age / span)) - smoothstep(0, 1, Math.min(1, was / span));
    if (st.pivot && st.to) {
      // The hips from where they were to where they go, the body turned round them as the pose goes over.
      const u = Math.min(1, this.age / span), a = st.pivot === 'up' ? smoothstep(0.3, 1, u) : smoothstep(0, TURNED, u), f = this.from, to = st.to, hf = this.hipsFrom, ht = this.hipsTo;
      const [fx, fz] = toWorld(f.x, f.z, f.yaw, hf[0], hf[1]), [tx, tz] = toWorld(to.x, to.z, to.yaw, ht[0], ht[1]);
      const yaw = f.yaw + this.fix[2] * a, hx = hf[0] + (ht[0] - hf[0]) * a, hz = hf[1] + (ht[1] - hf[1]) * a;
      const [ox, oz] = toWorld(0, 0, yaw, hx, hz);
      this.place.x = fx + (tx - fx) * a - ox; this.place.z = fz + (tz - fz) * a - oz; this.place.yaw = yaw;
      // Up onto the bed or down off it as quickly as the pose goes over from sitting to lying (the jump into the
      // stage smoothed with its half-life): the hips stay at the bed's height, the feet leave the floor with them.
      const h = st.pivot === 'down' ? 0.9 : st.halflife, over = (s2: number) => (1 - 2 ** (-s2 / h)) / (1 - 2 ** (-span / h));
      this.place.y = f.y + this.fix[3] * over(Math.min(span, this.age));
    } else {
      this.place.x += this.fix[0] * k; this.place.z += this.fix[1] * k; this.place.yaw += this.fix[2] * k; this.place.y += this.fix[3] * k;
    }
    // On to the next stage, or round the loop.
    if (this.t >= len) {
      if (st.part === 'loop') {
        // A stretch of a clip (not a loop of its own) starts again; a loop clip runs on by itself.
        this.t = 0;
        this.switched = true;
        this.halflife = 0.2;
        // What the loop's steps took it off its spot, made up slowly over the next round.
        const to = st.to;
        this.fix = to ? [to.x - this.place.x, to.z - this.place.z, angleDiff(this.place.yaw, to.yaw), 0] : [0, 0, 0, 0];
        this.age = 0;
        this.rounds++;
        this.otherLoop();
      } else if (this.stage + 1 < this.stages.length) { this.begin(this.stage + 1, 0); }
      else { this.done = true; this.weight = 0; return; }
    }
    const cur = this.stages[this.stage], cs = cur.stretch, from = this.frame - cs.start;
    const driven = cur.part === 'loop' && cs.loop && this.drive ? this.drive(dt, cs.frames) : null;
    const pos = driven ? driven.at : cs.hold ? 0 : (this.t * fps) % (cs.loop ? cs.frames : Infinity);
    this.frame = cs.start + Math.min(cs.frames - 1, Math.floor(pos));
    this.u = cs.hold || Math.floor(pos) >= cs.frames - 1 && !cs.loop ? 0 : pos - Math.floor(pos);
    samplePose(db, this.frame, this.u, this.pose);
    if (driven && driven.k < 1) {
      const r = Math.floor(driven.rest), p = this.upper;
      samplePose(db, cs.start + r, driven.rest - r, p);
      const n = db.bones;
      for (let b = 0; b < n; b++) qNlerp(p.rotations, b * 4, this.pose.rotations, b * 4, driven.k, this.pose.rotations, b * 4);
      for (let i = 0; i < 3; i++) this.pose.root[i] = p.root[i] + (this.pose.root[i] - p.root[i]) * driven.k;
    }
    // (Held, or at it on a loop of its own: a pose that barely moves of itself still breathes. Not under the blows.)
    if (cs.hold || (cur.part === 'loop' && !driven)) this.heave(dt);
    if (cur.part === 'loop') this.loopAge += dt;
    // Leaving a loop of takes: from the seam it has just come to (the pose of it there is the way out's first).
    if (this.leaveAtSeam && cur.part === 'loop') {
      const now = this.frame - cs.start, seams = this.seamsNow() ?? [];
      if (seams.some((s) => (from <= now ? s > from && s <= now : s > from || s <= now))) { this.leaveNow(); return; }
    }
    this.weight = cur.part === 'loop' ? 1 : cur.part === 'enter' ? Math.min(1, this.weight + dt / 0.6) : Math.max(0, this.weight - dt / 0.4);
    this.upperBody(dt);
  }

  /**
   * After a while at it (`LOOP_STAY`), at the end of a round, another of the act's loops (standing about: the arms
   * folded, then hanging again): nobody keeps one pose for the whole of an hour. Not in a loop given its time from
   * outside (a smith's blows), nor in one left only at its seams.
   */
  private otherLoop(): void {
    const def = this.def, n = def?.loop.length ?? 0;
    if (!def || n < 2 || this.loopAge < this.loopFor || this.drive || this.seamsNow()) return;
    const st = this.stages[this.stage];
    this.loopIdx = (this.loopIdx + 1 + new Rng(deriveSeed(this.seed, 'next', this.loopIdx, this.rounds)).int(0, n - 2)) % n;
    this.stages[this.stage] = { ...st, stretch: this.stretchOf(def.loop[this.loopIdx]) };
    this.loopFor = new Rng(deriveSeed(this.seed, 'stay', this.loopIdx, this.rounds)).range(...LOOP_STAY);
    this.loopAge = 0;
    this.halflife = 0.4;
  }

  /** A held pose breathes: the chest rising and falling a little every few seconds. */
  private heave(dt: number): void {
    this.breath += dt;
    const a = 0.025 * Math.sin((2 * Math.PI * this.breath) / 4.2), o = this.spine * 4, r = this.pose.rotations;
    // A small turn about the bone's own x (bones of this rig run along y: x bends them forward and back).
    const s = Math.sin(a / 2), c = Math.cos(a / 2), x = r[o], y = r[o + 1], z = r[o + 2], w = r[o + 3];
    r[o] = w * s + x * c; r[o + 1] = y * c + z * s; r[o + 2] = z * c - y * s; r[o + 3] = w * c - x * s;
  }

  /** Now and then the arms and head play the act's `upper` clip over the rest. */
  private upperBody(dt: number): void {
    const s = this.upperStretch;
    if (!s || this.stages[this.stage]?.part !== 'loop') { this.upperT = -1; return; }
    if (this.upperT < 0) {
      this.upperNext -= dt;
      if (this.upperNext > 0) return;
      this.upperT = 0;
      this.switched = true; this.halflife = 0.25;
    }
    this.upperT += dt;
    const pos = this.upperT * this.db.fps;
    if (pos >= s.frames - 1) { this.upperT = -1; this.upperNext = this.rng.range(...(this.def?.upperRest ?? UPPER_REST)); this.switched = true; this.halflife = 0.25; return; }
    samplePose(this.db, s.start + Math.floor(pos), pos - Math.floor(pos), this.upper);
    for (const b of this.upperBones) this.pose.rotations.set(boneQuat(this.upper.rotations, b), b * 4);
  }

  /** Whether foot k is on the ground in the frame playing. */
  planted(k: number): boolean {
    return this.db.contacts[this.frame * this.db.feet.length + k] === 1;
  }
}
