/**
 * A smith's hammer blow at the anvil, the whole body in it, fitted to the measured motion of a smith at work.
 *
 * How smiths strike (smithing guides and forum teaching, the biomechanics of hammering, and the reference below):
 * - Stance: feet apart, the left a little forward, knees soft, the anvil's face about knuckle height; the left hand
 *   holds the work (in tongs) flat on the face, the eyes on the spot to be struck.
 * - Lift (about a quarter of a second): the hammer comes up off the rebound; the shoulder flexes, the elbow leads up
 *   and forward, the wrist cocks back; the trunk straightens and the right shoulder turns back a little.
 * - Top (about a tenth of a second): the hand a little above the shoulder and in front of the face, the hammer
 *   upright over the hand and cocked back, never over or behind the head.
 * - Down (about a quarter of a second): the trunk bends forward and turns the right shoulder into the blow, the
 *   shoulder drives the arm down, the elbow opens nearly straight, and the wrist snaps last, so the face meets the
 *   work flat with the haft about level; the knees give a little and the weight goes onto the front foot.
 * - Rebound and rest (about a fifth of a second): the hammer lifts off the work by itself, the hand comes back a
 *   little, and the next lift starts. About one blow a second, in runs of a few blows with a pause between to turn
 *   or look at the work.
 *
 * The reference (`REF`): a generated video of a smith hammering at an anvil (Veo, 8 s, 24 fps, a locked side view of
 * the whole body; Arnd's, kept out of the repo), its pose estimated frame by frame with MediaPipe Pose (heavy) and
 * measured in the picture's plane: the right wrist and elbow against the right shoulder in arm lengths (forward, up),
 * the joint angles, the trunk's lean from upright, the knees' bend and the hips against the back ankle (leg lengths).
 * Five steady blows (0.8 to 1.05 s each) are averaged at 17 phases: 0 the blow lands, 1 the lift starts, 2 the top
 * is reached, 3 the top is left, 4 the next blow lands, each part split in four. Measured ranges: the shoulder flexes
 * from 11° to 88° (single blows up to 116°), the elbow 87° to 149°, the wrist cocks 20° to 57°, the trunk leans 15°
 * at the top to 23° at the blow, the front knee is bent 19° to 32°, the back knee 4° to 6°, the hips move 3 % of a
 * leg forward and down into the blow. The frames are checked against the research above (a generated video can have
 * impossible frames): none of the averaged phases needed leaving out; the trunk's turn cannot be seen from the side
 * and comes from the research (`TWIST`). CMU's motion capture has no one-handed blow (the nearest, 80_71 chopping
 * wood, is two-handed with straight knees and swings the axe behind the head) and no free library has one; this is
 * why the blow is fitted to the reference rather than played from a capture.
 *
 * On top of the smith's stance at his anvil (the 'smith' clip): the trunk bends and turns by the reference, the hips
 * go down and forward (the foot lock then bends the knees), the right hand follows the reference's path from the
 * shoulder and lands the hammer's face flat on the work (`work`, the model frame), the left hand holds the work, and
 * the hammer's head keeps clear of the smith's own head. Seeded per person. Pure.
 */
import { Rng, clamp, lerp, smoothstep } from '@futuremagic/core';
import { type Database, type Pose, type Skeleton, boneIndex, createPose, forward, qAxisAngle, qFromTo, qInvMul, qMul, qNlerp, qRotate, samplePose } from '@futuremagic/motion';
import { clipRange } from './database';
import { LEGS, boneQuat } from './rig';
import type { PoseTurner } from './turn';
import { clampReach, dist } from './arm';

/** The reference's curves at phases 0, 0.25, .. 4 (see above). */
export const REF = {
  /** Seconds of each part: rest after the blow, lift, top, down. */
  durations: [0.225, 0.275, 0.133, 0.283],
  handF: [0.34, 0.18, 0.17, 0.2, 0.31, 0.5, 0.6, 0.63, 0.63, 0.61, 0.61, 0.61, 0.63, 0.67, 0.69, 0.57, 0.34],
  handU: [-0.92, -0.9, -0.88, -0.82, -0.73, -0.49, -0.18, 0.04, 0.25, 0.28, 0.28, 0.27, 0.24, 0.03, -0.29, -0.75, -0.92],
  elbF: [0.04, -0.09, -0.14, -0.14, -0.12, -0.07, 0.05, 0.16, 0.24, 0.26, 0.28, 0.29, 0.3, 0.28, 0.25, 0.17, 0.04],
  elbU: [-0.51, -0.49, -0.48, -0.46, -0.45, -0.4, -0.32, -0.23, -0.12, -0.11, -0.11, -0.12, -0.17, -0.3, -0.42, -0.49, -0.51],
  shoulder: [30, 19, 14, 12, 11, 16, 28, 53, 83, 88, 88, 86, 80, 64, 52, 42, 30],
  elbow: [145, 135, 127, 119, 107, 92, 87, 100, 114, 114, 110, 108, 101, 95, 109, 141, 145],
  wrist: [23, 23, 20, 23, 23, 29, 34, 30, 31, 35, 38, 46, 54, 57, 35, 25, 23],
  lean: [22.5, 21, 21, 20, 19, 18, 17, 15, 15, 16, 17, 18, 19, 20, 21, 22, 22.5],
  kneeFront: [26, 30, 30, 28, 28, 27, 25, 23, 24, 24, 24, 24, 23, 22, 21, 19, 26],
  kneeBack: [5.5, 5, 6, 6, 6, 6, 5, 4, 4, 4, 4, 4, 4, 4, 5, 6, 5.5],
  hipF: [0.61, 0.61, 0.6, 0.6, 0.6, 0.6, 0.6, 0.61, 0.62, 0.62, 0.62, 0.62, 0.62, 0.63, 0.62, 0.62, 0.61],
  hipU: [0.875, 0.87, 0.86, 0.87, 0.87, 0.87, 0.87, 0.87, 0.86, 0.86, 0.86, 0.86, 0.86, 0.85, 0.85, 0.86, 0.875],
} as const;

/** A curve of `REF` (or any spaced evenly over the blow, as `CHOP_KEYS`) at phase `s` (0..4). */
export function refAt(curve: readonly number[], s: number): number {
  const last = curve.length - 1, f = (clamp(s, 0, 4) * last) / 4, i = Math.min(last - 1, Math.floor(f));
  return lerp(curve[i], curve[i + 1], f - i);
}

/** The trunk's bend into a full blow, times the reference's (a generated smith's moderate blows bend it 8 deg). */
const TRUNK = 1.5;
/** How far the hand is from the shoulder as a blow lands (times the arm's length: the elbow nearly straight, as in a blow),
 * and the furthest the hips go down to get it there (m, at the database's size). */
const BLOW_REACH = 0.98, MAX_DROP = 0.09;
/** The furthest the hips go back off the work for the arm to come straight onto it (m, at the database's size). */
const MAX_BACK = 0.1;
/** Where across the anvil the blows land: this share of the way from in front of the hammer-side shoulder to the face's middle. */
const STRIKE_IN = 0.4;
/** The phase held between runs: just after a blow, the hammer resting on the work. */
const REST = 0.6;

/**
 * The chop loop ('strike': CMU 80_71, a man chopping wood, one blow, `npm run packs` cuts it, 26 frames at 30 fps)
 * against REF's phases: the blow lands at frame 11, the axe starts up at 13, is at its top from 30 to 32 (4 to 6 of
 * the next round) and lands again at 37.
 */
const CHOP_FRAMES = 26, CHOP_KEYS = [11, 13, 30, 32, 37];

/** The chop clip's trunk lean (deg from upright, hips to chest) at REF's 17 phases. */
function chopLeans(db: Database): number[] {
  const sk = db.skeleton, n = sk.names.length, wr = new Float64Array(n * 4), wp = new Float64Array(n * 3);
  const r = clipRange(db, 'strike'), len = r.end - r.start, pelvis = boneIndex(sk, 'pelvis'), chest = boneIndex(sk, 'spine_03');
  const pose = createPose(sk), out: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const at = ((refAt(CHOP_KEYS, i / 4) * len) / CHOP_FRAMES) % len, fr = Math.floor(at);
    samplePose(db, r.start + fr, at - fr, pose);
    forward(sk, pose.rotations, 0, pose.root, 0, wr, wp);
    const dy = wp[chest * 3 + 1] - wp[pelvis * 3 + 1], dz = wp[chest * 3 + 2] - wp[pelvis * 3 + 2];
    out.push((Math.atan2(dz, dy) * 180) / Math.PI);
  }
  return out;
}

/** The trunk's turn into the blow (rad, the right shoulder forward), from the research: the side view cannot show it. */
const TWIST = 0.09;
/** The hammer's haft over the hand at the top of the lift, from level (rad): upright and cocked back a little. */
const HAFT_TOP = 1.75;
/** The hammer's head kept this far from the middle of the smith's head (m), and the middle of the skull over the head bone (m, database's size). */
export const HEAD_ROOM = 0.27, SKULL = 0.09;

/** The hammer in the hand's grip (src/render/hero/grips.ts hand_r; src/render/hero/arms.ts 'hammer'): the grip's place and turn in the hand. */
const GRIP_AT = [-0.02, 0.05, 0.05];
const GRIP_TURN = Math.PI / 2 - 0.3;
/** The head's middle and its striking face in the grip's frame (m): 26 cm up the haft (+y), the face 6.5 cm along −z (the
 * side the fingers close round, so the hand and forearm line up as the blow lands). */
const HEAD_IN_GRIP = [0, 0.26, 0.015], FACE_IN_GRIP = [0, 0.26, -0.05];

/** Where the hammer's head (or its striking face) is in the body's frame, from the hand's world turn and place (`wr`, `wp` of a pose). */
export function hammerHead(wr: Float64Array, wp: Float64Array, hand: number, out: number[] = [0, 0, 0], face = false): number[] {
  const g = new Float64Array(4), v = [0, 0, 0];
  qAxisAngle(1, 0, 0, GRIP_TURN, g, 0);
  qRotate(g, 0, face ? FACE_IN_GRIP : HEAD_IN_GRIP, 0, v, 0);
  v[0] += GRIP_AT[0]; v[1] += GRIP_AT[1]; v[2] += GRIP_AT[2];
  qRotate(wr, hand * 4, v, 0, out, 0);
  out[0] += wp[hand * 3]; out[1] += wp[hand * 3 + 1]; out[2] += wp[hand * 3 + 2];
  return out;
}

/** The tongs in the left hand (src/render/hero/arms.ts 'tongs'): the grip's place in the hand, the way they point
 * from the hand (model frame: forward, to the right and a little down), and how far along them (m) the middle of the
 * work in their jaws is. */
const GRIP_AT_L = [0.02, 0.05, 0.05];
const TONGS_WAY = (() => { const v = [-0.5, -0.06, 0.86], l = Math.hypot(v[0], v[1], v[2]); return v.map((x) => x / l); })();
export const TONGS_WORK = 0.48;
/** The work's top over the anvil's face (m): the bar in the tongs (arms.ts), lying on the face. The blows land on it. */
export const WORK_TOP = 0.022;

/** Which way the left elbow bends holding the tongs: out, down and back. */
const ELBOW_L = [0.6, -0.4, -1];
/** Which way a knee bends: forward. */
const KNEE = [0, 0, 1];
/** The least the knees are bent at the anvil (rad). */
const SOFT_KNEE = 0.2;

export class Strike {
  private readonly rng: Rng;
  private readonly bones: Record<'ua' | 'la' | 'hand' | 'uaL' | 'laL' | 'handL' | 'head' | 'pelvis' | 's1' | 's2' | 's3' | 'root', number>;
  /** Phase (0..4, see REF), the pace of this run (times the reference's), blows left in it, the pause before the next. */
  private s = 0.5;
  private pace = 1;
  private left = 0;
  private pause = 0;
  private pauseLen = 1;
  private readonly q = new Float64Array(32);
  private readonly v = new Float64Array(24);
  /** Blows that have landed so far (for a sound, a spark). */
  strikes = 0;
  /** The phase now (0..4, see REF), for checks. */
  get swing(): number { return this.s; }
  /** Pausing between runs of blows. */
  get resting(): boolean { return this.pause > 0; }

  /** The chop's trunk lean (deg) at REF's 17 phases (see `CHOP_KEYS`), for fitting its range to the reference's. */
  private readonly chopLean: number[];
  private readonly armBones: number[];
  private readonly armRest = new Float64Array(32);
  /** Where the hips are (x, z, at the database's size) in the chop at rest. */
  private readonly restHip: number[];
  /** How hard this blow is (1 a full blow, about a third a light finishing tap), and how hard the body goes now (eased
   * over to the next blow's force as the hammer lifts, never at once). */
  private force = 1;
  private soft = 1;
  /** How far the hips stand back off the work for a straight arm at the blow (m), and the last step's length (s). */
  private back = 0;
  private dt = 0;
  /** The run's last blow has landed: the hammer comes up off the work to the rest, and the pause begins there. */
  private ending = false;

  constructor(skeleton: Skeleton, db: Database, seed: number) {
    this.rng = new Rng(seed);
    const b = (n: string) => boneIndex(skeleton, n);
    this.chopLean = chopLeans(db);
    // The arms' turns in the chop at rest after a blow.
    const r = clipRange(db, 'strike'), rest = createPose(db.skeleton), at = (refAt(CHOP_KEYS, REST) * (r.end - r.start)) / CHOP_FRAMES;
    samplePose(db, r.start + Math.floor(at), at - Math.floor(at), rest);
    const nb = db.skeleton.names.length, rw = new Float64Array(nb * 4), rp = new Float64Array(nb * 3), pel = boneIndex(db.skeleton, 'pelvis');
    forward(db.skeleton, rest.rotations, 0, rest.root, 0, rw, rp);
    this.restHip = [rp[pel * 3], rp[pel * 3 + 2]];
    LEGS.forEach((l, i) => { const f = boneIndex(db.skeleton, l.foot); this.feetRest.set(rp.subarray(f * 3, f * 3 + 3), i * 3); this.feetTurn.set(rw.subarray(f * 4, f * 4 + 4), i * 4); });
    LEGS.forEach((l, i) => { for (const [j, n] of [l.hip, l.knee].entries()) { const bn = boneIndex(db.skeleton, n); this.legRest.set(boneQuat(rest.rotations, bn), i * 8 + j * 4); } });
    this.legs = LEGS.map((l) => [b(l.hip), b(l.knee), b(l.foot)]);
    this.armBones = ['clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l'].map(b);
    this.armBones.forEach((bone, i) => this.armRest.set(boneQuat(rest.rotations, bone), i * 4));
    this.bones = {
      ua: b('upperarm_r'), la: b('lowerarm_r'), hand: b('hand_r'), uaL: b('upperarm_l'), laL: b('lowerarm_l'), handL: b('hand_l'),
      head: b('head'), pelvis: b('pelvis'), s1: b('spine_01'), s2: b('spine_02'), s3: b('spine_03'), root: skeleton.root,
    };
    this.newRun();
    this.soft = this.force;
    // Begun at rest after a blow, a moment over the work before the first (each person's moment their own).
    this.s = REST;
    this.pause = this.pauseLen = this.rng.range(0.6, 1.6);
  }

  private newRun(): void {
    this.left = this.rng.int(4, 9);
    this.pace = this.rng.range(0.95, 1.2);
    this.newBlow();
  }

  /** The last blow or two of a run are often light finishing taps, the body quieter in them. */
  private newBlow(): void {
    this.force = this.left <= 2 && this.rng.chance(0.5) ? this.rng.range(0.3, 0.45) : this.rng.range(0.85, 1);
  }

  /**
   * Steps the blows on by dt and says which frame of the chop loop (`frames` long) plays: the clip's own body motion
   * (legs, hips, trunk) kept in time with the hand, its parts stretched to the reference's timing (`CHOP_KEYS`); `rest`
   * the frame just after a blow (held while pausing) and `k` how much of the blow is played over it (a tap: little).
   */
  drive(dt: number, frames: number): { at: number; rest: number; k: number } {
    this.beat(dt);
    const scale = frames / CHOP_FRAMES, rest = refAt(CHOP_KEYS, REST) * scale;
    return { at: (refAt(CHOP_KEYS, this.s) * scale) % frames, rest, k: this.soft };
  }

  /** Steps the blows on by dt. */
  private beat(dt: number): void {
    this.dt = dt;
    this.soft += clamp(this.force - this.soft, -dt / 0.25, dt / 0.25);
    if (this.pause > 0) { this.pause -= dt; return; }
    let t = dt / this.pace;
    while (t > 0) {
      // After the run's last blow, up off the work to the rest after a blow, and the pause there.
      const end = this.ending ? REST : Math.floor(this.s) + 1;
      const part = Math.min(3, Math.floor(this.s)), d = REF.durations[part], rest = (Math.min(end, part + 1) - this.s) * d;
      if (t < rest) { this.s += t / d; break; }
      t -= rest; this.s = Math.min(end, part + 1);
      if (this.ending && this.s >= REST) { this.ending = false; this.newRun(); this.pause = this.pauseLen = this.rng.range(1.2, 3); return; }
      if (this.s >= 4) {
        this.s = 0; this.strikes++;
        if (--this.left <= 0) { this.ending = true; continue; }
        // Each blow a little unlike the last.
        this.pace = clamp(this.pace * this.rng.range(0.95, 1.05), 0.95, 1.25);
        this.newBlow();
      }
    }
  }

  /**
   * Steps by dt and puts the blow on `pose` (model frame, scaled by `size`), at `k` (0..1) while the work fades in or
   * out. `work`: the middle of the anvil's face (model frame), or null (the reference's path as it is). `legs` (0..1): how
   * much the legs stand in the stance (none once the body walks off, though the arms are still letting go); `hips`: how
   * much the hips are put down and over the feet (let go of a little later, so the knees straighten rather than snap).
   */
  apply(pose: Pose, turner: PoseTurner, size: number, k: number, work: ArrayLike<number> | null, legs = k, hips = legs): void {
    if (k <= 0) return;
    const B = this.bones, f = this.soft, s = this.s, t = turner;
    // A curve of the reference now: a tap goes only part of the way from the rest after a blow.
    const at = (c: readonly number[]) => lerp(refAt(c, REST), refAt(c, s), f);
    t.fk(pose);
    // The trunk: the chop's own bend into the blow (34 deg from its top to the blow) brought to the reference's (8 deg)
    // widened by half for a heavy blow (TRUNK), and turned into the blow.
    // The lean is measured on the pose (hips to chest, as the chop's at rest is) and turned at the lowest of the spine.
    const want = refAt(this.chopLean, REST) + (at(REF.lean) - refAt(REF.lean, REST)) * TRUNK;
    const wp0 = t.wp, now = (Math.atan2(wp0[B.s3 * 3 + 2] - wp0[B.pelvis * 3 + 2], wp0[B.s3 * 3 + 1] - wp0[B.pelvis * 3 + 1]) * 180) / Math.PI;
    t.turn(pose, B.s1, 1, 0, 0, (((want - now) * Math.PI) / 180) * k);
    const into = (at(REF.lean) - 19) / 4;
    for (const sp of [B.s1, B.s2, B.s3]) t.turn(pose, sp, 0, 1, 0, ((TWIST * into) / 3) * k);
    // The hips down and forward with the knees' bend and the weight going onto the front foot.
    const leg = 0.9 * size, knee = (((at(REF.kneeFront) + at(REF.kneeBack)) / 2) * Math.PI) / 180;
    const down = leg * (1 - Math.cos(knee / 2)), fwd = (at(REF.hipF) - REF.hipF[4]) * leg;
    // The feet where they stand at rest (the chop shuffles them about its swing; the smith's stay put).
    this.restFeet(pose, t, size, legs);
    // The hips kept over the feet where they are at rest (the chop lunges into its blow), and moved as the reference's.
    const hp = t.wp, pel = B.pelvis * 3;
    this.moveHips(pose, t, (this.restHip[0] * size - hp[pel]) * hips, -down * hips, (this.restHip[1] * size + fwd - this.back - hp[pel + 2]) * hips);
    // Never on straight legs (the chop stretches up at the top of its swing): a straight knee has no side to bend to.
    this.moveHips(pose, t, 0, -this.softKnees(t.wp) * hips, 0);
    t.fk(pose);
    // The right arm too: from its turns at rest, so the solve below swings it the shortest way to each place and the
    // forearm never spins about itself.
    this.restArm(pose, 0, k);
    t.fk(pose);
    const wp = t.wp, q = this.q, v = this.v;
    const sh = B.ua * 3, full = dist(wp, B.ua, B.la) + dist(wp, B.la, B.hand), arm = 0.98 * full;
    // The hammer's turn: the haft from level at the blow to upright at the top, the wrist cocking back as it rises and
    // snapping last on the way down; the face square to the swing.
    const lift = clamp((at(REF.handU) - REF.handU[0]) / (REF.handU[10] - REF.handU[0]), 0, 1);
    const cock = clamp((at(REF.wrist) - 20) / 37, 0, 1);
    const phi = HAFT_TOP * clamp(0.55 * lift + 0.45 * cock, 0, 1);
    const G = q.subarray(0, 4), H = q.subarray(4, 8), T = q.subarray(8, 12);
    gripTurn([0, Math.sin(phi), Math.cos(phi)], [0, Math.cos(phi), -Math.sin(phi)], G);
    qAxisAngle(1, 0, 0, -GRIP_TURN, T, 0);
    qMul(G, 0, T, 0, H, 0);
    const face = v.subarray(0, 3), ga = v.subarray(3, 6);
    qRotate(G, 0, FACE_IN_GRIP, 0, face, 0);
    qRotate(H, 0, GRIP_AT, 0, ga, 0);
    const low = 1 - smoothstep(0.05, 0.75, lift), target = [0, 0, 0];
    // The hand on the reference's path from the shoulder; low in the swing, moved so that the face lands on the work
    // (where the face is on it with the haft level, against where the reference has the hand at the blow).
    const onPath = (): void => {
      target[0] = wp[sh] - 0.02 * size; target[1] = wp[sh + 1] + at(REF.handU) * arm; target[2] = wp[sh + 2] + at(REF.handF) * arm;
      if (!work) return;
      const land = [lerp(wp[sh], work[0], STRIKE_IN) - face[0] - ga[0], work[1] + WORK_TOP - face[1] - ga[1], work[2] - face[2] - ga[2]];
      const ref = [wp[sh] - 0.02 * size, wp[sh + 1] + REF.handU[0] * arm, wp[sh + 2] + REF.handF[0] * arm];
      for (let i = 0; i < 3; i++) target[i] += (land[i] - ref[i]) * low;
    };
    onPath();
    if (work) {
      // Down to the work: where the arm would have to straighten to reach it, the knees bend further and the hips go
      // down (a smith bends into the blow; the arm all but straight as the blow lands).
      const dx = target[0] - wp[sh], dy = target[1] - wp[sh + 1], dz = target[2] - wp[sh + 2], d = Math.hypot(dx, dy, dz);
      const over = d - BLOW_REACH * full;
      if (over > 0) {
        const drop = Math.min(over / Math.max(0.5, -dy / d), MAX_DROP * size) * low;
        this.moveHips(pose, t, 0, -drop * hips, 0);
        onPath();
      }
      // Near enough to strike with the elbow bent: the hips stand back off the work a little (the trunk leaning
      // further over it), so the arm comes nearly straight onto it, as a blow does. Found blow by blow and eased
      // (`back`, used over the whole blow), never moved within one.
      if (low > 0.95 && dz > 0) {
        const step = clamp(-over / Math.max(0.4, dz / d), -this.dt * 0.15, this.dt * 0.15);
        this.back = clamp(this.back + step, 0, MAX_BACK * size);
      }
      // Never through the anvil: the face kept on or over its face.
      const under = work[1] + WORK_TOP - (target[1] + ga[1] + face[1]);
      if (under > 0) target[1] += under;
    }
    this.clearHead(target, H, wp, size);
    clampReach(target, wp, sh, arm);
    // The elbow the way the reference has it: from the line between shoulder and hand towards the reference's elbow.
    const pole = [-0.45, at(REF.elbU) - at(REF.handU) / 2, at(REF.elbF) - at(REF.handF) / 2];
    this.reachFaded(pose, t, B.ua, B.la, B.hand, target, pole, H, k);
    // The left hand holds the work in the tongs, flat on the face under where the blows land, the reins coming back
    // to the hand at the anvil's near left; between runs the work is lifted a little and turned over.
    if (work) {
      // The left arm from where the chop has it at rest over the work, not up over the head with the axe (it is
      // two-handed): solved from a raised arm the forearm would spin round.
      this.restArm(pose, 4, k);
      t.fk(pose);
      const armL = (dist(wp, B.uaL, B.laL) + dist(wp, B.laL, B.handL)) * 0.98, shL = B.uaL * 3;
      const turnOver = this.pause > 0 ? Math.sin(Math.PI * clamp(1 - this.pause / this.pauseLen, 0, 1)) : 0;
      const d = TONGS_WAY, mid = TONGS_WORK;
      const strikeX = lerp(wp[sh], work[0], STRIKE_IN);
      const roll = (Math.PI / 2) * turnOver, up = [Math.sin(roll) * 0.86, Math.cos(roll), Math.sin(roll) * 0.5];
      const HL = q.subarray(24, 28);
      const hold = tongsHold([strikeX, work[1] + WORK_TOP / 2 + 0.05 * turnOver, work[2]], d, up, HL, mid);
      clampReach(hold, wp, shL, armL);
      this.reachFaded(pose, t, B.uaL, B.laL, B.handL, hold, ELBOW_L, HL, k);
    }
  }

  /**
   * The arm a → b → c reached to `target` (elbow towards `pole`) and the hand turned `hand` (model frame), faded in by
   * `k` from the clip's own arm (each joint's turn blended, so the elbow never jumps to the solve's side at once).
   */
  private reachFaded(pose: Pose, t: PoseTurner, a: number, b: number, c: number, target: number[], pole: number[], hand: Float64Array, k: number): void {
    reachFaded(pose, t, a, b, c, target, pole, hand, k, this.was);
  }

  private readonly was = new Float64Array(12);

  /** An arm's turns (from `from`: 0 the right, 4 the left) brought to the chop's at rest, by `k`. */
  private restArm(pose: Pose, from: number, k: number): void {
    for (let i = from; i < from + 4; i++) { const o = this.armBones[i] * 4; qNlerp(pose.rotations, o, this.armRest, i * 4, k, pose.rotations, o); }
  }

  /**
   * The hips (the skeleton's root, placed in its parent's frame) moved by (x, y, z) in the model frame, the feet kept
   * where they were (the knees bend: the foot lock holds a foot at the height the pose has it over the ground).
   */
  private moveHips(pose: Pose, t: PoseTurner, x: number, y: number, z: number): void {
    const feet = this.feet;
    this.legs.forEach((l, i) => feet.set(t.wp.subarray(l[2] * 3, l[2] * 3 + 3), i * 3));
    t.moveRoot(pose, x, y, z);
    this.legs.forEach((l, i) => t.reach(pose, l[0], l[1], l[2], feet.subarray(i * 3, i * 3 + 3), KNEE));
  }

  /** How far the hips must come down (m) for both knees to be bent at least SOFT_KNEE (`wp` the pose's positions). */
  private softKnees(wp: Float64Array): number {
    let need = 0;
    for (const [h, kn, f] of this.legs) {
      const a = dist(wp, h, kn), c = dist(wp, kn, f), d = dist(wp, h, f), most = Math.sqrt(a * a + c * c + 2 * a * c * Math.cos(SOFT_KNEE));
      const dy = wp[h * 3 + 1] - wp[f * 3 + 1];
      if (d > most && dy > 0.1) need = Math.max(need, ((d - most) * d) / dy);
    }
    return need;
  }

  /** The legs reached to the feet's places and turns at rest (model frame at the database's size; by `k`). */
  private restFeet(pose: Pose, t: PoseTurner, size: number, k: number): void {
    const at = this.feet, q = this.q.subarray(28, 32);
    this.legs.forEach(([h, kn, f], i) => {
      for (let j = 0; j < 3; j++) at[j] = lerp(t.wp[f * 3 + j], this.feetRest[i * 3 + j] * size, k);
      // From the stance's own legs (the chop's turn and roll about under it as it swings).
      qNlerp(pose.rotations, h * 4, this.legRest, i * 8, k, pose.rotations, h * 4);
      qNlerp(pose.rotations, kn * 4, this.legRest, i * 8 + 4, k, pose.rotations, kn * 4);
      t.fk(pose);
      t.reach(pose, h, kn, f, at.subarray(0, 3), KNEE);
      qNlerp(t.wr, f * 4, this.feetTurn, i * 4, k, q, 0);
      qInvMul(t.wr, kn * 4, q, 0, pose.rotations, f * 4);
      t.fk(pose);
    });
  }

  private readonly feetRest = new Float64Array(6);
  /** The thighs' and shins' turns at rest (left, right). */
  private readonly legRest = new Float64Array(16);
  private readonly feetTurn = new Float64Array(8);
  private readonly feet = new Float64Array(6);
  private readonly legs: number[][];

  /** The hand moved forward until the hammer's head (the hand turned `H`) is HEAD_ROOM from the middle of the head. */
  private clearHead(target: number[], H: Float64Array, wp: Float64Array, size: number): void {
    const head = this.v.subarray(6, 9), g = this.v.subarray(9, 12), hd = this.bones.head * 3;
    const T = this.q.subarray(20, 24), G = this.q.subarray(24, 28);
    qAxisAngle(1, 0, 0, GRIP_TURN, T, 0);
    qMul(H, 0, T, 0, G, 0);
    qRotate(G, 0, HEAD_IN_GRIP, 0, head, 0);
    qRotate(H, 0, GRIP_AT, 0, g, 0);
    for (let i = 0; i < 4; i++) {
      const dx = target[0] + head[0] + g[0] - wp[hd], dy = target[1] + head[1] + g[1] - wp[hd + 1] - SKULL * size, dz = target[2] + head[2] + g[2] - wp[hd + 2];
      const d = Math.hypot(dx, dy, dz);
      if (d >= HEAD_ROOM + 0.02) return;
      target[2] += HEAD_ROOM + 0.03 - d;
    }
  }
}

/**
 * The arm a → b → c reached to `target` (elbow towards `pole`) and the hand turned `hand` (model frame), faded in by
 * `k` from the pose's own arm (each joint's turn blended, so the elbow never jumps to the solve's side at once). `was`:
 * 12 numbers of scratch.
 */
export function reachFaded(pose: Pose, t: PoseTurner, a: number, b: number, c: number, target: ArrayLike<number>, pole: ArrayLike<number>, hand: ArrayLike<number>, k: number, was: Float64Array): void {
  const r = pose.rotations;
  was.set(r.subarray(a * 4, a * 4 + 4), 0); was.set(r.subarray(b * 4, b * 4 + 4), 4); was.set(r.subarray(c * 4, c * 4 + 4), 8);
  t.reach(pose, a, b, c, target, pole);
  qInvMul(t.wr, b * 4, hand as Float64Array, 0, r, c * 4);
  if (k < 1) {
    qNlerp(was, 0, r, a * 4, k, r, a * 4);
    qNlerp(was, 4, r, b * 4, k, r, b * 4);
    qNlerp(was, 8, r, c * 4, k, r, c * 4);
  }
  t.fk(pose);
}

/**
 * The left hand holding the tongs with the work in their jaws at `work` (model frame): the tongs pointing along `d`
 * from the hand (unit), their jaws' face towards `up`, the work `mid` (m) along them. Sets `hand` (the hand's turn,
 * model frame) and gives where the hand is.
 */
export function tongsHold(work: readonly number[], d: readonly number[], up: readonly number[], hand: Float64Array, mid = TONGS_WORK): number[] {
  const g = new Float64Array(4), t = new Float64Array(4), at = [0, 0, 0];
  gripTurn(d as number[], up as number[], g);
  qAxisAngle(1, 0, 0, -GRIP_TURN, t, 0);
  qMul(g, 0, t, 0, hand, 0);
  qRotate(hand, 0, GRIP_AT_L, 0, at, 0);
  return [work[0] - d[0] * mid - at[0], work[1] - d[1] * mid - at[1], work[2] - d[2] * mid - at[2]];
}

/**
 * The grip's turn (model frame, into `out`) that points a held thing (+y of its grip) along `d` and its face (+z of the
 * grip) as near `face` as it goes (both unit).
 */
export function gripTurn(d: number[], face: number[], out: Float64Array): void {
  const tmp = new Float64Array(4), r = new Float64Array(4), z = [0, 0, 0];
  qFromTo([0, 1, 0], 0, d, 0, tmp, 0);
  qRotate(tmp, 0, [0, 0, 1], 0, z, 0);
  const cx = z[1] * face[2] - z[2] * face[1], cy = z[2] * face[0] - z[0] * face[2], cz = z[0] * face[1] - z[1] * face[0];
  const roll = Math.atan2(cx * d[0] + cy * d[1] + cz * d[2], z[0] * face[0] + z[1] * face[1] + z[2] * face[2]);
  qAxisAngle(d[0], d[1], d[2], roll, r, 0);
  qMul(r, 0, tmp, 0, out, 0);
}
