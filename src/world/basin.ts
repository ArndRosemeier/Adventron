/**
 * The bounded basin (plan A10, step 1a): a land about 8 by 8 km, ringed by mountains on three sides and open to the
 * sea on the fourth. It is not a generator of its own: it shapes the skeleton's existing fields (the continent field
 * makes the coast and the land's tilt, the range field raises the mountains, the relief calms the floor) and stands
 * one cliff along the inside of the ring that no walker climbs. Pure.
 *
 * Basin frame: `u` runs from the middle out to sea, `v` across it. The land is the square |v| <= H, u >= -H (H half
 * the side); the coast runs across it at u = coastU, wandering in bays and points; the sea opens out beyond it like a
 * gulf. The ring's side walls run on into the sea as headlands and sink under it.
 */
import { Noise, Rng, clamp, deriveSeed, lerp, smoothstep } from '@futuremagic/core';
import type { BasinDef, PassDef, PassSeal } from '../setting/contract';
import { cliffProfile } from './skeleton';

/** Where the basin lies and how it is turned. */
export interface BasinPlace {
  /** The middle of the square, world metres. */
  readonly x: number;
  readonly z: number;
  /** Unit direction from the middle out to sea. */
  readonly sx: number;
  readonly sz: number;
}

/** How far (m) the corners of the ring are rounded, as a share of the half side. */
const CORNER = 0.35;
/** How far (m) past the ring's line the land is the basin's own; from there out the world beyond takes over again. */
const OWN = 3000, HANDOVER = 6000;
/**
 * The continent field hands over further out (m): the land behind the mountains goes on as land (the unseen outside the
 * passes lead to, A5), and the coast runs on past the headlands, before the world's own coasts come back.
 */
const LAND_OWN = 12000, LAND_HANDOVER = 20000;
/** How far (m) out the sea's own field reaches past the side walls before the gulf widens (1 m wider per metre out). */
const GULF = 1500;
/** The continent field's run (m per unit): how quickly the land rises from the coast and the sea bed falls. */
const RUN = 8000;
/** Where the headlands end (m past the coast): full height to the first, sunk under the sea by the second. */
const CAPE = [0, 800] as const;
/**
 * The sea pushes back (step 1c): past the safe water (`SAFE` m out from the coast, or beyond the headlands' line `SIDE` m in
 * from the side walls) a current sets in towards the land, rising over `SET` m to `PUSH` m/s, faster than anyone swims.
 */
const SAFE = 900, SIDE = 250, SET = 700, PUSH = 3.4;
/** The waves rise from the safe water out (as many times higher at most, over `SET` metres). */
const ROUGH = 2.5;
/** The massif behind the cliff rises to its full height over this many metres past the ring's line. */
const MASSIF_RUN: readonly [number, number] = [150, 2600];

/**
 * A pass through the ring (step 1b): a valley cut into the mountains from the land, climbing to its seal. Its frame:
 * `a` metres out along the valley from where it leaves the land (the ring's straight line), `b` across it.
 */
export interface Pass {
  readonly def: PassDef;
  readonly seal: PassSeal;
  /** Where the valley leaves the land, in the basin frame, and its way out (unit, in u, v). */
  readonly u: number;
  readonly v: number;
  readonly nu: number;
  readonly nv: number;
}

/** Where a pass's valley begins inside the land (a, m: its mouth reaches in past the ring's wander), and where its floor starts to climb. */
const PASS_IN = -700, PASS_CLIMB = 400;
/** How far the valley runs on past the seal before the mountains close it (m). */
const PASS_ON = 220;
/** From how far up a pass's valley (m past where it leaves the land) the rock holds wholly against the water (`sealHold`). */
const VALLEY_HOLD = 300;
/** The ring's and the seals' scree aprons and rounded crests (shares of their height): short, so their faces stand at their full steepness. */
const FACE_APRON = 0.25, FACE_CREST = 0.15;
/** How far either side of a pass (m) the mountains are lifted with its floor, so the valley stays a valley as it climbs. */
const PASS_SHOULDER = 2600;
/** Where along its wall a pass may leave the land (shares of the half side): clear of the corners and the coast. */
const PASS_ALONG: readonly [number, number] = [-0.45, 0.45];
const SIDE_ALONG: readonly [number, number] = [-0.6, 0.2];

export class Basin {
  readonly half: number;
  /** Where the coast runs across the square on average (u, m). */
  readonly coastU: number;
  private readonly noise: Noise;
  /** Basin frame of the last `frame` call. */
  u = 0;
  v = 0;
  /** The passes through the ring, one to a wall (the back and the two sides, which the seed deals out). */
  readonly passes: readonly Pass[];

  constructor(seed: number, readonly def: BasinDef, readonly at: BasinPlace) {
    this.half = def.size / 2;
    this.coastU = this.half * def.coast;
    this.noise = new Noise(deriveSeed(seed, 'basin', 'shape'));
    const rng = new Rng(deriveSeed(seed, 'basin', 'passes')), H = this.half;
    const walls = rng.shuffle([0, 1, 2]);
    this.passes = def.passes.slice(0, 3).map((d, i) => {
      const wall = walls[i];
      if (wall === 0) return { def: d, seal: d.seal, u: -H, v: rng.range(PASS_ALONG[0], PASS_ALONG[1]) * H, nu: -1, nv: 0 };
      const side = wall === 1 ? -1 : 1;
      return { def: d, seal: d.seal, u: rng.range(SIDE_ALONG[0], SIDE_ALONG[1]) * H, v: side * H, nu: 0, nv: side };
    });
  }

  /**
   * The basin of a seed placed round `home`, a spot of land the game likes to begin on: `home` ends up `inland` metres
   * from the coast on the basin's middle line, the sea's side turned by the seed.
   */
  static laidRound(seed: number, def: BasinDef, home: { readonly x: number; readonly z: number }, inland: number): Basin {
    const turn = new Rng(deriveSeed(seed, 'basin', 'turn')).float() * Math.PI * 2;
    const sx = Math.cos(turn), sz = Math.sin(turn), back = def.size / 2 * def.coast - inland;
    return new Basin(seed, def, { x: home.x - sx * back, z: home.z - sz * back, sx, sz });
  }

  /** Sets `u`, `v` for (x, z). */
  frame(x: number, z: number): void {
    const dx = x - this.at.x, dz = z - this.at.z;
    this.u = dx * this.at.sx + dz * this.at.sz;
    this.v = -dx * this.at.sz + dz * this.at.sx;
  }

  /** World point of basin frame (u, v). */
  world(u: number, v: number): { x: number; z: number } {
    return { x: this.at.x + u * this.at.sx - v * this.at.sz, z: this.at.z + u * this.at.sz + v * this.at.sx };
  }

  /** The coast's line across the square at `v` (u, m): bays and points a few hundred metres deep. */
  coastAt(v: number): number {
    return this.coastU + this.noise.fbm2(v / 2600 + 4.1, 7.7, 2) * 380;
  }

  /**
   * Metres outside the ring's line at the last `frame` point (negative inside the land), its corners rounded and
   * its line wandering in spurs and bays.
   */
  private ringRaw(): number {
    const H = this.half, R = H * CORNER;
    const qx = Math.abs(this.v) - H + R, qy = -H - this.u + R;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R;
  }

  /** (x, z) of the last `look`, the ring there, and what the passes raise there (their floors and seals). */
  private lx = NaN;
  private lz = NaN;
  private lw = 0;
  private lift = 0;

  /**
   * Frames (x, z) and gives the ring there (`ring`) with the passes' valleys cut into it, kept for a second ask at the
   * same point (the fields each ask). Sets `lift`.
   */
  private look(x: number, z: number): number {
    this.frame(x, z);
    if (x === this.lx && z === this.lz) return this.lw;
    this.lx = x; this.lz = z;
    let w = this.ring(), lift = 0;
    for (const p of this.passes) {
      const du = this.u - p.u, dv = this.v - p.v, a = du * p.nu + dv * p.nv, b = Math.abs(-du * p.nv + dv * p.nu), d = p.def;
      const end = d.length + PASS_ON;
      // The valley: inside the land as far as the ring is concerned (its sides are the ring's cliff).
      w = Math.min(w, Math.max(b - d.half, PASS_IN - a, a - end));
      if (a < PASS_CLIMB || a > end + PASS_SHOULDER * 2 || b > d.half + PASS_SHOULDER) continue;
      // Its floor climbs to the seal, and the mountains beside it with it; past its end they come down to their own again.
      const climb = d.climb * clamp((a - PASS_CLIMB) / (d.length - PASS_CLIMB), 0, 1);
      const wander = this.noise.fbm2(a / 900 + 3.3, b / 900 - 1.7, 2) * 500;
      let up = climb * (1 - smoothstep(d.half, d.half + PASS_SHOULDER, b + Math.max(0, wander) * smoothstep(d.half, d.half + 400, b))) * (1 - smoothstep(end, end + PASS_SHOULDER * 2, a));
      // The seal's step across the valley floor (a heap of rock, a wall of snow).
      if (d.step > 0) up += cliffProfile(a - d.length, d.step, d.steep, FACE_APRON, FACE_CREST) * (1 - smoothstep(d.half, d.half + 30, b));
      lift = Math.max(lift, up);
    }
    this.lift = lift;
    return (this.lw = w);
  }

  /** Where a pass's seal stands (world metres, on the valley's middle line) and the valley's way out (unit, world x, z). */
  sealOf(p: Pass): { x: number; z: number; ox: number; oz: number } {
    const at = this.world(p.u + p.nu * p.def.length, p.v + p.nv * p.def.length);
    return { ...at, ox: p.nu * this.at.sx - p.nv * this.at.sz, oz: p.nu * this.at.sz + p.nv * this.at.sx };
  }

  /**
   * How much of the kinds of country's own big shapes stand at (x, z) (mesa country's plateaus, the downs' hills,
   * the badlands' knife ridges), 0..1: all of them on the land, none on the ring or in a pass's valley (a plateau's
   * sheer wall or a ridge would shut a pass short of its seal, or stand as a second wall in front of the ring).
   */
  plateauShare(x: number, z: number): number {
    this.frame(x, z);
    let keep = 1 - smoothstep(-900, -300, this.ring());
    for (const p of this.passes) {
      const du = this.u - p.u, dv = this.v - p.v, a = du * p.nu + dv * p.nv, b = Math.abs(-du * p.nv + dv * p.nu);
      const valley = smoothstep(PASS_IN - 400, PASS_IN, a) * (1 - smoothstep(p.def.length + PASS_ON, p.def.length + PASS_ON + 300, a));
      keep *= 1 - valley * (1 - smoothstep(p.def.half, p.def.half + 300, b));
    }
    return keep;
  }

  /**
   * How firmly a pass's rock holds at (x, z), 0..1: none inside the land, wholly from a little way up its valley on,
   * its seal and behind it; none elsewhere. The water's wear (a river's gorge, a brook's vale, a hollow's sediment
   * floor) gives way to it, and its rivers run under ground there: the rivers' coarse levels cannot follow a valley
   * that climbs this steeply (they floated over its floor or cut a gorge through its seal).
   */
  sealHold(x: number, z: number): number {
    const at = this.passAt(x, z);
    if (!at) return 0;
    const d = at.pass.def;
    return smoothstep(PASS_IN - d.length, VALLEY_HOLD - d.length, at.a) * (1 - smoothstep(d.half, d.half + 40, Math.abs(at.b)));
  }

  /**
   * How much (x, z) is the ring's bare rock, 0..1: its cliff and the mountains behind it (out to the massif's foot of
   * the land beyond), and a pass's seal (`sealHold`). There the land's small shapes, its detail and the water's wear
   * give way: the face stays a face that no walker climbs, and no brook cuts a gully up it.
   */
  rockHold(x: number, z: number): number {
    const w = this.look(x, z), ring = smoothstep(-40, 0, w) * this.cape();
    return ring >= 1 ? 1 : Math.max(ring, this.sealHold(x, z));
  }

  /** How much (x, z) is on a pass's valley floor, 0..1: a trodden way up, calmer than the mountains round it. */
  passFloor(x: number, z: number): number {
    const at = this.passAt(x, z);
    return at ? 1 - smoothstep(at.pass.def.half * 0.6, at.pass.def.half + 20, Math.abs(at.b)) : 0;
  }

  /** The pass whose valley (x, z) lies in, its seal's frame there: metres out past the seal (`a`), across (`b`); null outside every valley. */
  passAt(x: number, z: number): { pass: Pass; a: number; b: number } | null {
    this.frame(x, z);
    for (const p of this.passes) {
      const du = this.u - p.u, dv = this.v - p.v, a = du * p.nu + dv * p.nv - p.def.length, b = -du * p.nv + dv * p.nu;
      if (Math.abs(b) < p.def.half + 40 && a > PASS_IN - p.def.length && a < PASS_ON) return { pass: p, a, b };
    }
    return null;
  }

  /** As `ringRaw`, with the line's wander (the noise read along the ring, so a spur runs straight back into the rock). */
  ring(): number {
    const w = this.ringRaw();
    if (w > LAND_HANDOVER + 600 || w < -1500) return w;
    // Along the ring: v on the sides, u along the back wall, blended round the corners.
    const along = Math.abs(this.v) > this.half * 0.8 ? this.u * Math.sign(this.v) : this.v;
    return w + this.noise.fbm2(along / 2400 - 2.3, 1.9, 2) * 320 + this.noise.fbm2(along / 520 + 6.6, -3.1, 2) * 70;
  }

  /** How far outside the land or its sea (m, negative inside): the ring, or past the coast the widening gulf. */
  private region(w: number): number {
    const out = this.u - this.coastU;
    return out > 0 ? Math.min(w, Math.abs(this.v) - this.half - GULF - out) : w;
  }

  /** The continent field at (x, z), given the world's own `c` there. */
  continentField(x: number, z: number, c: number): number {
    const w = this.look(x, z), o = this.region(w);
    if (o >= LAND_HANDOVER) return c;
    const own = clamp((this.coastAt(this.v) - this.u) / RUN, -1, 1);
    return lerp(own, c, smoothstep(LAND_OWN, LAND_HANDOVER, o));
  }

  /** The range field at (x, z), given the world's own `r`: none on the land and the sea, the ring's mountains round it. */
  rangeField(x: number, z: number, r: number): number {
    const w = this.look(x, z), o = this.region(w);
    if (o >= HANDOVER) return r;
    const ring = smoothstep(0, 1500, w) * this.cape();
    return lerp(ring, r, smoothstep(OWN, HANDOVER, o));
  }

  /** The relief (0 gentle … 1 rugged) at (x, z), given the world's own: a calm floor, rougher towards the mountains. */
  reliefField(x: number, z: number, relief: number): number {
    const w = this.look(x, z), o = this.region(w);
    if (o >= OWN) return relief;
    let own = lerp(this.def.relief[0], this.def.relief[1], smoothstep(-this.half * 0.9, -300, w));
    // A pass's valley runs up through calm country (no ridge of the hills across it).
    const at = this.passAt(x, z);
    if (at) own = lerp(own, this.def.relief[0], 1 - smoothstep(at.pass.def.half, at.pass.def.half + 40, Math.abs(at.b)));
    return lerp(own, relief, smoothstep(0, OWN, o));
  }

  /** How much the ring stands at the last `frame` point: whole along the land, tapering out on the headlands. */
  private cape(): number {
    return 1 - smoothstep(CAPE[0], CAPE[1], this.u - this.coastU);
  }

  /** The cliff's height along the ring here (m), varied over kilometres. */
  private wallTop(): number {
    const along = this.u + this.v;
    return lerp(this.def.wall[0], this.def.wall[1], smoothstep(-0.4, 0.4, this.noise.fbm2(along / 3200 + 8.8, -5.2, 2)));
  }

  /**
   * What the ring adds to the height at (x, z), metres: the cliff along its inside (a scree apron, then a face no
   * walker climbs) and the massif rising behind it. 0 on the land and out at sea.
   */
  rise(x: number, z: number): number {
    const w = this.look(x, z), lift = this.lift;
    if (w <= 0) return lift;
    const k = this.cape();
    if (k <= 0) return lift;
    return lift + k * (cliffProfile(w, this.wallTop(), this.def.steep, FACE_APRON, FACE_CREST) + this.def.massif * smoothstep(MASSIF_RUN[0], MASSIF_RUN[1], w));
  }

  /**
   * How far (m) (x, z) lies out past the safe water: out from the coast past `SAFE`, or out to the side past the
   * headlands' line; 0 or less within it (or on land).
   */
  offshore(x: number, z: number): number {
    this.frame(x, z);
    return Math.max(this.u - this.coastAt(this.v) - SAFE, Math.abs(this.v) - (this.half - SIDE));
  }

  /**
   * The sea's current at (x, z) (m/s, x and z into `out`): none in the safe water, then setting in towards the land's
   * middle and soon faster than any swimmer, so whoever swims out is carried back before the edge of the drawn sea.
   */
  current(x: number, z: number, out: { x: number; z: number }): { x: number; z: number } {
    const o = this.offshore(x, z);
    out.x = 0; out.z = 0;
    if (o <= 0) return out;
    // Towards a point on the coast's line inside the headlands, straight in from here.
    const v = clamp(this.v, -(this.half - SIDE - 200), this.half - SIDE - 200);
    const to = this.world(Math.min(this.u, this.coastAt(v) + SAFE * 0.5), v);
    const dx = to.x - x, dz = to.z - z, d = Math.hypot(dx, dz);
    if (d < 1e-6) return out;
    const k = (PUSH * smoothstep(0, SET, o)) / d;
    out.x = dx * k; out.z = dz * k;
    return out;
  }

  /**
   * How many times higher the sea's waves run at (x, z): 1 in the safe water, rising out past it (step 1c). Read off
   * the coast's straight mean line (`waves`), as the water shader reads it, so a swimmer rides the waves drawn.
   */
  roughness(x: number, z: number): number {
    this.frame(x, z);
    const [out, side, set, more] = this.waves();
    return 1 + more * smoothstep(-200, set, Math.max(this.u - out, Math.abs(this.v) - side));
  }

  /** The waves' rise as the water shader takes it: from where out (u, m) and from where to the side (|v|, m) they rise, over how far (m), and how many times more. */
  waves(): readonly [number, number, number, number] {
    return [this.coastU + SAFE, this.half - SIDE, SET, ROUGH - 1];
  }

  /** Whether (x, z) lies on the land inside the ring, `margin` metres in from its line. */
  inside(x: number, z: number, margin = 0): boolean {
    return this.look(x, z) < -margin;
  }

  /** How near (m) the basin's square comes to (x, z), its sea's gulf aside: for keeping islands out of its waters. */
  clearance(x: number, z: number): number {
    this.frame(x, z);
    return Math.max(this.ringRaw(), this.u - this.coastU - this.half * 2);
  }
}
