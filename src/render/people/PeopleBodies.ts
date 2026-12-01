/**
 * The land's people drawn (plan step 2f): each an Actors character in their own look (src/setting/classic/looks.ts),
 * posed every frame by their body (src/people/body: motion matching over the people's motion database, activities at
 * their spots, feet held where they stand, eyes and head on what they look at, a hammer in hand at the anvil, and
 * lying on it, with the tongs, when not).
 *
 * The game says where a person is and what they do (`frame`); this draws it. Everything heavy happens off the
 * render path: the motion database is built in a worker (src/workers/motion.worker.ts), characters load in Actors'
 * worker behind one shared pack, and each is compiled before it is shown. Until then `frame` draws nothing for them.
 */
import { Group, Matrix4, Quaternion, Vector3, type Object3D, type WebGPURenderer } from 'three/webgpu';
import { deriveSeed, smoothstep } from '@futuremagic/core';
import { createPose as actorsPose, type Pose as ActorsPose } from '@actors/core';
import { Character } from '@actors/generator';
import { nodeMaterials } from '@actors/three/webgpu';
import { cpuSearch } from '@futuremagic/motion';
import type { Stage } from '@futuremagic/stage';
import { createMotionPool } from '../../workers/pool';
import { type BodyState, type FittedLike, type Point, type Posture, type SharedMotion, type ToolRest, PersonBody, actOf, bodyRig, toFullPose, toolsAt } from '../../people/body';
import { looks, type PersonLook } from '../../setting/classic/looks';
import { buildArm } from '../hero/arms';
import { GRIPS, grip } from '../hero/grips';
import { HUMAN_PACK, castShadows, packLead, preparePeople } from '../hero/play';
import { mover } from '../moverShadow';
import { ORIGIN } from '../origin';
import { lookPatch } from './looks';

/** The pack's folder (the motion worker reads its clips). */
const PACK_DIR = HUMAN_PACK.replace(/manifest\.json$/, '');

/** What the game tells a body each frame (src/app/residents.ts sends it; postures and ids as plain strings). */
export type PeopleState = Omit<BodyState, 'act'> & {
  readonly act?: { readonly id: string; readonly posture: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly surface?: number; readonly work?: { readonly x: number; readonly y: number; readonly z: number } } | null;
};

interface Shown {
  readonly ch: Character;
  readonly place: Group;
  readonly body: PersonBody;
  readonly full: ActorsPose;
  readonly hammer: Object3D;
  readonly tongs: Object3D;
  holding: boolean;
  holdingLeft: boolean;
  readonly eye: Vector3;
  /** The anvil or forge whose tools are in hand (its key in `anvils`), while they are. */
  anvil: string | null;
}

/** An anvil's hammer and tongs lying on it, or a forge's tongs (drawn while nobody has them in hand). */
interface AnvilTools { readonly hammer: Object3D | null; readonly tongs: Object3D }

/** An anvil's key: where the work on it is, to the centimetre. */
const anvilKey = (w: Point): string => `${Math.round(w.x * 100)},${Math.round(w.z * 100)}`;

const basis = new Matrix4();
/** Lays `o` as `rest` says (world; the group's frame). */
function lay(o: Object3D, rest: ToolRest): void {
  basis.makeBasis(new Vector3(...rest.x), new Vector3(...rest.y), new Vector3(...rest.z));
  o.quaternion.setFromRotationMatrix(basis);
  o.position.set(rest.grip.x, rest.grip.y, rest.grip.z);
  // (Building meshes do not update their own matrix.)
  o.updateMatrix();
}

/** How far into the hand's reach to it a tool in hand is turned the way it lies on the anvil (the rest of the way it is only moved). */
const LAID_FLAT = 0.35;
const held = new Matrix4(), lying = new Matrix4(), inv = new Matrix4();
const pA = new Vector3(), pB = new Vector3(), qA = new Quaternion(), qB = new Quaternion(), sA = new Vector3(), sB = new Vector3();
/**
 * A tool in hand (`tool` on `bone` in its grip, `hand`) laid by `k` towards where it lies on the anvil (`rest`, the
 * group's frame): all of the way as the hand takes it up or lays it down, so it goes into the hand from there and back
 * onto the anvil from the hand, never through it.
 */
function layFromHand(tool: Object3D, bone: Object3D, hand: 'hand_r' | 'hand_l', rest: ToolRest, group: Object3D, k: number): void {
  tool.position.copy(GRIPS[hand].at);
  tool.quaternion.copy(GRIPS[hand].turn);
  tool.updateMatrix();
  if (k <= 0) return;
  bone.updateWorldMatrix(true, false);
  group.updateWorldMatrix(true, false);
  held.multiplyMatrices(bone.matrixWorld, tool.matrix).decompose(pA, qA, sA);
  basis.makeBasis(new Vector3(...rest.x), new Vector3(...rest.y), new Vector3(...rest.z)).setPosition(rest.grip.x, rest.grip.y, rest.grip.z);
  lying.multiplyMatrices(group.matrixWorld, basis).decompose(pB, qB, sB);
  // (Turned flat early, while the hand is still over the face: the reins and the bar never hang down past its side.
  // Moved there late: the hand brings it most of the way itself, the reach (`k`) taking it down to them, so it is
  // never carried on ahead of the hand.)
  held.compose(pA.lerp(pB, k * k), qA.slerp(qB, smoothstep(0, LAID_FLAT, k)), sA);
  held.premultiply(inv.copy(bone.matrixWorld).invert()).decompose(tool.position, tool.quaternion, sB);
  tool.updateMatrix();
}

export class PeopleBodies {
  readonly group = new Group();
  private motion: Promise<SharedMotion> | null = null;
  private readonly shown = new Map<string, Shown>();
  private readonly loading = new Set<string>();
  /** Every anvil's hammer and tongs, by `anvilKey`. */
  private readonly anvils = new Map<string, AnvilTools>();
  private added = false;

  /**
   * `seed`: the world's (each person's detail comes from it and their id); `ground`: the floor under a point, if not
   * the game's height; `blocked`: whether a body `r` wide at a point would be in something solid (furniture, walls),
   * which the bodies' own last steps into a spot never go into.
   */
  constructor(private readonly stage: Stage, private readonly renderer: WebGPURenderer, private readonly seed: number, private readonly ground?: (x: number, z: number) => number, private readonly blocked?: (x: number, z: number, r: number) => boolean) {
    this.group.name = 'people';
  }

  /** The shared motion database, built once in a worker. */
  private shared(): Promise<SharedMotion> {
    this.motion ??= (async () => {
      const pool = createMotionPool();
      try {
        const r = await pool.run({ kind: 'motion', pack: new URL(PACK_DIR, location.href).href });
        return { db: r.db, search: cpuSearch(r.db), rig: r.rig, ...(r.marks ? { marks: r.marks } : {}) };
      } finally { pool.dispose(); }
    })();
    return this.motion;
  }

  /** Starts loading person `id` in `look` (a look of the setting by id, or one given); drawn from their first frame once ready. */
  add(id: string, look: string | PersonLook): void {
    if (this.shown.has(id) || this.loading.has(id)) return;
    const l = typeof look === 'string' ? looks[look] : look;
    if (!l) { console.warn(`people: no look ${String(look)}`); return; }
    this.loading.add(id);
    void this.load(id, l).catch((e: unknown) => { this.loading.delete(id); console.warn(`people: ${id} not drawn`, e); });
  }

  private async load(id: string, look: PersonLook): Promise<void> {
    const seed = deriveSeed(this.seed, 'person', id);
    const [shared, lead] = await Promise.all([this.shared(), packLead(this.renderer)]);
    const ch = await Character.load({ pack: HUMAN_PACK, renderer: this.renderer, materials: nodeMaterials, clipLibraries: false, shareWith: lead, config: lookPatch(look, seed) });
    if (!this.loading.has(id)) { ch.dispose(); return; }
    await ch.play(null);
    ch.setLod(0);
    const fitted = ch.actor.fittedSkeleton;
    if (!fitted) throw new Error('no fitted skeleton');
    const rig = bodyRig(fitted as unknown as FittedLike);
    const body = new PersonBody(shared, rig, { seed, ground: this.ground, blocked: this.blocked });
    const place = new Group();
    place.name = id;
    place.add(ch.object);
    castShadows(ch.object);
    const hammer = buildArm('hammer'), tongs = buildArm('tongs');
    hammer.castShadow = tongs.castShadow = true;
    // Compiled with the person (the tools' kind is the town's building shader).
    place.add(hammer, tongs);
    await preparePeople(this.stage, place);
    hammer.removeFromParent();
    tongs.removeFromParent();
    if (!this.loading.delete(id)) { ch.dispose(); return; }
    place.visible = false;
    if (!this.added) { this.added = true; await this.stage.add(this.group); }
    this.group.add(mover(place));
    this.shown.set(id, { ch, place, body, full: actorsPose(rig.full, rig.rootFull), hammer, tongs, holding: false, holdingLeft: false, eye: new Vector3(), anvil: null });
  }

  /**
   * An anvil's hammer and tongs, lying on it (`spot`: where the smith stands before it; `work`: the middle of its face)
   * till someone takes them up. Anvils worked at are known from then on anyway; one told of here has its tools from the
   * start.
   */
  anvil(spot: { readonly x: number; readonly z: number }, work: Point): void {
    this.lieAt('hammer', spot, work);
  }

  /** A forge's tongs, lying on its hearth's edge (`spot` before it; `work` the middle of its top) till the smith takes them up. */
  forge(spot: { readonly x: number; readonly z: number }, work: Point): void {
    this.lieAt('tongs', spot, work);
  }

  /** The tools of work `kind` lying where they rest at `work` (once). */
  private lieAt(kind: 'hammer' | 'tongs', spot: { readonly x: number; readonly z: number }, work: Point): void {
    const key = anvilKey(work);
    if (this.anvils.has(key)) return;
    const rest = toolsAt(kind, spot, work), hammer = rest.hammer ? buildArm('hammer') : null, tongs = buildArm('tongs');
    tongs.castShadow = true;
    lay(tongs, rest.tongs);
    this.group.add(tongs);
    if (hammer && rest.hammer) { hammer.castShadow = true; lay(hammer, rest.hammer); this.group.add(hammer); }
    this.anvils.set(key, { hammer, tongs });
  }

  /** Whether person `id` is drawn (loaded and compiled). */
  has(id: string): boolean { return this.shown.has(id); }

  /** The body of person `id` (for checks and the debug scene). */
  bodyOf(id: string): PersonBody | null { return this.shown.get(id)?.body ?? null; }

  /** Where person `id`'s body stands now. */
  where(id: string): { x: number; z: number } | null { const b = this.shown.get(id)?.body; return b ? { x: b.place.x, z: b.place.z } : null; }

  /** One frame of person `id`: what the game says they do now. */
  frame(dt: number, id: string, state: PeopleState): void {
    const s = this.shown.get(id);
    if (!s) return;
    const st: BodyState = state.act ? { ...state, act: { ...state.act, posture: state.act.posture as Posture } } : state as BodyState;
    const b = s.body;
    b.update(dt, st);
    toFullPose(b.rig, b.pose, s.full.rotations, s.full.root);
    s.ch.actor.setPose(s.full);
    const p = b.place;
    s.place.position.copy(p);
    s.place.rotation.y = p.yaw;
    s.place.visible = true;
    // The eyes on what the head turned to (scene space: the world less the floating origin).
    s.ch.lookAt(b.eyes ? s.eye.set(b.eyes.x - ORIGIN.at.x, b.eyes.y, b.eyes.z - ORIGIN.at.z) : null);
    this.handTools(s, state);
    s.ch.update(dt);
    this.toolsInHand(s);
  }

  /**
   * The hammer in the right hand, the fingers closed round it, taken up from the anvil (and laid down on it again);
   * the tongs in the left, holding the work on the anvil or in the forge's fire.
   */
  private handTools(s: Shown, state: PeopleState): void {
    const b = s.body, hold = b.holding === 'hammer', holdL = b.holdingLeft === 'tongs', act = state.act, work = act?.work;
    const kind = act && work ? actOf(act.id, act.posture as Posture).def.arm : undefined;
    if (act && work && kind) { this.lieAt(kind, act, work); if (hold || holdL) s.anvil = anvilKey(work); }
    if (hold !== s.holding) {
      s.holding = hold;
      if (hold) grip(s.hammer, s.ch.actor.bones, 'hand_r', s.place);
      else s.hammer.removeFromParent();
      s.ch.actor.setGrip('r', hold ? 1 : 0);
    }
    if (holdL !== s.holdingLeft) {
      s.holdingLeft = holdL;
      if (holdL) grip(s.tongs, s.ch.actor.bones, 'hand_l', s.place);
      else s.tongs.removeFromParent();
      s.ch.actor.setGrip('l', holdL ? 1 : 0);
    }
    // (What is in hand is not also lying where it rests.)
    const on = s.anvil ? this.anvils.get(s.anvil) : undefined;
    if (on) { if (on.hammer) on.hammer.visible = !hold; on.tongs.visible = !holdL; }
    if (!hold && !holdL) s.anvil = null;
  }

  /** The hammer and tongs in `s`'s hands going into them from where they lie on the anvil, and back onto it. */
  private toolsInHand(s: Shown): void {
    const b = s.body, rest = b.toolsRest, bones = s.ch.actor.bones;
    if (!rest || !(s.holding || s.holdingLeft)) return;
    const br = bones.find((x) => x.name === 'hand_r'), bl = bones.find((x) => x.name === 'hand_l');
    if (s.holding && br && rest.hammer) layFromHand(s.hammer, br, 'hand_r', rest.hammer, this.group, b.toolsDown);
    if (s.holdingLeft && bl) layFromHand(s.tongs, bl, 'hand_l', rest.tongs, this.group, b.toolsDown);
  }

  /** Person `id` is no longer drawn (gone indoors out of sight, or far away). */
  remove(id: string): void {
    this.loading.delete(id);
    const s = this.shown.get(id);
    if (!s) return;
    this.shown.delete(id);
    // (Tools in hand as the person goes are back on their anvil.)
    const on = s.anvil ? this.anvils.get(s.anvil) : undefined;
    if (on) { if (on.hammer) on.hammer.visible = true; on.tongs.visible = true; }
    s.place.removeFromParent();
    s.ch.dispose();
  }
}
