/**
 * Where a person looks, and the head and neck turning there over the clips: within what a neck can do (about 75°
 * either way with the chest, 35° down and 25° up), the head following the eyes a moment later on a critically damped
 * spring, a target behind them given up rather than craned after. With nothing to look at the eyes wander now and
 * then (more often for a glancing bearing), and someone looked at is held as long as the bearing's eye contact
 * allows, the eyes leaving now and then and coming back. Seeded, so the same day looks the same. Pure.
 */
import { Rng, angleDiff, clamp, smoothstep } from '@futuremagic/core';
import { type Pose, bindPose, boneIndex, qInvRotate, qRotate, springTo } from '@futuremagic/motion';
import type { Skeleton } from '@futuremagic/motion';
import { PoseTurner } from './turn';
import { toWorld } from '@futuremagic/things';

export interface Point { x: number; y: number; z: number }

/** Where the body is drawn: its place on the ground and facing (0 along +z, towards +x). */
export interface Place { x: number; y: number; z: number; yaw: number }

/** How far the head and neck turn together (rad). */
const YAW_MAX = 1.3, PITCH_DOWN = 0.6, PITCH_UP = 0.45;
/** Beyond this off the chest's facing a target is let go (behind them). */
const GIVE_UP = 1.9;
/** The head's spring (s): it follows the eyes a moment behind, an unhurried turn. */
const HEAD = 0.22;
/** The fastest the turn given the head changes (rad/s). */
const TURN_MOST = 5;
/** Shares of a turn the neck and the head take. */
const NECK = 0.4;

export class Gaze {
  private readonly rng: Rng;
  private readonly turner: PoseTurner;
  private readonly neck: number;
  private readonly head: number;
  private readonly chest: number;
  /** The head's and chest's forward in their own frames (+z of the model in the bind pose). */
  private readonly headFwd = new Float64Array(3);
  private readonly chestFwd = new Float64Array(3);
  /** Where the head looks, in the body's frame (rad), and how fast that turns. */
  private yaw = 0; private yawV = 0;
  private fresh = true;
  /** The turn given the head and neck last (rad, about the up and the side). */
  private dy = 0; private dp = 0;
  private pitch = 0; private pitchV = 0;
  private weight = 0; private weightV = 0;
  /** A glance away: where to and until when (body clock). */
  private glance: { yaw: number; pitch: number; until: number } | null = null;
  private nextGlance = 0;
  private clock = 0;
  /** Where the eyes look now (world), null: ahead. */
  readonly eyes: Point = { x: 0, y: 0, z: 0 };
  looking = false;

  constructor(skeleton: Skeleton, seed: number) {
    this.rng = new Rng(seed);
    this.turner = new PoseTurner(skeleton);
    this.neck = boneIndex(skeleton, 'neck_01');
    this.head = boneIndex(skeleton, 'head');
    this.chest = boneIndex(skeleton, 'spine_03');
    const b = bindPose(skeleton);
    this.turner.fk(b);
    const z = [0, 0, 1];
    qInvRotate(this.turner.wr, this.head * 4, z, 0, this.headFwd, 0);
    qInvRotate(this.turner.wr, this.chest * 4, z, 0, this.chestFwd, 0);
    this.nextGlance = this.rng.range(1, 4);
  }

  /**
   * Turns the head of `pose` (relative to `place`; `soles` the model height of the ground) towards `look` (world),
   * or lets it wander. `glance` and `contact` are the bearing's (0..1); `free` false keeps the head on the clip
   * (a body lying down). Returns where the eyes look (world) or null for ahead.
   */
  update(dt: number, pose: Pose, place: Place, soles: number, look: Point | null, glance: number, contact: number, free = true): Point | null {
    this.clock += dt;
    const t = this.turner, wr = t.wr, wp = t.wp;
    t.fk(pose);
    const f = [0, 0, 0], c = [0, 0, 0];
    qRotate(wr, this.head * 4, this.headFwd, 0, f, 0);
    qRotate(wr, this.chest * 4, this.chestFwd, 0, c, 0);
    const headYaw = Math.atan2(f[0], f[2]), headPitch = Math.asin(clamp(f[1], -1, 1)), chestYaw = Math.atan2(c[0], c[2]);
    // The eyes: a little above and before the head joint.
    const h = this.head * 3, ex = wp[h] + f[0] * 0.08, ey = wp[h + 1] + 0.09, ez = wp[h + 2] + f[2] * 0.08;

    // What to look at: the target, a glance away from it now and then, or a wander with none.
    let want: { yaw: number; pitch: number } | null = null;
    if (look) {
      // Into the body's frame: the world turned back by its facing.
      const [lx, lz] = toWorld(0, 0, -place.yaw, look.x - place.x, look.z - place.z), ly = look.y - place.y + soles;
      const vx = lx - ex, vy = ly - ey, vz = lz - ez, d = Math.hypot(vx, vy, vz) || 1;
      want = { yaw: Math.atan2(vx, vz), pitch: Math.asin(vy / d) };
    }
    if (this.glance && this.clock >= this.glance.until) this.glance = null;
    if (!this.glance && this.clock >= this.nextGlance) {
      // Held eyes leave less often the more eye contact the bearing has; free eyes wander more the more it glances.
      const rate = look ? 0.04 + 0.2 * (1 - contact) : 0.03 + 0.15 * glance;
      if (this.rng.float() < 0.5 || !free) this.nextGlance = this.clock + this.rng.range(0.5, 2) / rate;
      else {
        const side = this.rng.sign();
        this.glance = { yaw: chestYaw + side * this.rng.range(0.2, 0.7), pitch: this.rng.range(-0.2, 0.08), until: this.clock + this.rng.range(0.5, look ? 1.1 : 2.2) };
        this.nextGlance = this.glance.until + this.rng.range(0.5, 2) / rate;
      }
    }
    if (this.glance) want = this.glance;

    // Within the neck's reach of the chest, or let go.
    let goalW = 0, goalYaw = headYaw, goalPitch = headPitch;
    if (want && free) {
      const rel = angleDiff(chestYaw, want.yaw);
      if (Math.abs(rel) < GIVE_UP) {
        goalW = 1;
        goalYaw = chestYaw + clamp(rel, -YAW_MAX, YAW_MAX);
        goalPitch = clamp(want.pitch, -PITCH_DOWN, PITCH_UP);
      }
    }
    [this.weight, this.weightV] = springTo(this.weight, this.weightV, goalW, 0.25, dt);
    // Where the head looks (in the body's frame) turns towards the goal, or with nothing wanted back to where the clip
    // has it; the head is then held on that line against the clip's own sway, as eyes on something steady a head:
    // only the look moves the head, not the bob and turn of the walk or stance under it.
    if (this.fresh) { this.yaw = headYaw; this.pitch = headPitch; this.yawV = this.pitchV = 0; this.fresh = false; }
    [this.yaw, this.yawV] = springTo(this.yaw, this.yawV, this.yaw + angleDiff(this.yaw, goalYaw), HEAD, dt);
    [this.pitch, this.pitchV] = springTo(this.pitch, this.pitchV, goalPitch, HEAD, dt);
    // (Not while the clip's head points down at the ground (gathering, bending to something): its facing has no way
    // round then, and a turn taken from it would swing the head about.)
    const w = clamp(this.weight, 0, 1) * smoothstep(0.2, 0.45, Math.hypot(f[0], f[2]));
    const held = chestYaw + clamp(angleDiff(chestYaw, this.yaw), -YAW_MAX, YAW_MAX);
    // (No quicker than a head turns of itself: where the clip's head passes near straight down its facing swings round
    // in a frame or two, and a turn held against that would whip the head about.)
    const most = TURN_MOST * dt;
    this.dy += clamp(angleDiff(headYaw, held) * w - this.dy, -most, most);
    this.dp += clamp((this.pitch - headPitch) * w - this.dp, -most, most);
    const dy = this.dy, dp = this.dp;
    if (Math.abs(dy) + Math.abs(dp) > 1e-5) {
      t.turn(pose, this.neck, 0, 1, 0, dy * NECK);
      t.turn(pose, this.head, 0, 1, 0, dy * (1 - NECK));
      // Up or down about the head's own side axis.
      qRotate(wr, this.head * 4, this.headFwd, 0, f, 0);
      const l = Math.hypot(f[0], f[2]) || 1;
      t.turn(pose, this.neck, -f[2] / l, 0, f[0] / l, dp * NECK * 0.6);
      t.turn(pose, this.head, -f[2] / l, 0, f[0] / l, dp * (1 - NECK * 0.6));
    }
    this.looking = !!want && goalW > 0;
    if (!this.looking) return null;
    // The eyes go straight to it (the head comes after): back into the world.
    if (look && !this.glance) { this.eyes.x = look.x; this.eyes.y = look.y; this.eyes.z = look.z; return this.eyes; }
    const g = this.glance!;
    [this.eyes.x, this.eyes.z] = toWorld(place.x, place.z, place.yaw, Math.sin(g.yaw) * 5, Math.cos(g.yaw) * 5);
    this.eyes.y = place.y + (ey - soles) + Math.sin(g.pitch) * 5;
    return this.eyes;
  }
}
