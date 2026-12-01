/**
 * A person's body under blows (plan 4a, @futuremagic/ragdoll): struck, it is pushed, reels, steps to catch itself and
 * steps back into its stance; knocked down, it falls with its arms up by the head; dead, it falls limp and lies where
 * it fell. Each person (the hero, the cellar's folk, the people of the towns) gets one, made at the first blow and let go once
 * the animation has had it back a while, so the unstruck cost nothing.
 *
 * Each frame: `beforeClips()` before the mixer plays (a mixer that skips frames far off would otherwise read the
 * body's pose back as the clips'), then `afterClips(dt)` once the clips have played and the person is placed.
 * The body works in the world's frame (the scene's root, which stands at minus the floating origin).
 */
import { angleDiff } from '@futuremagic/core';
import { BodyOnSkeleton } from '@futuremagic/ragdoll/three';
import type { ThreeActor } from '@actors/three';
import { Quaternion, Vector3, type Object3D, type Skeleton } from 'three/webgpu';

/**
 * How fast a plain blow (`k` 1) sets a grown person (legs of 0.8 m) moving, m/s: two steps to catch it. A smaller
 * body is set moving slower, as the root of its size (its steps are shorter and quicker), so a blow reads alike on
 * the small and the tall; a crit's harder push is held to `MAX_K` (the body is kept on its feet).
 */
export const BLOW_SPEED = 0.85;
const GROWN_LEG = 0.8, MAX_K = 1.3;
/** Seconds the animation has had the body back before it is let go. */
const FORGET = 2;

const AT = new Vector3();
/** A move of the feet in one frame further than this (m) is a jump elsewhere, not a step. */
const JUMP = 1;
/** Walked this far (m) or turned this much (radians) since the blow, a reeling body is handed back to the clips. */
const WANDER = 0.35, TURN = 0.6;
const TURNED = new Quaternion(), FACING = new Vector3();

/** The scene's root above `o` (the world's frame), or null while `o` is not in a scene. */
function rootOf(o: Object3D): Object3D | null {
  let r = o.parent;
  if (!r) return null;
  while (r.parent) r = r.parent;
  return r;
}

export class StruckBody {
  private body: BodyOnSkeleton | null = null;
  private skeleton: Skeleton | undefined;
  private frame: Object3D | null = null;
  private calm = 0;
  /** Where the feet were last frame (in the world's frame). */
  private readonly feetAt = new Vector3();
  /** Where they stood and which way they faced at the last blow. */
  private readonly struckAt = new Vector3();
  private struckYaw = 0;
  /** A skeleton the body could not be made from. */
  private unfit: Skeleton | undefined;

  /** `actor`: the person's body as drawn; `feet`: what is placed at their feet (its y is the ground they stand on). */
  constructor(private readonly actor: () => ThreeActor | null, private readonly feet: Object3D) {}

  /** The physics has the body (some or all of it) now. */
  get active(): boolean { return !!this.body && this.body.body.weight > 0; }
  /** Lying where they fell. */
  get down(): boolean { const m = this.body?.body.mode; return m === 'down' || m === 'fall'; }

  /** Before the clips play this frame. */
  beforeClips(): void { this.body?.unwrite(); }

  /** After the clips have played and the person is placed: the body's pose written over the clips', blended. */
  afterClips(dt: number): void {
    const b = this.body;
    if (!b) return;
    const a = this.actor();
    // Dressed anew (a new skeleton): the old body no longer fits.
    if (!a || a.skeleton !== this.skeleton) { this.body = null; return; }
    // Moved elsewhere at once (a teleport, a cut): the body lets go there, not dragged from where it was.
    this.frame!.worldToLocal(this.feet.getWorldPosition(AT));
    const jumped = this.feetAt.distanceToSquared(AT) > JUMP * JUMP;
    this.feetAt.copy(AT);
    if (jumped) b.body.release();
    // Walked on or turned away since the blow (the rules move them on): the body goes with the clips again.
    if (b.body.mode === 'reel' && (this.struckAt.distanceTo(AT) > WANDER || Math.abs(angleDiff(this.struckYaw, this.facing())) > TURN)) b.body.settle();
    b.pose(dt);
    b.update(dt, this.ground());
    b.write();
    this.calm = b.body.mode === 'still' ? this.calm + dt : 0;
    if (this.calm > FORGET) this.body = null;
  }

  /**
   * Struck: pushed along (dx, dz) (away from the blow, in the world), `k` how hard (1 a plain blow). `keepFeet`: the
   * rules keep them standing (they reel and catch themselves, but do not go down from it).
   */
  blow(dx: number, dz: number, k = 1, keepFeet = true): void {
    const l = Math.hypot(dx, dz);
    if (!(l > 1e-6) || !(k > 0)) return;
    const b = this.make();
    if (!b) return;
    const t = b.body.template;
    const s = (BLOW_SPEED * Math.min(k, MAX_K) * Math.sqrt(t.leg / GROWN_LEG) * t.mass) / l;
    this.frame!.worldToLocal(this.feet.getWorldPosition(this.struckAt));
    this.struckYaw = this.facing();
    b.body.hit('chest', [dx * s, 0, dz * s], undefined, { keepFeet });
  }

  /** Falls where they stand: knocked down (guarding the head) or dead (limp). */
  fall(dead: boolean): void { this.make()?.body.fall(dead); }

  /** Up again from where they lay, over `secs` (a getting-up clip plays meanwhile). */
  rise(secs = 1): void { this.body?.body.rise(secs); }

  /** The animation's again at once (taken elsewhere, a cut). */
  letGo(): void { this.body?.body.release(); }

  /** Which way the person faces (about the up axis). */
  private facing(): number {
    this.feet.getWorldQuaternion(TURNED);
    return FACING.set(0, 0, 1).applyQuaternion(TURNED), Math.atan2(FACING.x, FACING.z);
  }

  private ground(): number {
    const f = this.frame!;
    this.feet.getWorldPosition(AT);
    return f.worldToLocal(AT).y;
  }

  private make(): BodyOnSkeleton | null {
    if (this.body) return this.body;
    const a = this.actor(), frame = rootOf(this.feet);
    const mesh = a ? a.meshes.values().next().value : undefined;
    if (!a || !frame || !mesh?.skeleton) return null;
    if (this.unfit === a.skeleton) return null;
    this.frame = frame;
    this.skeleton = a.skeleton;
    let b: BodyOnSkeleton;
    // A skeleton without a person's bones (none such is drawn yet) keeps its clips alone.
    try { b = new BodyOnSkeleton(mesh, frame); } catch { this.unfit = a.skeleton; return null; }
    b.pose(1 / 60);
    frame.worldToLocal(this.feet.getWorldPosition(this.feetAt));
    this.calm = 0;
    return (this.body = b);
  }
}
