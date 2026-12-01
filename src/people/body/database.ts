/**
 * The people's motion database (@futuremagic/motion), built once from Actors clips on one reference body (the
 * pack's base skeleton) and shared by every person: a body of another size plays it scaled by its legs. Locomotion
 * takes keep their root motion (the search learns where a body goes from it); activity clips are in it too, tagged
 * `act`, so the locomotion search leaves them out and the activity player finds them by name. Each clip is set on
 * the ground first: its feet as low as the bind pose's, whatever the capture's own floor was.
 *
 * Pure (@actors/core is renderer-free): built in a worker in the game, directly in tests and checks.
 */
import { Retargeter, createPose as actorsPose, type Clip } from '@actors/core';
import {
  type Database, type MotionClip, bipedSchema, boneIndex, buildDatabase, clipFromPoses, createPose, forward, qInvRotate,
} from '@futuremagic/motion';
import { type BodyRig, type FittedLike, FEET, TOES, bodyRig } from './rig';

/** The database's rate: the clips' own (30 fps); poses between frames are interpolated. */
export const BODY_FPS = 30;

export interface ClipIn {
  readonly name: string;
  readonly clip: Clip;
  /** Labels for the search (`act`: not locomotion; `run`). */
  readonly tags?: readonly string[];
}

/** The body database and the reference rig it was built on. */
export interface BodyDatabase {
  readonly db: Database;
  readonly rig: BodyRig;
  /** Marked frames of a smith's captured blows, by clip name (the forge clips, pack.ts). */
  readonly marks?: Readonly<Record<string, ClipMarks>>;
}

/**
 * A clip of a smith's captured takes: the frames the hammer lands in (none at the forge), and those where its takes meet
 * in the one stance it is left from.
 */
export interface ClipMarks {
  readonly blows: readonly number[];
  readonly seams: readonly number[];
}

/** A clip of Actors played on the reference skeleton, its root motion kept, set on the ground. */
export function motionClip(fitted: FittedLike, rig: BodyRig, c: ClipIn): MotionClip {
  const { def } = c.clip;
  // The Retargeter wants Actors' fitted skeleton as it is (heads and all); FittedLike is the part the body reads.
  const rt = new Retargeter(fitted as never, c.clip);
  const full = actorsPose(fitted.names.length);
  const sk = rig.skeleton, nb = sk.names.length;
  let n = def.frameCount;
  const poses: { rotations: Float32Array; root: Float32Array }[] = [];
  for (let f = 0; f < n; f++) {
    rt.sampleInto(f / def.fps, full);
    const p = createPose(sk);
    for (let i = 0; i < nb; i++) p.rotations.set(full.rotations.subarray(rig.map[i] * 4, rig.map[i] * 4 + 4), i * 4);
    p.root.set(full.root);
    poses.push(p);
  }
  // A loop whose last frame is its first again (Actors' cut loops) loses it: the loop runs on into its first frame.
  if (def.loop && n > 2 && sameRotations(poses[0].rotations, poses[n - 1].rotations)) { poses.pop(); n--; }
  smoothToes(poses, TOES.map((b) => boneIndex(sk, b)), !!def.loop);
  // On the ground: the feet's lowest (a low percentile over the clip, of the ankles' and balls' height against their
  // bind height) brought to zero.
  const wr = new Float64Array(nb * 4), wp = new Float64Array(nb * 3), bindR = new Float64Array(nb * 4), bindP = new Float64Array(nb * 3);
  const rootBind = sk.offsets.subarray(sk.root * 3, sk.root * 3 + 3);
  forward(sk, sk.rotations, 0, rootBind, 0, bindR, bindP);
  const feet = [...FEET, ...TOES].map((b) => boneIndex(sk, b));
  const lows: number[] = [];
  for (const p of poses) {
    forward(sk, p.rotations, 0, p.root, 0, wr, wp);
    let lo = Infinity;
    for (const b of feet) lo = Math.min(lo, wp[b * 3 + 1] - bindP[b * 3 + 1]);
    lows.push(lo);
  }
  lows.sort((a, b) => a - b);
  const ground = lows[Math.floor(lows.length * 0.1)];
  // Down by `ground` in the model, as an offset in the root's parent frame.
  const par = sk.parents[sk.root], d = [0, -ground, 0];
  if (par >= 0) qInvRotate(bindR, par * 4, d, 0, d, 0);
  for (const p of poses) { p.root[0] += d[0]; p.root[1] += d[1]; p.root[2] += d[2]; }
  return clipFromPoses(c.name, def.fps, poses, { loop: !!def.loop, tags: c.tags });
}

/**
 * The toes' turns smoothed over a few frames (Gaussian, TOE_SIGMA frames): the motion capture's toe markers are the
 * least steady of all (CMU's toes flick by up to 30 rad/s from one frame to the next, the rest of the body under 11),
 * which shows as feet twitching at every step. A loop is smoothed round its seam.
 */
function smoothToes(poses: { rotations: Float32Array }[], toes: readonly number[], loop: boolean): void {
  const n = poses.length, r = Math.ceil(3 * TOE_SIGMA), w: number[] = [];
  for (let i = -r; i <= r; i++) w.push(Math.exp(-(i * i) / (2 * TOE_SIGMA * TOE_SIGMA)));
  for (const b of toes) {
    const was = poses.map((p) => p.rotations.slice(b * 4, b * 4 + 4));
    for (let f = 0; f < n; f++) {
      const ref = was[f], sum = [0, 0, 0, 0];
      for (let i = -r; i <= r; i++) {
        const g = loop ? (((f + i) % n) + n) % n : Math.max(0, Math.min(n - 1, f + i)), q = was[g];
        // (Each turn on the same side of the sphere as this frame's before it is weighed in.)
        const sign = q[0] * ref[0] + q[1] * ref[1] + q[2] * ref[2] + q[3] * ref[3] < 0 ? -1 : 1;
        for (let k = 0; k < 4; k++) sum[k] += w[i + r] * sign * q[k];
      }
      const l = Math.hypot(sum[0], sum[1], sum[2], sum[3]) || 1;
      for (let k = 0; k < 4; k++) poses[f].rotations[b * 4 + k] = sum[k] / l;
    }
  }
}

/** How far the toes' turns are smoothed (Gaussian sigma, frames of the clip's own rate). */
const TOE_SIGMA = 1.5;

function sameRotations(a: Float32Array, b: Float32Array): boolean {
  let m = 0;
  for (let i = 0; i < a.length; i += 4) {
    const dot = Math.abs(a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3]);
    m = Math.max(m, 2 * Math.acos(Math.min(1, dot)));
  }
  return m < 0.02;
}

/** The database of `clips` on `fitted` (the reference body). */
export function buildBodyDatabase(fitted: FittedLike, clips: readonly ClipIn[]): BodyDatabase {
  const rig = bodyRig(fitted);
  const motion = clips.map((c) => motionClip(fitted, rig, c));
  const db = buildDatabase(rig.skeleton, motion, {
    schema: bipedSchema(['foot_l', 'foot_r'], 'pelvis'), fps: BODY_FPS, feet: FEET, toes: TOES,
  });
  markCrouched(db);
  return { db, rig };
}

/** A frame whose head is lower than this share of its height standing about is crouched (`crouch`). */
const CROUCHED = 0.8;

/**
 * Tags `crouch` the frames of walking takes where the body is bent down low: a runner's start crouched over, a stop
 * that ends squatting (CMU 127_04 sinks to two thirds of its height). A body walking or hurrying after its place in
 * the game never plays them (body.ts): seen from a few metres off it is kneeling or sitting on nothing. Activity
 * clips (`act`) are left as they are: their crouches are what they are for.
 */
function markCrouched(db: Database): void {
  const sk = db.skeleton, nb = db.bones, head = boneIndex(sk, 'head'), wr = new Float64Array(nb * 4), wp = new Float64Array(nb * 3);
  const idle = db.clips.find((c) => c.name === WALK_TOO[0]);
  if (head < 0 || !idle) return;
  const headY = (f: number) => { forward(sk, db.rotations, f * nb * 4, db.roots, f * 3, wr, wp); return wp[head * 3 + 1]; };
  const tall = headY(idle.start), act = db.tags.indexOf('act');
  let bit = db.tags.indexOf('crouch');
  for (const c of db.clips) {
    if (act >= 0 && db.tagBits[c.start] & (1 << act)) continue;
    for (let f = c.start; f < c.end; f++) {
      if (headY(f) >= CROUCHED * tall) continue;
      if (bit < 0) { bit = db.tags.length; (db.tags as string[]).push('crouch'); }
      db.tagBits[f] |= 1 << bit;
    }
  }
}

/**
 * Clips the walking search may also play, though acts play them too: standing about (without it, a body that stops
 * stands in the few still frames of one take after another, a jump every few tenths of a second).
 */
export const WALK_TOO: readonly string[] = ['idle'];

/** The tags each of the people's clips gets: activity clips `act`, running takes `run`, standing about `stand`. */
export function tagsOf(name: string, description = '', actClips: readonly string[] = []): string[] {
  if (WALK_TOO.includes(name)) return ['stand'];
  if (actClips.includes(name)) return ['act'];
  return /\brun|sprint|jog/i.test(description) ? ['run'] : [];
}

/** The clips of a database a body may jump between while it walks (frames not tagged `act`). */
export function clipRange(db: Database, name: string, mirrored = false): { start: number; end: number; loop: boolean } {
  const c = db.clips.find((x) => x.name === (mirrored ? `${name} (mirrored)` : name)) ?? db.clips.find((x) => x.name === name);
  if (!c) throw new Error(`body: no clip ${name} in the motion database`);
  return c;
}
