/**
 * The land's people drawn (plan step 2f): each an Actors character in their own look (src/setting/classic/looks.ts),
 * posed every frame by their body (src/people/body: motion matching over the people's motion database, activities at
 * their spots, feet held where they stand, eyes and head on what they look at, the things of their work in hand: a
 * hammer at the anvil, and lying on it, with the tongs, when not; a mug, a broom, a basket, any thing of tools.ts).
 *
 * The game says where a person is and what they do (`frame`); this draws it. Everything heavy happens off the
 * render path: the motion database is built in a worker (src/workers/motion.worker.ts), characters load in Actors'
 * worker behind one shared pack, and each is compiled before it is shown. Until then `frame` draws nothing for them.
 */
import { StruckBody } from './struckBody';
import { Euler, Frustum, Group, Matrix4, Quaternion, Sphere, Vector3, type Camera, type Mesh, type Object3D, type WebGPURenderer } from 'three/webgpu';
import { angleDiff, deriveSeed, smoothstep } from '@futuremagic/core';
import { blendPoses, copyPose, createPose as actorsPose, lodForDistance, type Pose as ActorsPose } from '@actors/core';
import { Character } from '@actors/generator';
import { nodeMaterials } from '@actors/three/webgpu';
import { cpuSearch } from '@futuremagic/motion';
import type { Stage } from '@futuremagic/stage';
import { createMotionPool } from '../../workers/pool';
import { type BodyState, type FittedLike, type Near, roomFrom, type Point, type Posture, type SharedMotion, type ToolRest, PersonBody, RESTS, THINGS, actOf, bodyRig, restsOf, toFullPose } from '../../people/body';
import type { PersonLook } from '../../setting/classic/looks';
import { buildArm } from '../hero/arms';
import { GRIPS, grip } from '../hero/grips';
import { HUMAN_PACK, castShadows, eachMesh, packLead, preparePeople } from '../hero/play';
import { freeMesh } from '../materials';
import { mover } from '../moverShadow';
import { ORIGIN } from '../origin';
import { FarFigures } from './farFigures';
import { figureAt, weighCrowd } from './tiers';
import { lookPatch } from './looks';

/** The pack's folder (the motion worker reads its clips). */
/** The top of the head over its bone (the bone sits at the skull's base), m. */
const HEAD_TOP = 0.22;
const PACK_DIR = HUMAN_PACK.replace(/manifest\.json$/, '');

/** What the game tells a body each frame (src/app/residents.ts sends it; postures and ids as plain strings). */
export type PeopleState = Omit<BodyState, 'act'> & {
  readonly act?: { readonly id: string; readonly posture: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly surface?: number; readonly work?: { readonly x: number; readonly y: number; readonly z: number } } | null;
};

interface Shown {
  readonly ch: Character;
  /** The head's bone, found once (null: none). */
  headBone?: Object3D | null;
  readonly place: Group;
  readonly body: PersonBody;
  readonly full: ActorsPose;
  /** Their things, built as first held (by thing id). */
  readonly things: Map<string, Object3D>;
  /** What is in each hand now (thing ids). */
  holding: string | null;
  holdingLeft: string | null;
  /** How long a held thing has been swung (s). */
  swingT: number;
  /** How relaxed each hand's fingers are ([left, right]; 1 empty, 0 open to close on what it holds), eased. */
  relax: [number, number];
  readonly eye: Vector3;
  /** The work place whose things are in hand (its key in `anvils`), while they are. */
  anvil: string | null;
  /** The meshes that cast a shadow when near, and whether they do now. */
  readonly casts: readonly Mesh[];
  shadow: boolean;
  /** Time not yet worked out (a body far off is worked out only every few frames, by all of it), s; frames since it last was. */
  owed: number;
  tick: number;
  /**
   * Shown every frame however seldom it is worked out: from the pose and place shown when it last was (`from`) to the
   * one worked out then (`to`), over `span` s (the frames till it is worked out again), `since` s of it gone.
   */
  readonly from: ActorsPose;
  readonly to: ActorsPose;
  readonly fromAt: { x: number; y: number; z: number; yaw: number };
  readonly toAt: { x: number; y: number; z: number; yaw: number };
  span: number;
  since: number;
  /** Its detail level now (Actors' levels: whole, plainer, one crowd mesh). */
  lod: number;
  /** Where in the posing round it falls (so bodies posed every few frames are spread over them, not all on one). */
  readonly phase: number;
  /** The body under blows (made at the first). */
  readonly struck: StruckBody;
  /** Standing about: how far it has stepped aside to give the others room (m), from its day's place `base`. */
  room: { dx: number; dz: number; bx: number; bz: number } | null;
}

/** Someone the game has told of: their look, and where they were last (NaN until their first frame). */
interface Known { readonly look: PersonLook; x: number; y: number; z: number; yaw: number; /** When last drawn whole (s of the crowd's clock). */ wholeAt: number; /** Sitting at what they do. */ sitting: boolean }

/** A figure that takes over from a body drawn whole this little while ago stands at once, s. */
const JUST_WHOLE = 1;
/**
 * The posing budget, ms a frame: once posing the crowd costs more, bodies beyond POSED_ALWAYS are posed every few
 * frames (by turns, each by all the time since), as many frames apart as it takes to keep within it (at most POSED_RARELY).
 */
const POSE_BUDGET = 2, POSED_ALWAYS = 4, POSED_RARELY = 5;
/** How often who is drawn is weighed again, s. */
const REWEIGH = 0.5;
/** How far round a body (m) another keeps clear of it, and of the hero. */
const PERSON_ROOM = 0.2, HERO_ROOM = 0.3;
/** How far round the hero (m: shoulders brushing) one in a hurry keeps. */
const HERO_BRUSH = 0.12;
/**
 * Standing about (no walk, no activity at a spot), a body keeps this far from the next one standing (m, between their
 * middles) and from the hero: it steps aside, by at most ROOM_MOST from where its day has it, both of two too near each
 * taking half. Its own room again once its day moves it on (ROOM_RESET m).
 */
const STAND_APART = 0.75, HERO_APART = 1.2, ROOM_MOST = 1.5, ROOM_RESET = 0.3, ROOM_RATE = 2;
/** A body this far behind its place in the day (m) squeezes past the others instead of waiting on them. */
const SQUEEZE_BY = 2.5;
/** This far behind (m), one held up even by the hero gets by (else hemmed in by him and a table they waited for good). */
const SQUEEZE_HARD = 5;
/** A body's bounds for whether it is in view (m, round its middle). */
const BODY_SPHERE = 1.2;
/** Bodies cast shadows only this near, m (one that does keeps on to a little further). */
const SHADOW_FAR = 16, SHADOW_KEEP = 2;
/** How long a hand takes to go from relaxed to open on what it takes up, or back (s). */
const RELAX_TIME = 0.2;
/**
 * A body is worked out (motion matched, its feet held) every frame nearer than the first, every second frame nearer
 * than the second, else every third; it is shown every frame all the same, eased from one worked-out pose to the next.
 */
const POSED_EVERY: readonly (readonly [number, number])[] = [[6, 1], [25, 2], [Infinity, 3]];
/**
 * Actors' detail levels (whole, plainer, one crowd mesh) at the pack's distances times LOD_BIAS (the crowd level, one draw a body,
 * for all but the nearest few); a body changes level only once LOD_HOLD m past the distance, so none flickers between two.
 */
const LOD_BIAS = 0.5, LOD_HOLD = 1.5;

/** The detail level for a body `d` m off that is at level `now`: Actors' own for the distance, once LOD_HOLD past its edge. */
function heldLevel(lods: Parameters<typeof lodForDistance>[0], d: number, now: number): number {
  const want = lodForDistance(lods, d, LOD_BIAS);
  if (want > now) return lodForDistance(lods, d - LOD_HOLD, LOD_BIAS) > now ? want : now;
  if (want < now) return lodForDistance(lods, d + LOD_HOLD, LOD_BIAS) < now ? want : now;
  return now;
}

/** The things lying at a work place (an anvil's hammer and tongs, a forge's tongs), drawn while nobody has them in hand. */
interface AnvilTools { readonly right: Object3D | null; readonly left: Object3D | null }

/** Thing `id` built as its model says. */
function buildThing(id: string): Object3D {
  const o = buildArm(THINGS[id]?.model ?? id);
  o.castShadow = true;
  return o;
}

/** Thing `o` let go of for good: out of the scene, its own geometry freed, its material (the shared building one) kept. */
function freeThing(o: Object3D): void {
  o.removeFromParent();
  const meshes: Mesh[] = [];
  eachMesh(o, (m) => meshes.push(m));
  for (const m of meshes) freeMesh(m);
}

const turned = new Quaternion(), euler = new Euler(), gripTurn = new Euler(), along = new Vector3();
const UP = new Vector3(0, 1, 0);
/** Bonds on the forearm this far along it from the elbow to the wrist. */
const WRIST_IN = 0.93;
/** Thing `id` (`o`) in `hand` of `ch`, in its grip, and that hand closed on it as far as it closes. */
function holdThing(o: Object3D, id: string, ch: Character, hand: 'hand_r' | 'hand_l', place: Object3D): void {
  grip(o, ch.actor.bones, hand, place);
  // (Round the wrist: on the forearm a little short of the hand bone's head, which is the wrist, along the forearm.)
  const { bones } = ch.actor, wristOf = THINGS[id]?.wrist ? bones.find((b) => b.name === hand) : undefined;
  if (wristOf?.parent) {
    const scale = o.scale.clone();
    wristOf.parent.add(o);
    o.position.copy(wristOf.position).multiplyScalar(WRIST_IN);
    o.quaternion.setFromUnitVectors(UP, along.copy(wristOf.position).normalize());
    o.scale.copy(scale);
    o.updateMatrix();
  }
  const g = THINGS[id]?.grip;
  if (g?.at) o.position.add(new Vector3(...g.at));
  if (g?.turn) o.quaternion.multiply(turned.setFromEuler(gripTurn.set(...g.turn)));
  if (g) o.updateMatrix();
  ch.actor.setGrip(hand === 'hand_r' ? 'r' : 'l', THINGS[id]?.close ?? 1);
}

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

/**
 * A body this near the camera (m) is not drawn, nor one within CUT_SIDE of the line from the camera to the hero over
 * the nearer CUT_SHARE of it, while the camera is within CUT_REACH of the hero (the third-person view).
 */
const CUT_NEAR = 1.25, CUT_SIDE = 0.45, CUT_SHARE = 0.8, CUT_REACH = 12;
/** In a talk, nor one within CUT_SIDE of the line from the camera to the one talked to, over this share of it. */
const CUT_TALK_SHARE = 0.85;
/** In a talk, nobody is drawn nearer the camera than this far (m) short of the one talked to. */
const CUT_TALK_BEHIND = 0.3;

/** Whether (x, z) is within CUT_SIDE of the line from the camera `v` to `to` over the nearer `share` of it (`to` within CUT_REACH). */
function nearSightLine(v: { x: number; z: number }, to: { x: number; z: number }, x: number, z: number, share: number): boolean {
  const dx = to.x - v.x, dz = to.z - v.z, L2 = dx * dx + dz * dz;
  if (L2 < 1e-6 || L2 > CUT_REACH * CUT_REACH) return false;
  const t = ((x - v.x) * dx + (z - v.z) * dz) / L2;
  if (t <= 0 || t >= share) return false;
  return Math.hypot(v.x + dx * t - x, v.z + dz * t - z) < CUT_SIDE;
}

export class PeopleBodies {
  readonly group = new Group();
  private motion: Promise<SharedMotion> | null = null;
  private readonly shown = new Map<string, Shown>();
  private readonly loading = new Set<string>();
  private readonly known = new Map<string, Known>();
  /** Where the crowd is seen from (world), once told; till then everyone told of is drawn. */
  private viewer: { x: number; z: number } | null = null;
  /** The camera's view this frame (world), when given: a body is only taken for seen while it, or where it goes, is in it. */
  private readonly frustum = new Frustum();
  private readonly viewProj = new Matrix4();
  private readonly sphere = new Sphere(new Vector3(), BODY_SPHERE);
  private framed = false;
  private sinceWeighed = Infinity;
  /** The far tier. */
  readonly figures = new FarFigures();
  private clock = 0;
  /** Posing this frame: ms spent, bodies posed; ms a body costs (eased); bodies beyond POSED_ALWAYS are posed every `stride` frames. */
  private spent = 0;
  private posed = 0;
  private cost = 0;
  private stride = 1;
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
    this.group.add(this.figures.group);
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

  /** Starts loading person `id` in `look` (theirs, written by hand or generated: src/setting/classic/lookOf.ts); drawn from their first frame once ready. */
  add(id: string, look: PersonLook): void {
    if (this.known.has(id)) return;
    this.known.set(id, { look, x: NaN, y: 0, z: NaN, yaw: 0, wholeAt: -Infinity, sitting: false });
    if (!this.viewer) this.start(id, look);
  }

  /**
   * One frame of the crowd seen from (`x`, `z`, world): who is drawn weighed again now and then, the nearest
   * `MOST_DRAWN` within `DRAWN_FAR` loaded, those well past that let go (they come back when near again).
   */
  seenFrom(dt: number, x: number, z: number, camera?: Camera): void {
    this.viewer = { x, z };
    if (camera) { this.frustum.setFromProjectionMatrix(this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); this.framed = true; }
    this.clock += dt;
    this.budget();
    this.sinceWeighed += dt;
    // (Weighed first: a body let go stands as its figure the same frame, never a frame of nobody.)
    if (this.sinceWeighed >= REWEIGH) { this.sinceWeighed = 0; this.weigh(x, z); }
    this.farTier(dt, x, z);
  }

  /** Who is drawn whole, seen from (`x`, `z`): the nearest within reach loaded, those well past it let go. */
  private weigh(x: number, z: number): void {
    const { start, drop } = weighCrowd(this.known, x, z, (id) => this.shown.has(id) || this.loading.has(id));
    for (const id of start) this.start(id, this.known.get(id)!.look);
    for (const id of drop) this.unload(id);
  }

  /** Last frame's posing weighed against POSE_BUDGET: how many frames apart bodies beyond POSED_ALWAYS are posed. */
  private budget(): void {
    if (this.posed) this.cost += (this.spent / this.posed - this.cost) * 0.1;
    this.spent = this.posed = 0;
    this.stride = Math.min(POSED_RARELY, Math.max(1, Math.ceil((this.shown.size * this.cost) / POSE_BUDGET)));
  }

  /** Everyone not drawn whole, between FIGURES_NEAR and FIGURES_FAR of (`x`, `z`), stands as a figure. */
  private farTier(dt: number, x: number, z: number): void {
    if (!this.added && this.known.size) { this.added = true; void this.stage.add(this.group); }
    if (this.known.size) void this.figures.bake(this.stage, this.renderer);
    this.figures.beginFrame(dt);
    for (const [id, k] of this.known) {
      if (!Number.isFinite(k.x) || this.shown.get(id)?.place.visible) continue;
      const d = Math.hypot(k.x - x, k.z - z);
      // (The body's yaw: 0 faces +z, the game's −z.)
      if (figureAt(d)) this.figures.standFigure(id, k.look, k.x, k.y, k.z, k.yaw + Math.PI, this.clock - k.wholeAt < JUST_WHOLE, k.sitting);
    }
    this.figures.placeFigures(x, z);
  }

  private start(id: string, look: PersonLook): void {
    const l = look;
    this.loading.add(id);
    void this.load(id, l).catch((e: unknown) => { this.loading.delete(id); console.warn(`people: ${id} not drawn`, e); });
  }

  private async load(id: string, look: PersonLook): Promise<void> {
    const seed = deriveSeed(this.seed, 'person', id);
    const [shared, lead] = await Promise.all([this.shared(), packLead(this.renderer)]);
    const ch = await Character.load({ pack: HUMAN_PACK, renderer: this.renderer, materials: nodeMaterials, clipLibraries: false, shareWith: lead, config: lookPatch(look, seed) });
    if (!this.loading.has(id)) { ch.dispose(); return; }
    await ch.play(null);
    // (Posed every frame at every level: Actors would step the crowd level's bones only every second frame.)
    ch.actor.animationSteps = [];
    // (At the crowd level no eyes, too small to see. Skirts keep their own mesh there: merged, the legs came through them.)
    ch.actor.crowdEyes = false;
    const fitted = ch.actor.fittedSkeleton;
    if (!fitted) throw new Error('no fitted skeleton');
    const rig = bodyRig(fitted as unknown as FittedLike);
    // (Out of walls and furniture, and out of one another and the hero: a body never walks into another.)
    const body = new PersonBody(shared, rig, { seed, ground: this.ground, blocked: this.keepsOut(id) });
    const place = new Group();
    place.name = id;
    place.add(ch.object);
    castShadows(ch.object);
    const casts: Mesh[] = [];
    eachMesh(ch.object, (m) => { if (m.castShadow) casts.push(m); });
    // Compiled with the person (every held thing is of one kind, the town's building shader: one compiled, all are).
    const hammer = buildThing('hammer');
    place.add(hammer);
    // Every detail level compiled before it is drawn (each is its own meshes; one first chosen in play would build its
    // shaders on the render path).
    for (let k = ch.lods.length - 1; k >= 0 && this.loading.has(id); k--) { ch.setLod(k); await preparePeople(this.stage, place); }
    hammer.removeFromParent();
    if (!this.loading.delete(id)) { ch.dispose(); freeThing(hammer); return; }
    place.visible = false;
    if (!this.added) { this.added = true; await this.stage.add(this.group); }
    this.group.add(mover(place));
    this.shown.set(id, { ch, place, body, full: actorsPose(rig.full, rig.rootFull), things: new Map([['hammer', hammer]]), holding: null, holdingLeft: null, swingT: 0, relax: [1, 1], eye: new Vector3(), anvil: null, casts, shadow: true, owed: 0, tick: 0, room: null,
      from: actorsPose(rig.full, rig.rootFull), to: actorsPose(rig.full, rig.rootFull), fromAt: { x: 0, y: 0, z: 0, yaw: 0 }, toAt: { x: 0, y: 0, z: 0, yaw: 0 }, span: 0, since: 0, lod: 0, phase: (deriveSeed(this.seed, 'posed', id) >>> 0) % 12, struck: new StruckBody(() => ch.actor, place) });
  }

  /**
   * An anvil's hammer and tongs, lying on it (`spot`: where the smith stands before it; `work`: the middle of its face)
   * till someone takes them up. Anvils worked at are known from then on anyway; one told of here has its tools from the
   * start.
   */
  anvil(spot: { readonly x: number; readonly z: number }, work: Point): void {
    this.lieAt('anvil', spot, work);
  }

  /** A forge's tongs, lying on its hearth's edge (`spot` before it; `work` the middle of its top) till the smith takes them up. */
  forge(spot: { readonly x: number; readonly z: number }, work: Point): void {
    this.lieAt('forge', spot, work);
  }

  /** The things of work place `kind` (tools.ts RESTS) lying where they rest at `work` (once). */
  private lieAt(kind: string, spot: { readonly x: number; readonly z: number }, work: Point): void {
    const key = anvilKey(work);
    if (this.anvils.has(key)) return;
    const rest = restsOf(kind, spot, work), layout = RESTS[kind];
    const one = (r: ToolRest | null, thing: string | undefined): Object3D | null => {
      if (!r || !thing) return null;
      const o = buildThing(thing);
      lay(o, r);
      this.group.add(o);
      return o;
    };
    this.anvils.set(key, { right: one(rest.right, layout?.right?.thing), left: one(rest.left, layout?.left?.thing) });
  }

  /** Whether person `id` is drawn (loaded and compiled). */
  has(id: string): boolean { return this.shown.has(id); }

  /** The body of person `id` (for checks and the debug scene). */
  bodyOf(id: string): PersonBody | null { return this.shown.get(id)?.body ?? null; }

  /** Whether person `id` is drawn whole or being made so (anyone else stands as a far figure, or not at all). */
  whole(id: string): boolean { return this.shown.has(id) || this.loading.has(id) || !this.viewer; }

  /** The hero's feet (world), kept clear by the people's bodies. */
  private hero: { x: number; y: number; z: number } | null = null;

  /** Where the hero stands now (world), each frame. */
  heroStands(x: number, y: number, z: number): void {
    if (this.hero) { this.hero.x = x; this.hero.y = y; this.hero.z = z; } else this.hero = { x, y, z };
  }

  /** What person `id`'s body keeps out of: walls, furniture, the others and the hero. */
  private keepsOut(id: string): (x: number, z: number, r: number) => boolean {
    const walls = this.blocked;
    return (x, z, r) => !!walls?.(x, z, r) || this.crowdAt(id, x, z, r);
  }

  /** Whether a body `r` round at (x, z) would stand in another drawn whole (not `id`'s own) or in the hero. */
  private crowdAt(id: string, x: number, z: number, r: number): boolean {
    const h = this.hero, own = this.shown.get(id)?.body.place, k = this.known.get(id);
    // (Held up well behind where their day has them, by someone in a narrow way: they squeeze by rather than jam.)
    const behind = own && k ? Math.hypot(k.x - own.x, k.z - own.z) : 0, hurried = behind > SQUEEZE_BY;
    // (Hemmed in beside the hero, a table on the other side, and left far behind: at last past him whatever it takes.)
    if (behind > SQUEEZE_HARD) return false;
    // (Never through the hero: in a hurry they brush past shoulder to shoulder, else they keep a little room. One
    // already too near may only step away. Kept wholly clear, those whose way the hero stood in jammed against him.)
    if (h && (!own || Math.abs(own.y - h.y) < 1.5)) {
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < r + (hurried ? HERO_BRUSH : HERO_ROOM) && (!own || d < Math.hypot(h.x - own.x, h.z - own.z))) return true;
    }
    if (hurried) return false;
    for (const [other, s] of this.shown) {
      // (Only those on their feet and going: one sat at a table or at their work is walked past close, as in a full
      // taproom, else the aisles jam.)
      if (other === id || !s.place.visible || s.body.mode !== 'walk') continue;
      const p = s.body.place;
      if (Math.abs(p.x - x) < r + PERSON_ROOM && Math.abs(p.z - z) < r + PERSON_ROOM && Math.hypot(p.x - x, p.z - z) < r + PERSON_ROOM && (!own || Math.abs(own.y - p.y) < 1.5)) return true;
    }
    return false;
  }

  /**
   * A body standing about where its day has it (no walk, no activity at a spot) gives those standing near room, and
   * the hero: it steps aside from any nearer than STAND_APART (the hero HERO_APART), so two never stand in one another
   * however their days put them (come up to the hero together, waiting at one corner). The step is kept while its day
   * keeps it there.
   */
  private makeRoom(id: string, s: Shown, state: PeopleState, dt: number): PeopleState {
    if (state.want || state.act || !s.place.visible || s.body.mode !== 'walk') { s.room = null; return state; }
    let r = s.room;
    if (!r || Math.hypot(state.x - r.bx, state.z - r.bz) > ROOM_RESET) r = s.room = { dx: 0, dz: 0, bx: state.x, bz: state.z };
    // (Measured from where it is to stand, not where it is drawn: the step aside is taken once, not on and on while the
    // body walks it.)
    const p = { x: state.x + r.dx, y: s.body.place.y, z: state.z + r.dz };
    const near: Near[] = [];
    const h = this.hero;
    if (h) near.push({ x: h.x, y: h.y, z: h.z, room: HERO_APART, share: 1 });
    for (const [other, o] of this.shown) {
      if (other === id || !o.place.visible) continue;
      const q = o.body.place;
      // (One at their work or walking by does not move: this one alone steps aside.)
      if (Math.abs(q.x - p.x) < STAND_APART && Math.abs(q.z - p.z) < STAND_APART) near.push({ x: q.x, y: q.y, z: q.z, room: STAND_APART, share: o.room ? 0.5 : 1 });
    }
    // (Right on top of each other: apart by who they are.)
    const { x: px, z: pz } = roomFrom(p, near, ((deriveSeed(this.seed, 'room', id) >>> 0) % 628) / 100);
    if (px || pz) {
      const k = Math.min(1, dt * ROOM_RATE), nx = r.dx + px * k, nz = r.dz + pz * k, n = Math.hypot(nx, nz), c = n > ROOM_MOST ? ROOM_MOST / n : 1;
      // (Never into a wall or the furniture to make room.)
      if (!this.blocked?.(state.x + nx * c, state.z + nz * c, 0.2)) { r.dx = nx * c; r.dz = nz * c; }
    }
    return r.dx || r.dz ? { ...state, x: state.x + r.dx, z: state.z + r.dz } : state;
  }

  /**
   * Does a body `r` round at (x, z), its feet at `y`, press into one of the people (the hero walking into them)? One
   * already touching where it stands now, (ax, az), lets it go, so it is never stuck in someone.
   */
  pressesInto(x: number, z: number, r: number, y: number, ax: number, az: number): boolean {
    for (const s of this.shown.values()) {
      if (!s.place.visible) continue;
      const p = s.body.place, reach = r + PERSON_ROOM;
      if (Math.abs(p.y - y) > 1.5 || Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach) continue;
      if (Math.hypot(p.x - x, p.z - z) < reach && Math.hypot(p.x - ax, p.z - az) >= reach) return true;
    }
    return false;
  }

  /**
   * Whether a body at (x, z) stands in the way of the view: within CUT_NEAR of the camera, or within CUT_SIDE of the
   * line from it to the hero over the nearer CUT_SHARE of the way (a drinker passing behind the hero's chair, or
   * one standing at the camera's place in a full taproom, hid the room).
   */
  private inTheWay(id: string, x: number, z: number): boolean {
    const v = this.viewer, h = this.hero, tw = this.talkWith;
    if (!v) return false;
    // In a talk, the one talked to is always seen, and anyone between the camera and them is not (a passer-by).
    if (tw?.id === id) return false;
    const near = Math.hypot(x - v.x, z - v.z);
    if (near < CUT_NEAR) return true;
    // Nor, in a talk, anyone nearer the camera than the one talked to: a passer-by filling a side of the frame.
    if (tw && near < Math.hypot(tw.x - v.x, tw.z - v.z) - CUT_TALK_BEHIND) return true;
    return (!!h && nearSightLine(v, h, x, z, CUT_SHARE)) || (!!tw && nearSightLine(v, tw, x, z, CUT_TALK_SHARE));
  }

  /** The one the hero talks with and where they stand (world), or null: they are always drawn, and nobody between them and the camera. */
  talkWith: { id: string; x: number; z: number } | null = null;

  /** Whether a body standing at (x, y, z) (world) is in the camera's view. */
  private inView(x: number, y: number, z: number): boolean {
    this.sphere.center.set(x, y + 0.9, z);
    return this.frustum.intersectsSphere(this.sphere);
  }

  /**
   * Where person `id`'s body stands, while it is drawn (null: not drawn, or loaded but not yet shown), and how high over
   * its feet the top of its head is as posed (lower sitting, bent or lying; m).
   */
  where(id: string): { x: number; y: number; z: number; head?: number } | null {
    const s = this.shown.get(id);
    if (!s || !s.place.visible) return null;
    // (Where it is drawn this frame, eased between the places worked out every few frames: what is put over the head,
    // a name or words, follows it smoothly rather than in steps.)
    const p = s.place.position;
    const bone = (s.headBone ??= s.ch.object.getObjectByName('head') ?? null);
    const head = bone ? bone.getWorldPosition(this.headAt).y - s.place.getWorldPosition(this.feetAt).y + HEAD_TOP : undefined;
    return { x: p.x, y: p.y, z: p.z, ...(head !== undefined ? { head } : {}) };
  }
  private readonly headAt = new Vector3();
  private readonly feetAt = new Vector3();

  /** One frame of person `id`: what the game says they do now. */
  frame(dt: number, id: string, state: PeopleState): void {
    const k = this.known.get(id);
    if (k) { k.x = state.x; k.y = state.y; k.z = state.z; k.yaw = state.yaw; k.sitting = state.act?.posture === 'sit'; }
    const s = this.shown.get(id);
    if (!s) return;
    if (k) k.wholeAt = this.clock;
    // Far off: worked out every few frames (by the time since), and casting no shadow; beyond POSED_ALWAYS, as the
    // budget allows. Shown every frame all the same, eased between what was worked out (no stutter at any distance).
    const v = this.viewer, d = v ? Math.hypot(state.x - v.x, state.z - v.z) : 0;
    // (A body reeling or falling is worked out every frame.)
    const every = s.struck.active ? 1 : Math.max(POSED_EVERY.find(([near]) => d < near)![1], d < POSED_ALWAYS ? 1 : this.stride);
    s.owed += dt;
    const first = !s.place.visible;
    if (first || !((++s.tick + s.phase) % every)) this.workOut(id, s, state, every, dt, first);
    this.showBody(id, s, state, d, dt);
  }

  /** Works out person `id`'s body by all the time owed: where its pose and place go over the next `every` frames. */
  private workOut(id: string, s: Shown, state: PeopleState, every: number, dt: number, first: boolean): void {
    const t0 = performance.now();
    if (first) this.figures.dropFigure(id);
    const owed = s.owed;
    s.owed = 0;
    const b0 = s.body;
    // (Seen only in the camera's view: a body held up out of it, behind the camera or round a corner of the view, is put
    // where the game has it rather than left stuck where nobody looks.)
    if (state.seen && this.framed && !this.inView(b0.place.x, b0.place.y, b0.place.z) && !this.inView(state.x, state.y, state.z)) state = { ...state, seen: false };
    state = this.makeRoom(id, s, state, owed);
    const st: BodyState = state.act ? { ...state, act: { ...state.act, posture: state.act.posture as Posture } } : state as BodyState;
    const b = s.body;
    b.update(owed, st);
    // (An empty hand hangs relaxed; one that takes something up opens to close on it, and relaxes again as it lets go.)
    const ease = Math.min(1, owed / RELAX_TIME);
    s.relax[0] += ((b.holdingLeft ? 0 : 1) - s.relax[0]) * ease;
    s.relax[1] += ((b.holding ? 0 : 1) - s.relax[1]) * ease;
    // From what is shown now to what was worked out, over the frames till the next.
    copyPose(s.full, s.from);
    toFullPose(b.rig, b.pose, s.to.rotations, s.to.root, s.relax);
    const f = s.fromAt, p = b.place;
    f.x = s.place.position.x; f.y = s.place.position.y; f.z = s.place.position.z; f.yaw = s.place.rotation.y;
    s.toAt.x = p.x; s.toAt.y = p.y; s.toAt.z = p.z; s.toAt.yaw = p.yaw;
    // (First shown, or come back from far off: where it is at once.)
    s.span = first ? 0 : every * dt;
    s.since = 0;
    this.spent += performance.now() - t0;
    this.posed++;
  }

  /** Person `id`'s body as shown this frame: eased toward what was last worked out, at the detail level its distance `d` asks. */
  private showBody(id: string, s: Shown, state: PeopleState, d: number, dt: number): void {
    s.since += dt;
    // (Worked out later than foreseen, as the budget allows: the place goes on the way it went rather than stand, up to
    // as far again; the pose holds.)
    const k = s.span > 0 ? Math.min(2, s.since / s.span) : 1, t = Math.min(1, k), f = s.fromAt, to = s.toAt;
    s.struck.beforeClips();
    blendPoses(s.from, s.to, t, s.full);
    s.ch.actor.setPose(s.full);
    const x = f.x + (to.x - f.x) * k, z = f.z + (to.z - f.z) * k;
    s.place.position.set(x, f.y + (to.y - f.y) * k, z);
    s.place.rotation.y = f.yaw + angleDiff(f.yaw, to.yaw) * t;
    s.place.visible = true;
    // Actors' detail levels by distance, each held a little past its edge.
    const lod = heldLevel(s.ch.lods, d, s.lod);
    if (lod !== s.lod) { s.lod = lod; s.ch.setLod(lod); }
    const cast = d < SHADOW_FAR + (s.shadow ? SHADOW_KEEP : 0);
    if (cast !== s.shadow) { s.shadow = cast; for (const m of s.casts) m.castShadow = cast; }
    // A body standing at the camera or in the line from it to the hero is not drawn: the view looks past it.
    s.ch.object.visible = !this.inTheWay(id, x, z);
    // The eyes on what the head turned to (scene space: the world less the floating origin).
    const b = s.body;
    s.ch.lookAt(b.eyes ? s.eye.set(b.eyes.x - ORIGIN.at.x, b.eyes.y, b.eyes.z - ORIGIN.at.z) : null);
    this.handTools(s, state);
    s.ch.update(dt);
    this.toolsInHand(s);
    s.struck.afterClips(dt);
    this.upright(s, dt);
  }

  /**
   * What the body holds in each hand, in that hand: a smith's hammer and tongs taken up from the anvil (and laid down on
   * it again), the forge's tongs, a mug at the table, a broom; the fingers closed round each.
   */
  private handTools(s: Shown, state: PeopleState): void {
    const b = s.body, act = state.act, work = act?.work;
    const rests = act && work ? actOf(act.id, act.posture as Posture).def.hold?.rests : undefined;
    if (act && work && rests) { this.lieAt(rests, act, work); if (b.holding || b.holdingLeft) s.anvil = anvilKey(work); }
    for (const [side, hand] of [['holding', 'hand_r'], ['holdingLeft', 'hand_l']] as const) {
      const now = b[side];
      if (now === s[side]) continue;
      const was = s[side];
      if (was) s.things.get(was)?.removeFromParent();
      s[side] = now;
      if (now) {
        let o = s.things.get(now);
        if (!o) { o = buildThing(now); s.things.set(now, o); }
        holdThing(o, now, s.ch, hand, s.place);
      } else s.ch.actor.setGrip(hand === 'hand_r' ? 'r' : 'l', 0);
    }
    // (What is in hand is not also lying where it rests.)
    const on = s.anvil ? this.anvils.get(s.anvil) : undefined;
    if (on) { if (on.right) on.right.visible = !s.holding; if (on.left) on.left.visible = !s.holdingLeft; }
    if (!s.holding && !s.holdingLeft) s.anvil = null;
  }

  /** The things in `s`'s hands going into them from where they lie at the work, and back there. */
  private toolsInHand(s: Shown): void {
    const b = s.body, rest = b.toolsRest, bones = s.ch.actor.bones;
    if (!rest || !(s.holding || s.holdingLeft)) return;
    const br = bones.find((x) => x.name === 'hand_r'), bl = bones.find((x) => x.name === 'hand_l');
    const r = s.holding ? s.things.get(s.holding) : undefined, l = s.holdingLeft ? s.things.get(s.holdingLeft) : undefined;
    if (r && br && rest.right) layFromHand(r, br, 'hand_r', rest.right, this.group, b.toolsDown);
    if (l && bl && rest.left) layFromHand(l, bl, 'hand_l', rest.left, this.group, b.toolsDown);
  }

  /** Things that hang from the hand (a mug, a jug, a basket, a broom: tools.ts `upright`) kept upright, turned with the body. */
  private upright(s: Shown, dt: number): void {
    for (const id of [s.holding, s.holdingLeft]) {
      const lean = id ? THINGS[id]?.upright : undefined, o = id ? s.things.get(id) : undefined;
      if (lean === undefined || !o?.parent) continue;
      o.parent.updateWorldMatrix(true, false);
      o.parent.matrixWorld.decompose(pA, qA, sA);
      // (The body's facing; the foot leaned forward about its right.)
      // (A broom's foot swung from side to side as it sweeps.)
      const sw = THINGS[id!]?.swing ?? 0;
      s.swingT += sw ? dt : 0;
      qB.setFromEuler(euler.set(-lean, s.place.rotation.y + sw * Math.sin(s.swingT * 4.5), 0, 'YXZ'));
      s.place.parent?.getWorldQuaternion(turned);
      o.quaternion.copy(qA.invert()).multiply(turned).multiply(qB);
      o.updateMatrix();
    }
  }

  /**
   * Person `id` struck: pushed along (dx, dz) (away from the blow), `k` how hard (1 a plain blow); they reel and catch
   * themselves (`keepFeet`: the rules keep them up) or go down from it.
   */
  blowTo(id: string, dx: number, dz: number, k = 1, keepFeet = true): void { this.shown.get(id)?.struck.blow(dx, dz, k, keepFeet); }

  /** Person `id` falls where they stand: knocked down (guarding the head) or dead (limp, and they lie there). */
  fell(id: string, dead: boolean): void { this.shown.get(id)?.struck.fall(dead); }

  /** Person `id` gets up from where they lay, over `secs`. */
  rose(id: string, secs = 1): void { this.shown.get(id)?.struck.rise(secs); }

  /** Person `id` is no longer drawn (gone indoors out of sight, or far away). */
  remove(id: string): void {
    this.known.delete(id);
    this.unload(id);
  }

  /** Person `id`'s body let go (they may be drawn again later). */
  private unload(id: string): void {
    this.loading.delete(id);
    const s = this.shown.get(id);
    if (!s) return;
    this.shown.delete(id);
    // (Tools in hand as the person goes are back on their anvil.)
    const on = s.anvil ? this.anvils.get(s.anvil) : undefined;
    if (on) { if (on.right) on.right.visible = true; if (on.left) on.left.visible = true; }
    s.place.removeFromParent();
    // Things in hand come out of the hands first: they hang from a hand's bone, and the body's dispose frees every
    // material under it, so a hammer in hand freed the one building shader every town's houses share (their render
    // bundle then drew freed objects: a null texture, broken shaders, a frozen view; flying off from the smithy).
    for (const o of s.things.values()) freeThing(o);
    s.ch.dispose();
  }
}
