/**
 * A smith's own motion capture at the anvil (the forge clips: tools/packs/forge.mjs, acts.ts `captured`) fitted to
 * the anvil he works at. The capture's smith worked at his own anvil, a little higher and further off than any in the
 * land: the body stands back off the spot so that his blows land where the work lies on the face (`stance`), his hips
 * come down for the height, and each blow's own landing is brought onto the work by the right arm (the hand keeps the
 * capture's turn, so the face meets the work as it did there). The left hand stays where the capture holds the tongs,
 * turned so that their jaws hold the work under the blows. Counts the blows as they land (for checks; a sound, a spark).
 * Pure.
 */
import { clamp } from '@futuremagic/core';
import { type Database, type Pose, type Skeleton, boneIndex, createPose, forward, qNlerp, samplePose } from '@futuremagic/motion';
import { clampReach, dist } from './arm';
import { type ClipMarks, clipRange } from './database';
import { WORK_TOP, hammerHead, reachFaded, tongsHold } from './strike';
import type { PoseTurner } from './turn';

/** How far a blow may land from the middle of the anvil's face across it, short of it and past it (m): the capture's
 * own spread across, and past as far as the arm reaches all but straight. */
const ACROSS = 0.12, ALONG = 0.02, REACH = 0.08;
/** Half the anvil's face across and along (m, homes.ts: 0.8 by 0.4) with a margin: over it the hammer never goes lower than the work. */
const FACE_W = 0.45, FACE_D = 0.25;
/** The share of the height the capture's blows land too high that the hips come down (the knees bend), and at most (m). */
const DROP = 0.5, MAX_DROP = 0.06;
/** The longest a pause between blows is (s) still counted as part of a run of them. */
const RUN = 1.6;
/** How far the hand is from the shoulder as a blow lands (times the arm's length: the elbow all but straight), and the
 * furthest the body stands back for it (m). */
const STRAIGHT = 0.99, MAX_BACK = 0.12, BACK_SHARE = 0.6;
/** The fastest the right arm's joints turn (rad/s; the capture's own blows reach about 17). */
const ARM_RATE = 20;
/** A straight right arm's elbow's way (m: out, down and back), added to the bent arm's own. */
const STRAIGHT_ELBOW = [-0.012, -0.008, -0.02];

export class Forged {
  /** Blows that have landed so far. */
  strikes = 0;
  /** Pausing between runs of blows (the next is more than RUN off). */
  resting = false;
  /** Each blow's frame in the loop and where its face lands (the body's model frame, at its size, standing on its place). */
  private readonly faces: number[][];
  private readonly blows: readonly number[];
  private readonly start: number;
  private readonly frames: number;
  private readonly b: Record<'ua' | 'la' | 'hand' | 'uaL' | 'laL' | 'handL', number>;
  private readonly hand = new Float64Array(4);
  private readonly face = [0, 0, 0];
  private readonly was = new Float64Array(12);
  private last = -1;
  /** The right arm's turns last step (local: upper arm, forearm, hand), while fitting. */
  private readonly armWas = new Float64Array(12);
  private armKept = false;
  /** The arm's shift (m, model frame): each blow's onto the work, eased between them; held through the way out. */
  private readonly shift = [0, 0, 0];
  /** Each blow's shoulder and hand as it lands (model frame), and the arm's length. */
  private readonly arms: { shoulder: number[]; hand: number[]; length: number }[] = [];
  /** Where the left hand holds the tongs as the blows land (model frame, on average). */
  private readonly holdL: number[];

  /** `clip`: the loop of blows in `db` and its `marks`; `skeleton`: the person's, `size` theirs against the database's. */
  constructor(skeleton: Skeleton, db: Database, clip: string, marks: ClipMarks, private readonly size: number) {
    const r = clipRange(db, clip), n = skeleton.names.length;
    this.start = r.start; this.frames = r.end - r.start;
    this.blows = marks.blows.filter((f) => f < this.frames);
    const bone = (x: string) => boneIndex(skeleton, x);
    this.b = { ua: bone('upperarm_r'), la: bone('lowerarm_r'), hand: bone('hand_r'), uaL: bone('upperarm_l'), laL: bone('lowerarm_l'), handL: bone('hand_l') };
    const pose = createPose(skeleton), wr = new Float64Array(n * 4), wp = new Float64Array(n * 3);
    this.holdL = [0, 0, 0];
    this.faces = this.blows.map((f) => {
      samplePose(db, r.start + f, 0, pose);
      for (let i = 0; i < 3; i++) pose.root[i] *= size;
      forward(skeleton, pose.rotations, 0, pose.root, 0, wr, wp);
      for (let i = 0; i < 3; i++) this.holdL[i] += wp[this.b.handL * 3 + i] / this.blows.length;
      const head = (x: number) => [wp[x * 3], wp[x * 3 + 1], wp[x * 3 + 2]];
      this.arms.push({ shoulder: head(this.b.ua), hand: head(this.b.hand), length: dist(wp, this.b.ua, this.b.la) + dist(wp, this.b.la, this.b.hand) });
      return hammerHead(wr, wp, this.b.hand, [0, 0, 0], true);
    });
  }

  /** Where the blows land on average (model frame: x across, y up from the soles' model height, z ahead of the place). */
  get landing(): number[] {
    const m = [0, 0, 0];
    for (const f of this.faces) for (let i = 0; i < 3; i++) m[i] += f[i] / Math.max(1, this.faces.length);
    return m;
  }

  /**
   * Where to stand for the blows to land on `work` (world; `at`: the spot before it, facing it, on the floor): back along
   * the way from the spot to the work so that the blows land as far ahead as the work is, and further back by as much
   * as brings the arm all but straight as they land on it (a smith's blow lands on a straight arm: the capture's smith
   * bends his elbow over his higher anvil). `soles`: the model height of the body's soles.
   */
  stance(at: { readonly x: number; readonly y: number; readonly z: number }, work: { readonly x: number; readonly y: number; readonly z: number }, soles: number): { x: number; z: number } {
    const dx = work.x - at.x, dz = work.z - at.z, d = Math.hypot(dx, dz) || 1, land = this.landing;
    const top = work.y - at.y + soles + WORK_TOP, drop = this.drop(top, 1);
    // How much further each blow's hand goes forward for it to be STRAIGHT times the arm's length from the shoulder as it lands (the hand as far down
    // as its face is over the work, the shoulder down with the hips).
    // (What most blows need, BACK_SHARE of them: one already straight lands a little short, still on the face.)
    const needs = this.arms.map((a, i) => {
      const ux = a.hand[0] - a.shoulder[0], uy = a.hand[1] + top - this.faces[i][1] - (a.shoulder[1] - drop), uz = a.hand[2] - a.shoulder[2];
      return Math.sqrt(Math.max(0, (STRAIGHT * a.length) ** 2 - ux * ux - uy * uy)) - uz;
    }).sort((a, b) => a - b);
    const back = needs[Math.min(needs.length - 1, Math.floor(needs.length * BACK_SHARE))];
    const ahead = land[2] + clamp(back, 0, MAX_BACK * this.size);
    return { x: work.x - (dx / d) * ahead, z: work.z - (dz / d) * ahead };
  }

  /** How far the hips come down (m) for the blows to land on a work whose top is `top` (model frame), at `k`. */
  private drop(top: number, k: number): number {
    return clamp((this.landing[1] - top) * DROP, 0, MAX_DROP * this.size) * k;
  }

  /** How far into the loop (frames) the next blow lands from frame `f` of it, and that blow's index. */
  private next(f: number): { i: number; gap: number } {
    for (let i = 0; i < this.blows.length; i++) if (this.blows[i] >= f) return { i, gap: this.blows[i] - f };
    return { i: 0, gap: this.blows[0] + this.frames - f };
  }

  /**
   * Puts the fit on `pose` (model frame) at `k` (0..1, fading in and out with the work): `frame`
   * the database frame playing, `part` the act's part playing (going in, the shift is the loop's first frame's; coming
   * out, the shift it left the loop with), `work` the middle of the anvil's face (model frame, its top), or null.
   */
  fit(pose: Pose, t: PoseTurner, k: number, frame: number, part: 'enter' | 'loop' | 'exit' | null, work: ArrayLike<number> | null, dt: number): void {
    if (!this.faces.length) return;
    const f = frame - this.start, inLoop = part === 'loop' && f >= 0 && f < this.frames;
    if (inLoop) {
      // A blow landed since the last step.
      if (this.last >= 0 && this.blows.some((b) => (this.last <= f ? b > this.last && b <= f : b > this.last || b <= f))) this.strikes++;
      this.last = f;
      this.resting = this.next(f).gap / 30 > RUN;
    } else { this.last = -1; this.resting = false; }
    if (k <= 0 || !work) { this.armKept = false; return; }
    const B = this.b;
    // The hips down by part of how far over the work the capture's blows land.
    const drop = this.drop(work[1] + WORK_TOP, k);
    t.fk(pose);
    if (drop > 0) t.moveRoot(pose, 0, -drop, 0);
    // The arm's shift: each blow's from where it lands to the work, eased from one blow to the next over the frames
    // between them (in the way in and out, the loop's at its seam).
    if (inLoop || part === 'enter') {
      const { i, gap } = this.next(inLoop ? f : 0), p = (i + this.blows.length - 1) % this.blows.length;
      const span = (this.blows[i] - this.blows[p] + this.frames) % this.frames || this.frames, u = 1 - gap / span;
      const a = this.onWork(p, work, drop / k), c = this.onWork(i, work, drop / k);
      for (let j = 0; j < 3; j++) this.shift[j] = a[j] + (c[j] - a[j]) * u;
    }
    // (The hand up again by as much as the hips went down.)
    const wp = t.wp, h = B.hand * 3, target = [wp[h] + this.shift[0] * k, wp[h + 1] + this.shift[1] * k + drop, wp[h + 2] + this.shift[2] * k];
    // Never through the work: the face kept on or over its top where it is over the anvil's face.
    target[1] += this.faceBelow(t, target, work);
    // The elbow where the capture has it, the hand its turn.
    const pole = elbowWay(wp, B.ua, B.la, B.hand);
    clampReach(target, wp, B.ua * 3, 0.995 * (dist(wp, B.ua, B.la) + dist(wp, B.la, B.hand)));
    this.hand.set(t.wr.subarray(B.hand * 4, B.hand * 4 + 4));
    reachFaded(pose, t, B.ua, B.la, B.hand, target, pole, this.hand, 1, this.was);
    this.armPace(pose, t, dt);
    // The tongs: from where the capture's left hand holds them to the work under the blows (lifted with the hand when
    // the capture lifts it off the anvil to look it over), the hand the length of the tongs off.
    const bar = this.landing, hl = B.handL * 3;
    bar[0] = clamp(bar[0], work[0] - ACROSS, work[0] + ACROSS); bar[1] = work[1] + WORK_TOP / 2; bar[2] = clamp(bar[2], work[2] - ALONG, work[2] + ALONG);
    bar[1] += Math.max(0, wp[hl + 1] + drop - this.holdL[1]);
    const d = [bar[0] - wp[hl], bar[1] - wp[hl + 1], bar[2] - wp[hl + 2]], dl = Math.hypot(d[0], d[1], d[2]) || 1;
    for (let j = 0; j < 3; j++) d[j] /= dl;
    const hold = tongsHold(bar, d, [0, 1, 0], this.hand);
    const poleL = elbowWay(wp, B.uaL, B.laL, B.handL, -1);
    clampReach(hold, wp, B.uaL * 3, 0.98 * (dist(wp, B.uaL, B.laL) + dist(wp, B.laL, B.handL)));
    reachFaded(pose, t, B.uaL, B.laL, B.handL, hold, poleL, this.hand, k, this.was);
  }

  /**
   * After the feet (the foot lock takes the hips down a little where a leg would not reach): the hammer's face lifted
   * back onto the work's top wherever it went under it over the anvil's face. Pure pose work, model frame.
   */
  keepOver(pose: Pose, t: PoseTurner, work: ArrayLike<number> | null): void {
    if (!work || !this.faces.length) return;
    const B = this.b, h = B.hand * 3;
    t.fk(pose);
    const wp = t.wp, target = [wp[h], wp[h + 1], wp[h + 2]], up = this.faceBelow(t, target, work);
    if (up <= 1e-4) return;
    target[1] += up;
    const pole = elbowWay(wp, B.ua, B.la, B.hand);
    clampReach(target, wp, B.ua * 3, 0.995 * (dist(wp, B.ua, B.la) + dist(wp, B.la, B.hand)));
    this.hand.set(t.wr.subarray(B.hand * 4, B.hand * 4 + 4));
    reachFaded(pose, t, B.ua, B.la, B.hand, target, pole, this.hand, 1, this.was);
  }

  /**
   * The right arm's joints turned no faster than ARM_RATE from where they were last step: an arm brought all but
   * straight onto the work would otherwise bend again with a snap as the blow pulls the hand in, and the wrist, keeping
   * the hand's turn, with it.
   */
  private armPace(pose: Pose, t: PoseTurner, dt: number): void {
    const r = pose.rotations, was = this.armWas, bones = [this.b.ua, this.b.la, this.b.hand];
    for (let i = 0; i < 3; i++) {
      const o = bones[i] * 4;
      if (this.armKept && dt > 0) {
        const d = Math.abs(r[o] * was[i * 4] + r[o + 1] * was[i * 4 + 1] + r[o + 2] * was[i * 4 + 2] + r[o + 3] * was[i * 4 + 3]);
        const a = 2 * Math.acos(Math.min(1, d)), most = ARM_RATE * dt;
        if (a > most) qNlerp(was, i * 4, r, o, most / a, r, o);
      }
      was.set(r.subarray(o, o + 4), i * 4);
    }
    this.armKept = true;
    t.fk(pose);
  }

  /** How far (m) the hammer's face is under the work's top with the hand at `target` (its turn kept), over the anvil's face. */
  private faceBelow(t: PoseTurner, target: readonly number[], work: ArrayLike<number>): number {
    const wp = t.wp, h = this.b.hand * 3, face = hammerHead(t.wr, wp, this.b.hand, this.face, true);
    const fx = face[0] + target[0] - wp[h], fy = face[1] + target[1] - wp[h + 1], fz = face[2] + target[2] - wp[h + 2];
    return Math.abs(fx - work[0]) < FACE_W && Math.abs(fz - work[2]) < FACE_D ? Math.max(0, work[1] + WORK_TOP - fy) : 0;
  }

  /**
   * Blow `i`'s shift onto the work (m): its face from where it lands to the work's top, within the face's spread
   * across; along it, as far on (up to REACH past the middle) as brings the arm all but straight (`drop`: how far the
   * hips, and with them the shoulder, are down).
   */
  private onWork(i: number, work: ArrayLike<number>, drop: number): number[] {
    const f = this.faces[i], a = this.arms[i];
    const dx = clamp(f[0], work[0] - ACROSS, work[0] + ACROSS) - f[0], dy = work[1] + WORK_TOP - f[1];
    const ux = a.hand[0] + dx - a.shoulder[0], uy = a.hand[1] + dy - (a.shoulder[1] - drop);
    const straight = Math.sqrt(Math.max(0, (STRAIGHT * a.length) ** 2 - ux * ux - uy * uy)) - (a.hand[2] - a.shoulder[2]);
    return [dx, dy, clamp(Math.max(work[2] - ALONG - f[2], straight), work[2] - ALONG - f[2], work[2] + REACH - f[2])];
  }
}

/**
 * Which way the elbow of the arm a → b → c points (from the line between shoulder and hand), with a little of the way a
 * straight arm's bends (out, down and back; `side` 1 the right arm, -1 the left) so that it keeps its way as the arm
 * straightens and the line runs through the elbow.
 */
function elbowWay(wp: Float64Array, a: number, b: number, c: number, side = 1): number[] {
  return [0, 1, 2].map((i) => wp[b * 3 + i] - (wp[a * 3 + i] + wp[c * 3 + i]) / 2 + STRAIGHT_ELBOW[i] * (i === 0 ? side : 1));
}
