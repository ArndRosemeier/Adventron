/**
 * The player's body in the world (pure, no three.js): walking on the height field and over rock volumes,
 * blocked by rock walls and slopes too steep to climb, jumping and falling, wading and swimming, climbing
 * rock that offers holds (D56: up, down and along a face, over its top with a pull-up, letting go when spent).
 * The input says where the player wants to go; the walker decides where the body ends up.
 *
 * Facing (`yaw`) follows the humanoid's convention: the model's −z turned by yaw about +y, so yaw 0 faces
 * north (−z) and yaw π/2 faces west (−x).
 */
import { angleDiff, clamp, damp } from '@futuremagic/core';
import { caveHolds } from '../world/rockHolds';
import type { LadderGrip } from '../world/cave/dress';

/** What the walker needs to know of the world around it. */
export interface WalkWorld {
  /** Height field ground, metres. */
  height(x: number, z: number): number;
  /** Rock volumes with their ground as a signed distance (positive in air); null away from them. */
  rockSurface(x: number, y: number, z: number): number | null;
  /**
   * The water surface the body at (x, y, z) is in or over (`y`: its feet), or null where there is none. Overland it depends on
   * (x, z) alone and `y` is ignored; in a cave, where pools lie under ledges and streams over them, the answer is the surface of
   * the water that holds that height.
   */
  waterLevel(x: number, y: number, z: number): number | null;
  /**
   * Built floors to stand on (steps, porches), world y, or null: climbed a step at a time, unlike a steep slope. With
   * `y` (the feet's height) a floor that has another over it (a ship's cabin under its castle's deck) is the one a step
   * over the feet or below; a floor high over the feet may be left out (a deck over a swimmer is not under them).
   */
  floor?(x: number, z: number, y?: number): number | null;
  /** What the camera keeps clear of, if not `rockSurface` (a building one is in: its doorway shut too, so the camera stays in the room). */
  sightSurface?(x: number, y: number, z: number): number | null;
  /**
   * The room a body with its feet at (x, y, z) stands in, by its floor and its ceiling (world y), or null out of doors:
   * the camera keeps between them instead of being pulled in to the head.
   */
  roomAt?(x: number, y: number, z: number): { readonly floor: number; readonly ceiling: number } | null;
  /** Walls (buildings, furniture): does a body of radius `r` at (x, z), its feet at `y` (the storey it is on), touch one? */
  wall?(x: number, z: number, r: number, y?: number): boolean;
  /** The water's own current at (x, z), m/s (the sea far out pushing back, plan A10): it carries a swimmer along. */
  current?(x: number, z: number): { readonly x: number; readonly z: number };
  /** A rock face with holds to climb by at (x, z): the way into it (a unit vector); null where none (D56). */
  climbable?(x: number, z: number): { readonly nx: number; readonly nz: number } | null;
  /** The rock itself offers holds wherever it stands as a wall (a cave's broken rock): climbed by its faces in `rockSurface`. */
  rockHolds?(): boolean;
  /** Where (x, y, z) takes hold of a ladder (a winze's, in a mine), or null: climbed without tiring, quicker than a rock face, and carried by the ladder itself. */
  ladderAt?(x: number, y: number, z: number): LadderGrip | null;
  /**
   * Living bodies (foes, wardens): does a body of radius `r` at (x, z), feet at `y`, press into one? One already
   * touching where the asker stands now, (ax, az), lets it go, so a walker is never stuck in another. With `bigger`, only bodies of
   * at least that radius count (the camera keeps out of a giant, not out of every wolf).
   */
  bodies?(x: number, z: number, r: number, y: number, ax: number, az: number, bigger?: number): boolean;
}

/** What the player wants this frame. */
export interface WalkIntent {
  /** Forward (+1) and back (−1), relative to `heading`. */
  forward: number;
  /** Right (+1) and left (−1). */
  strafe: number;
  /** Which way "forward" is (rad, the yaw convention above): usually the facing. */
  heading: number;
  /** Walk instead of run. */
  walk: boolean;
  /** Jump on land; rise while swimming. */
  up: boolean;
  /** Dive while swimming. */
  down: boolean;
  /** Where the camera looks, up or down (rad, up positive): swimming forward, a look well down dives and well up rises. */
  look?: number;
  /** How much of its speed the ground lets it make (0..1; a horse off the road). Default 1. */
  pace?: number;
}

/** `climb`: on a rock face; `pull`: pulling up over its top. */
/** How far down (and up) the camera must look for a swimmer going forward to dive (rise), rad: past a third-person look down at the hero. */
const DIVE_LOOK = 0.55, RISE_LOOK = 0.3;

export type WalkMode = 'ground' | 'air' | 'swim' | 'climb' | 'pull';

/** Speeds (m/s) and the body of something that walks (the hero's, a horse's in game/horse.ts). */
export interface WalkSpec {
  run: number; walk: number; back: number; swim: number; swimSlow: number; jump: number; gravity: number;
  height: number; radius: number; step: number; snap: number; maxSlope: number;
  /** How quickly the speed answers the input on the ground (1/s). */
  grip: number;
  /** Climbing speed up a face (m/s); none: it does not climb. */
  climb?: number;
}

/** Seconds to pull up over the top of a face (as @futuremagic/figure's ledge). */
export const PULL_UP = 1.5;

/** The yaw (the convention above) that faces along (dx, dz). */
export const yawTowards = (dx: number, dz: number): number => Math.atan2(-dx, -dz);
/** The top of a face comes to this share of the body's height over the feet when the pull-up starts. */
const PULL_RISE = 0.5;
/** The body hangs this far off the face (m). */
const OFF_FACE = 0.35;
/**
 * In a cave the body leans out from the face around a bulge or a lip over its head, up to this far off it (m), and looks for the
 * face this far in front of where it hangs (m): broken rock is climbed by whatever stands out of it (D56), not only a clean wall.
 */
const LEAN_MOST = 0.95, ROCK_REACH = 1.6;
/** How far along a cave's face (m), either way, a climber under a roof or a shelf looks for where the way up is free. */
const ASIDE_MOST = 1.2;
/** A floor this little under the ground (a deck's end let into the road) is still the floor one walks on, m. */
const FLUSH = 0.08;
/** How far off a cave's face (m) a climber hangs by the hands from a ledge's lip that juts out over it. */
const HANG_MOST = 1.6;
/** Seconds of pushing on a face without moving before the climber lets go of it. */
export const CLIMB_STUCK = 2.5;
/** Metres a climber must get from where it was to count as getting somewhere. */
const CLIMB_GOT_ON = 0.12;
/** In a cave the pull-up looks for the top up to this far in past the face (m). */
const PULL_REACH = 1.4;
/** Pushing into a climbable face this long starts a climb (s): no climb by brushing past. */
const GRIP_ON = 0.25;
/** The highest ledge in a cave the body hops up on (m): a jump rises about a metre, and the feet go over an edge within a step of its top. */
const HOP = 1.3;
/**
 * How far a swimming body ducks to get under a lower roof ahead (m), at most, tried a hand apart from the least: a
 * lintel, or a drowned way's mouth under the water of a chamber with air (swum at the surface, its roof well under it).
 */
const DUCK_MOST = 3.5, DUCK_STEP = 0.15;

/** The hero's. */
export const WALK: WalkSpec = {
  run: 5.2,
  walk: 1.7,
  /** Backwards is slower. */
  back: 0.6,
  swim: 2.3,
  swimSlow: 1.1,
  jump: 4.6,
  gravity: 9.81,
  /** Height of the body, metres (the hero sets its own). */
  height: 1.78,
  radius: 0.32,
  /** Steps up to this high are walked; drops up to `snap` are followed without falling. */
  step: 0.45,
  snap: 0.5,
  /** Ground steeper than this (rise over run) cannot be walked up. */
  maxSlope: 1.25,
  grip: 12,
  /** Metres a second up a face: the pace of the motion-capture climb (render/hero/clips.ts CLIMB_CUTS), a step a rung or so, two a second or a little more. */
  climb: 0.6,
};

export class Walker {
  readonly pos = { x: 0, y: 0, z: 0 };
  readonly vel = { x: 0, y: 0, z: 0 };
  /** Facing (rad). */
  yaw = 0;
  mode: WalkMode = 'ground';
  /** Body height, metres. */
  height: number;
  /** How long (s) the body has been asked to walk on the ground and has not got anywhere. */
  stuckFor = 0;
  /** Climbing: the way into the face (unit), the feet's height where the climb began, how far off it the body hangs (m), and the pull-up's way. */
  readonly face = { nx: 0, nz: 0, from: 0, off: OFF_FACE };
  readonly pull = { t: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };
  /** Climbing costs strength: asked each climbing frame with the effort (0..1); false: spent, the body lets go. */
  tire: ((dt: number, effort: number) => boolean) | null = null;
  /** Metres the body fell before it last landed (the game reads it, hurts, and sets it back to 0). */
  fell = 0;
  /** Highest point of the fall under way. */
  private airTop = -Infinity;
  /** How long it has pushed into a climbable face. */
  private pushing = 0;
  /** On a cave's face under rock it cannot climb past: the way along the face (1 right, -1 left) it works round it, 0 none. */
  private aside = 0;
  /** How long it has pushed on a face without getting anywhere. */
  private stuckOnFace = 0;
  /** Where the body was on the face when that count began. */
  private readonly faceAnchor = { x: NaN, y: NaN, z: NaN };

  constructor(private readonly world: WalkWorld, readonly spec: WalkSpec = WALK) {
    this.height = spec.height;
  }

  /** Stand at a point, on whatever ground is there (or float, in deep water). */
  place(x: number, z: number, y?: number): void {
    const g = this.support(x, z, y ?? 1e5);
    this.pos.x = x; this.pos.z = z; this.pos.y = y ?? g;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.stuckFor = 0;
    this.mode = this.pos.y > g + 0.05 ? 'air' : 'ground';
    this.settleInWater();
  }

  /**
   * The ground under a point: the height field, or the top of rock found going down from a step above
   * `y` (so the walker can stand on an arch and walk under it).
   */
  support(x: number, z: number, y: number): number {
    const h = Math.max(this.world.height(x, z), this.world.floor?.(x, z, y) ?? -Infinity);
    let s = y + this.spec.step;
    if (s <= h) return h;
    for (let i = 0; i < 48; i++) {
      const d = this.world.rockSurface(x, s, z);
      if (d === null) return h;
      if (d < 0.03) return Math.max(h, s - d);
      s -= Math.max(0.03, d * 0.9);
      if (s <= h) return h;
    }
    return Math.max(h, s);
  }

  /** Whether a built floor at (x, z) stands over the height field there (one walks on it, not on the land below). */
  private onFloor(x: number, z: number): boolean {
    const f = this.world.floor?.(x, z) ?? null;
    return f !== null && f >= this.world.height(x, z) - FLUSH;
  }

  /** How deep the body is in a wall at (x, z), feet at y (m; 0: clear): its radius less the widest that is clear there. */
  private wallDepth(x: number, y: number, z: number): number {
    const w = this.world.wall, r = this.spec.radius;
    if (!w || !w(x, z, r, y)) return 0;
    let lo = 0, hi = r;
    for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (w(x, z, m, y)) hi = m; else lo = m; }
    return r - lo;
  }

  /** Whether the body would be in rock at (x, z) with its feet at y. */
  private bodyInRock(x: number, y: number, z: number): boolean {
    if (this.world.wall?.(x, z, this.spec.radius, y)) return true;
    if (this.world.bodies?.(x, z, this.spec.radius, y, this.pos.x, this.pos.z)) return true;
    return this.clearance(x, y, z) < this.spec.radius;
  }

  /** How far the body's middle is from rock at (x, z), its feet at y (less than its radius: it is in it). */
  private clearance(x: number, y: number, z: number): number {
    let c = Infinity;
    for (const k of [0.75, 1.3, this.height - this.spec.radius]) {
      const d = this.world.rockSurface(x, y + k, z);
      if (d !== null) c = Math.min(c, d);
    }
    return c;
  }

  /** Where the water surface is, if the body is in it deep enough to swim; else null. */
  private swimLevel(x: number, z: number, feet: number): number | null {
    const w = this.world.waterLevel(x, feet, z);
    return w !== null && w > feet + this.height * 0.6 ? w : null;
  }

  /** The feet's height when floating at the surface (treading water, the head out; swimming, the back at the surface). */
  private floatAt(level: number): number {
    return level - this.height * 0.56;
  }

  private settleInWater(): void {
    const w = this.swimLevel(this.pos.x, this.pos.z, this.pos.y);
    if (w !== null) {
      this.mode = 'swim';
      // Up to the surface, or as far as the rock over the head lets it (a drowned way's roof).
      const p = this.pos, top = this.floatAt(w);
      while (p.y < top) {
        const y = Math.min(top, p.y + 0.1), over = this.world.rockSurface(p.x, y + this.height, p.z);
        if (over !== null && over < 0.1) break;
        p.y = y;
      }
    }
  }

  step(intent: WalkIntent, dt: number): void {
    dt = Math.min(dt, 0.1);
    if (this.mode === 'climb' || this.mode === 'pull') { this.climbStep(intent, dt); return; }
    const p = this.pos, v = this.vel;
    const swim = this.mode === 'swim';
    // What the input asks for, in world xz.
    const sh = Math.sin(intent.heading), ch = Math.cos(intent.heading);
    let fx = -sh * intent.forward + ch * intent.strafe, fz = -ch * intent.forward - sh * intent.strafe;
    const len = Math.hypot(fx, fz);
    if (len > 1) { fx /= len; fz /= len; }
    const speed = (swim ? (intent.walk ? this.spec.swimSlow : this.spec.swim) : intent.walk ? this.spec.walk : this.spec.run) * (intent.forward < 0 ? this.spec.back : 1) * (intent.pace ?? 1);
    // Quick to answer on the ground, slow to change course in the air, smooth in the water.
    const a = damp(this.mode === 'ground' ? this.spec.grip : swim ? 3.5 : 1.2, dt);
    // A swimmer goes where the water carries it as well as where it swims.
    const flow = swim ? this.world.current?.(p.x, p.z) : undefined;
    v.x += (fx * speed + (flow?.x ?? 0) - v.x) * a;
    v.z += (fz * speed + (flow?.z ?? 0) - v.z) * a;

    // Across: blocked by rock (try each axis alone, to slide along a wall) and by too steep a slope. A body
    // already in something (placed against a tree) may move, so it can walk out.
    const stuck = this.bodyInRock(p.x, p.y, p.z), held = stuck ? this.clearance(p.x, p.y, p.z) : Infinity;
    const walled = stuck ? this.wallDepth(p.x, p.y, p.z) : 0;
    const tryMove = (nx: number, nz: number): boolean => {
      // Swimming under a roof that comes lower ahead (a drowned way's lintel, a tunnel narrowing up to its roof):
      // the body ducks under it, also when it already brushes the rock (floated up into the top of a way).
      if (this.mode === 'swim' && this.bodyInRock(nx, p.y, nz)) {
        for (let d = 0.1; d <= DUCK_MOST; d += DUCK_STEP) {
          if (this.bodyInRock(nx, p.y - d, nz) || p.y - d < this.support(nx, nz, p.y - d)) continue;
          p.y -= d; p.x = nx; p.z = nz;
          return true;
        }
        if (!stuck) return false;
      }
      // Out, not further in (else it walks into the rock and up its face, or into the wall itself), unless going down
      // a step (the body sinks as it moves on: a tall head under a low edge on the way down a stair).
      if (stuck && this.clearance(nx, p.y, nz) < held - 1e-4 && !(this.mode === 'ground' && this.floorAhead(nx, nz) < p.y - 0.01)) return false;
      // In a wall (a ship's rail or hull that moved onto it): out of it, never on through it.
      if (stuck && walled > 0 && this.wallDepth(nx, p.y, nz) > walled + 1e-3) return false;
      // Going down a step the body sinks as it moves on, so the head is tested at the lower floor too
      // (else a tall body under a low edge climbs a stair it can never come down again).
      if (!stuck && this.bodyInRock(nx, p.y, nz)) {
        const ahead = this.mode === 'ground' ? this.floorAhead(nx, nz) : p.y;
        if (ahead >= p.y - 1e-3) return false;
        // Sinking up to a step (not into the step ahead's own block, nor deeper than the floor ahead).
        const low = Math.max(ahead, p.y - this.spec.step);
        if ([this.support(nx, nz, p.y), (p.y + low) / 2, low].every((y) => y >= p.y - 1e-3 || this.bodyInRock(nx, y, nz))) return false;
      }
      // In the air the body goes over an edge only with its feet near the top (a step under them): never lifted
      // onto a ledge it did not jump high enough for (the knees clear of it, the feet still under it).
      if (this.mode === 'air' && this.support(nx, nz, p.y) > p.y + this.spec.step) return false;
      if (this.mode === 'ground') {
        const run = Math.hypot(nx - p.x, nz - p.z);
        const rise = this.support(nx, nz, p.y) - p.y;
        if (run > 1e-6 && rise > this.spec.step && rise / run > this.spec.maxSlope) return false;
        // The height field alone is too steep here (a step up of slope, not a ledge), unless a floor stands
        // over it (a bridge's deck over a brook's steep bank).
        // Steep is steep whichever way one goes up it (no zigzag up a cliff): the ground's own slope there. Up a face
        // twice as steep as is walked, no slant at all (else a long traverse at a gentle slant still crept up a cliff).
        // (From a deck over that bank: the rise from the deck, not from the bank under it.)
        const hf = this.world.height(nx, nz) - Math.max(this.world.height(p.x, p.z), this.onFloor(p.x, p.z) ? p.y : -Infinity);
        if (run > 1e-6 && hf > 0 && (hf / run > this.spec.maxSlope || (hf / run > this.spec.maxSlope * 0.25 ? this.groundSlope(nx, nz) > this.spec.maxSlope : hf > run * 0.02 && this.groundSlope(nx, nz) > this.spec.maxSlope * 2)) && this.world.rockSurface(nx, p.y, nz) === null && !this.onFloor(nx, nz)) return false;
      }
      p.x = nx; p.z = nz;
      return true;
    };
    const nx = p.x + v.x * dt, nz = p.z + v.z * dt, x0 = p.x, z0 = p.z;
    if (!tryMove(nx, nz)) {
      if (tryMove(nx, p.z)) v.z = 0;
      else if (tryMove(p.x, nz)) v.x = 0;
      else { v.x = 0; v.z = 0; }
    }
    const asked = this.mode === 'ground' && len > 0.3;
    this.stuckFor = asked && Math.hypot(p.x - x0, p.z - z0) < speed * len * dt * 0.1 ? this.stuckFor + dt : 0;
    // Walking into the foot of a ladder, facing up it: onto it.
    if (this.mode === 'ground' && intent.forward > 0.5 && this.boardLadder(-sh, -ch)) return;
    // Pushing on into a face with holds: onto it.
    if (asked && intent.forward > 0.5 && this.stuckFor > 0 && this.spec.climb && (this.world.climbable || this.inRock())) {
      this.pushing += dt;
      if (this.pushing >= GRIP_ON && (this.gripFace(-sh, -ch) || this.hopLedge(-sh, -ch))) return;
    } else this.pushing = 0;

    // Up and down.
    const ground = this.support(p.x, p.z, p.y);
    if (this.mode === 'ground') {
      if (intent.up) { v.y = this.spec.jump; this.mode = 'air'; }
      else if (ground >= p.y - this.spec.snap) { p.y = ground; v.y = 0; }
      else this.mode = 'air';
    }
    if (this.mode === 'air') {
      v.y -= this.spec.gravity * dt;
      const ny = p.y + v.y * dt;
      // The head stops at rock above.
      const above = this.world.rockSurface(p.x, ny + this.height, p.z);
      if (v.y > 0 && above !== null && above < 0.1) v.y = 0;
      else p.y = ny;
      this.airTop = Math.max(this.airTop, p.y);
      if (p.y <= ground) {
        p.y = ground; v.y = 0; this.mode = 'ground';
        this.fell = Math.max(0, this.airTop - p.y);
        this.airTop = -Infinity;
      }
    }
    const level = this.world.waterLevel(p.x, p.y, p.z);
    if (this.mode !== 'swim') {
      const w = this.swimLevel(p.x, p.z, p.y);
      if (w !== null) { this.mode = 'swim'; v.y *= 0.3; }
    } else {
      const top = level === null ? -Infinity : this.floatAt(level);
      // Up and down by choice; otherwise the body floats up to the surface.
      // (Swimming forward, the camera's look steers too: well down dives, well up rises, level holds the depth.)
      const looked = intent.look !== undefined && intent.forward > 0 ? (intent.look < -DIVE_LOOK ? -1 : intent.look > RISE_LOOK ? 1 : 0) : null;
      const want = intent.up || this.surfacing ? 1.4 : intent.down || looked === -1 ? -1.4 : looked === 1 ? 1.4 : p.y < top - 0.05 && looked !== 0 ? 0.8 : 0;
      v.y += (want - v.y) * damp(4, dt);
      // Under a roof (a drowned cave's): the head stops at the rock, in the air caught under it if there is any.
      // (The whole body, not only the head's top: a way narrows up to its roof, and a body floated up into that is held.)
      const roof = v.y > 0 ? this.world.rockSurface(p.x, p.y + v.y * dt + this.height, p.z) : null;
      if ((roof !== null && roof < 0.1) || (v.y > 0 && !this.bodyInRock(p.x, p.y, p.z) && this.bodyInRock(p.x, p.y + v.y * dt, p.z))) v.y = 0;
      p.y = Math.min(top, p.y + v.y * dt);
      if (p.y <= ground) { p.y = ground; v.y = Math.max(0, v.y); }
      // Out of the water once the ground is high enough to wade.
      if (level === null || ground > level - this.height * 0.55) { this.mode = 'ground'; p.y = Math.max(p.y, ground); v.y = 0; }
    }
    v.y = clamp(v.y, -50, 20);
  }

  /** The floor a body's width on from (nx, nz), going there from where it stands: the step down it is about to take. */
  private floorAhead(nx: number, nz: number): number {
    const p = this.pos, run = Math.hypot(nx - p.x, nz - p.z), k = run > 1e-6 ? this.spec.radius / run : 0;
    return this.support(nx + (nx - p.x) * k, nz + (nz - p.z) * k, p.y);
  }

  /** The ground's slope at (x, z) (rise over run, either way). */
  private groundSlope(x: number, z: number): number {
    const d = 0.4, h = this.world.height.bind(this.world);
    return Math.hypot(h(x + d, z) - h(x - d, z), h(x, z + d) - h(x, z - d)) / (2 * d);
  }

  /**
   * The face's foot point at the feet's height `y`, along the way in (nx, nz) from (x, z): where the ground
   * crosses `y` within a few metres either way. Null where it does not (over the top, or off the face).
   */
  private faceAt(x: number, z: number, y: number, nx: number, nz: number): [number, number] | null {
    // In rock (a cave): where the rock begins at the knees (a narrow way: not as far as its other wall).
    const rock = this.inRock();
    const above = rock ? (t: number) => -(this.world.rockSurface(x + nx * t, y + 0.5, z + nz * t) ?? -1) : (t: number) => this.world.height(x + nx * t, z + nz * t) - y;
    let lo = rock ? -1.2 : -3, hi = rock ? 1.2 : 3;
    if (above(lo) > 0 || above(hi) < 0) return null;
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (above(m) > 0) hi = m; else lo = m; }
    const t = (lo + hi) / 2;
    return [x + nx * t, z + nz * t];
  }

  /** Whether the walker climbs the rock's own faces (a cave's), not the height field's. */
  private inRock(): boolean {
    return !!this.world.rockHolds?.();
  }

  /**
   * Holds at (x, z) with the feet at y: the way into the face. Out of doors the land's climbable faces; in a cave the
   * rock wherever it stands as a wall within reach (not a floor, nor a roof over the head).
   */
  private holds(x: number, z: number, y: number): { nx: number; nz: number } | null {
    if (!this.inRock()) return this.world.climbable?.(x, z) ?? null;
    return caveHolds((px, py, pz) => this.world.rockSurface(px, py, pz) ?? -1, x, z, y);
  }

  /** Onto the climbable face ahead (dx, dz: the way the body pushes), if it is one; whether it got on. */
  private gripFace(dx: number, dz: number): boolean {
    if (this.inRock()) return this.gripRock(dx, dz);
    const p = this.pos, r = this.spec.radius + 0.3, fx = p.x + dx * r, fz = p.z + dz * r;
    const c = this.holds(fx, fz, p.y);
    if (!c || c.nx * dx + c.nz * dz < 0.5) return false;
    // A face, not a step or a bank one walks up: too steep a slope.
    if (this.groundSlope(fx, fz) <= this.spec.maxSlope) return false;
    const at = this.faceAt(p.x, p.z, p.y + 0.4, c.nx, c.nz);
    if (!at) return false;
    this.mode = 'climb';
    this.face.nx = c.nx; this.face.nz = c.nz; this.face.from = p.y; this.face.off = OFF_FACE;
    p.y += 0.4;
    p.x = at[0] - c.nx * OFF_FACE; p.z = at[1] - c.nz * OFF_FACE;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.yaw = Math.atan2(-c.nx, -c.nz);
    this.pushing = 0;
    return true;
  }

  /**
   * In a cave, onto the rock ahead (dx, dz): wherever it stands as a wall up past the chest, at whatever angle the body
   * meets it (D56: a cave's broken rock is climbable). The holds are asked on the face itself, not a body's width on
   * (which lies inside the rock when the body stands at the wall). Whether it got on.
   */
  private gripRock(dx: number, dz: number): boolean {
    const p = this.pos, y = p.y + 0.4;
    const hit = this.rockAhead(p.x, p.z, y, dx, dz, [0.5, 1.1], this.spec.radius + 0.6);
    if (!hit) return false;
    const fx = p.x + dx * hit.t, fz = p.z + dz * hit.t;
    const c = this.holds(fx - dx * 0.2, fz - dz * 0.2, y) ?? (hit.t < this.spec.radius + 0.6 ? { nx: dx, nz: dz } : null);
    if (!c || c.nx * dx + c.nz * dz < 0.3) return false;
    // A face, not a step: rock up past the chest, near the face.
    if (!this.rockAhead(p.x, p.z, p.y, dx, dz, [1.3], hit.t + 0.5)) return false;
    const off = this.leanOff(fx, fz, y, c.nx, c.nz);
    if (off === null) return false;
    this.mode = 'climb';
    this.face.nx = c.nx; this.face.nz = c.nz; this.face.from = p.y; this.face.off = off;
    p.y = y;
    p.x = fx - c.nx * off; p.z = fz - c.nz * off;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.yaw = Math.atan2(-c.nx, -c.nz);
    this.pushing = 0;
    return true;
  }

  /**
   * The rock in front of (x, z) along (nx, nz), feet at y: the nearest of the heights `at` (over the feet) where rock begins,
   * from a little behind the body up to `reach` metres on, and its distance `t`. Null where there is none within reach.
   */
  private rockAhead(x: number, z: number, y: number, nx: number, nz: number, at: readonly number[], reach: number): { t: number } | null {
    let best = Infinity;
    for (const h of at) {
      // (From where the body is clear of it: a bulge already at the body is passed over, not taken for the face.)
      let t0 = -0.4;
      while (t0 < reach && this.rockOn(x, y + h, z, nx, nz, t0) < 0) t0 += 0.1;
      for (let t = t0; t <= reach && t < best; t += 0.1) {
        if (this.rockOn(x, y + h, z, nx, nz, t) >= 0) continue;
        let lo = t - 0.1, hi = t;
        for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (this.rockOn(x, y + h, z, nx, nz, m) < 0) hi = m; else lo = m; }
        best = Math.min(best, lo);
        break;
      }
    }
    return best < Infinity ? { t: best } : null;
  }

  /** The rock's surface distance `t` metres along (nx, nz) from (x, y, z) (negative: in rock; outside the world's rock: rock). */
  private rockOn(x: number, y: number, z: number, nx: number, nz: number, t: number): number {
    return this.world.rockSurface(x + nx * t, y, z + nz * t) ?? -1;
  }

  /**
   * How far off a cave's face at (fx, fz) the body hangs, feet at y, facing in along (nx, nz): close in where it fits, leaning
   * out round a bulge or under a lip where the head or the chest would be in the rock. Null where it does not fit even leaning out.
   */
  private leanOff(fx: number, fz: number, y: number, nx: number, nz: number, most = LEAN_MOST): number | null {
    for (let off = OFF_FACE; off <= most + 1e-6; off += 0.1) {
      const x = fx - nx * off, z = fz - nz * off;
      const head = this.world.rockSurface(x, y + this.height + 0.05, z) ?? 1;
      if (head >= 0.1 && this.clearance(x, y, z) >= this.spec.radius * 0.6) return off;
    }
    return null;
  }

  /**
   * Onto the ladder at the foot of a winze, when facing up it or facing its foot (dx, dz: the way the body pushes); whether it got on. The hero comes in
   * from the drift beside the foot as well as along the slope; the climb then draws the body onto the rails (a step to the side, seen).
   */
  private boardLadder(dx: number, dz: number): boolean {
    const p = this.pos, g = this.world.ladderAt?.(p.x, p.y, p.z);
    if (!g || !g.foot) return false;
    const tx = g.x - p.x, tz = g.z - p.z, tl = Math.hypot(tx, tz) || 1;
    if (g.nx * dx + g.nz * dz < 0.5 && (tx * dx + tz * dz) / tl < 0.5) return false;
    this.mode = 'climb';
    this.face.nx = g.nx; this.face.nz = g.nz; this.face.from = p.y;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.yaw = Math.atan2(-g.nx, -g.nz);
    this.pushing = 0;
    return true;
  }

  /**
   * In a cave, pushing on into rock that is too high to step and too low to climb (a ledge, a rough steep ramp of the
   * floor): the body hops up on it, seen as a jump. Whether it did.
   */
  private hopLedge(dx: number, dz: number): boolean {
    if (!this.inRock() || this.mode !== 'ground') return false;
    const p = this.pos, r = this.spec.radius + 0.25, fx = p.x + dx * r, fz = p.z + dz * r;
    const top = this.support(fx, fz, p.y + HOP - this.spec.step);
    if (top <= p.y + this.spec.step || top > p.y + HOP || this.bodyInRock(fx, top, fz)) return false;
    this.mode = 'air';
    this.vel.y = this.spec.jump;
    this.airTop = p.y;
    this.pushing = 0;
    return true;
  }

  /** Let go of the face: falling, pushed off it a little. */
  private letGo(): void {
    this.mode = 'air';
    this.airTop = this.pos.y;
    this.vel.x = -this.face.nx * 1.2; this.vel.z = -this.face.nz * 1.2; this.vel.y = 0;
  }

  /** On a face (climbing up, down or along it as the keys say) or pulling up over its top. */
  private climbStep(intent: WalkIntent, dt: number): void {
    const p = this.pos;
    this.vel.x = this.vel.y = this.vel.z = 0;
    if (this.mode === 'pull') {
      const q = this.pull;
      q.t += dt / PULL_UP;
      const u = Math.min(1, q.t), up = Math.min(1, u / 0.6), over = Math.max(0, (u - 0.4) / 0.6);
      p.x = q.x0 + (q.x1 - q.x0) * over; p.z = q.z0 + (q.z1 - q.z0) * over; p.y = q.y0 + (q.y1 - q.y0) * up;
      if (u >= 1) { this.mode = 'ground'; p.y = this.support(p.x, p.z, p.y); }
      return;
    }
    // Spent, or jumping off: let go.
    const moving = Math.abs(intent.forward) > 0.1 || Math.abs(intent.strafe) > 0.1;
    const ladder = this.world.ladderAt?.(p.x, p.y, p.z) ?? null;
    if (intent.up || (!ladder && this.tire && !this.tire(dt, moving ? 1 : 0.35))) { this.letGo(); return; }
    // Pushed on the face for a while and gone nowhere (no hold, no top, no way round in reach): it lets go, so no face in any
    // world holds a climber who does not know to jump off it.
    // (Turning counts as pushing: one turning away from a face wants off it. Gone nowhere is measured from where the count
    // began, not frame to frame, so a body that trembles in place on the face is not going anywhere; a pause between keys
    // does not start the count anew, only getting somewhere does.)
    const turning = Math.abs(angleDiff(intent.heading, this.yaw)) > 1e-4;
    this.climbFace(intent, ladder, dt);
    const A = this.faceAnchor;
    if (this.mode !== 'climb' || Math.abs(p.x - A.x) + Math.abs(p.y - A.y) + Math.abs(p.z - A.z) > CLIMB_GOT_ON) { A.x = p.x; A.y = p.y; A.z = p.z; this.stuckOnFace = 0; }
    else if ((moving || turning) && (this.stuckOnFace += dt) > CLIMB_STUCK) { this.stuckOnFace = 0; this.letGo(); }
  }

  /** One step on the face as the keys say: up, down, along, over its top or off at its foot. */
  private climbFace(intent: WalkIntent, ladder: LadderGrip | null, dt: number): void {
    const p = this.pos, F = this.face;
    const v = ladder ? Math.max(1.1, this.spec.climb ?? 0.8) : (this.spec.climb ?? 0.8);
    const rock = this.inRock() && !ladder;
    if (rock) { this.climbRock(intent, v, dt); return; }
    // The feet on the face again after the move: up or down, and along it (right of one facing it: (-nz, nx)).
    const y = p.y + intent.forward * v * dt;
    const ax = p.x + F.nx * OFF_FACE - F.nz * intent.strafe * v * 0.7 * dt, az = p.z + F.nz * OFF_FACE + F.nx * intent.strafe * v * 0.7 * dt;
    // Over the top: the ground just in from the face is up at the waist (where the hands go flat on it and
    // the body pushes up: @futuremagic/figure's ledge, so the pull-up starts where the climb left the feet)
    // and walkable.
    const inCave = this.inRock(), tx = ax + F.nx * 0.9, tz = az + F.nz * 0.9;
    const top = inCave ? this.support(tx, tz, y + PULL_RISE * this.height) : this.world.height(tx, tz);
    // In a cave the ledge's top is where the body fits (stood up on it, clear of the roof).
    const over = inCave ? top > y && !this.bodyInRock(tx, top, tz) : this.groundSlope(tx, tz) <= this.spec.maxSlope;
    if (intent.forward > 0 && (!ladder || ladder.head) && top - y < PULL_RISE * this.height && over) {
      this.pullOver(tx, top, tz);
      return;
    }
    // Down to the foot: off onto the ground.
    const back = this.support(p.x - F.nx * 0.3, p.z - F.nz * 0.3, y);
    if (intent.forward < 0 && back >= y - 0.25 && (inCave || this.groundSlope(p.x, p.z) <= this.spec.maxSlope * 1.5)) {
      this.mode = 'ground';
      p.y = this.support(p.x, p.z, y);
      return;
    }
    // On a ladder the rails carry the climber, whatever the rock beside them is like (a thin wall, a niche): along its line.
    const rung = ladder && this.world.ladderAt?.(p.x, y, p.z);
    if (rung) {
      F.nx = rung.nx; F.nz = rung.nz; F.off = OFF_FACE;
      const k = damp(14, dt);
      p.x += (rung.x - rung.nx * OFF_FACE - p.x) * k; p.z += (rung.z - rung.nz * OFF_FACE - p.z) * k; p.y = y;
      this.yaw = Math.atan2(-rung.nx, -rung.nz);
      return;
    }
    const at = this.faceAt(ax, az, y, F.nx, F.nz);
    const c = at && (inCave ? this.holds(at[0] - F.nx * 0.2, at[1] - F.nz * 0.2, y) : this.holds(at[0] + F.nx * 0.2, at[1] + F.nz * 0.2, y));
    // No holds at the chest, but a ledge above within the arms' reach (the top): the hands are on its lip, and the body goes on
    // up by them to where it pulls itself over. Without this the climber hung below the lip for good (the holds end at the
    // chest, the pull-up starts at the waist).
    if ((!at || !c) && intent.forward > 0 && this.lipAbove(tx, tz, y)) { p.y = y; return; }
    // No holds there, or the head at the roof: the body stays where it is.
    if (!at || !c) return;
    if (inCave && intent.forward > 0 && (this.world.rockSurface(at[0] - c.nx * OFF_FACE, y + this.height + 0.05, at[1] - c.nz * OFF_FACE) ?? 1) < 0.1) return;
    F.nx = c.nx; F.nz = c.nz;
    p.x = at[0] - c.nx * OFF_FACE; p.z = at[1] - c.nz * OFF_FACE; p.y = y;
    this.yaw = Math.atan2(-c.nx, -c.nz);
  }

  /** From the face up over its top onto (x, top, z): the pull-up. */
  private pullOver(x: number, top: number, z: number): void {
    const p = this.pos, q = this.pull;
    this.mode = 'pull';
    q.t = 0; q.x0 = p.x; q.y0 = p.y; q.z0 = p.z; q.x1 = x; q.z1 = z; q.y1 = top;
  }

  /**
   * On a cave's rock (D56: its broken rock is climbable wherever it stands as a wall). Generous, so no hollow of the cave
   * holds the hero (Arnd 2026-11-17: in a hole, and could not climb out in any direction): the face is whatever rock is
   * nearest in front at the knee, the chest or the head, within reach; the body leans out round a bulge or under a lip
   * rather than stopping at it; the top is looked for a hand's breadth either side of an arm's length in from the face; and
   * a face that leans back (a slab) is climbed on as long as there is rock in reach.
   */
  private climbRock(intent: WalkIntent, v: number, dt: number): void {
    const p = this.pos, F = this.face;
    const y = p.y + intent.forward * v * dt;
    // Along the face (right of one facing it: (-nz, nx)).
    const bx = p.x - F.nz * intent.strafe * v * 0.7 * dt, bz = p.z + F.nx * intent.strafe * v * 0.7 * dt;
    // Over the top: a floor in front, its top up at the waist or under, where the body fits stood up on it (the nearest such,
    // from just past the face to an arm's length and more beyond it: a ledge is seldom square, nor as deep as a step).
    if (intent.forward > 0) {
      const top = this.topAhead(bx, bz, y, PULL_RISE * this.height);
      if (top) { this.pullOver(top[0], top[1], top[2]); return; }
    }
    // Down to the foot: off onto the ground.
    const back = this.support(p.x - F.nx * 0.3, p.z - F.nz * 0.3, y);
    if (intent.forward < 0 && back >= y - 0.25) {
      this.mode = 'ground';
      p.y = this.support(p.x, p.z, y);
      return;
    }
    // The face in front at the new height: the nearest rock at the knee, the chest or the head.
    const hit = this.rockAhead(bx, bz, y, F.nx, F.nz, [0.5, 1.1, this.height - 0.2], F.off + ROCK_REACH);
    if (!hit) {
      // None in reach: a ledge above within the arms' reach (its lip in the hands, the body goes on up to pull over it), else it stays.
      if (intent.forward > 0 && this.topAhead(bx, bz, y, this.height)) p.y = y;
      return;
    }
    const ax = bx + F.nx * hit.t, az = bz + F.nz * hit.t;
    // The way into the face where the hands are; where the rock does not stand as a wall there (a slab, a bulge's top) the way stays.
    const c = this.holds(ax - F.nx * 0.2, az - F.nz * 0.2, y) ?? { nx: F.nx, nz: F.nz };
    // (Turning with the face, but never round past a quarter turn in one step: a corner is gone round, not jumped.)
    const turn = c.nx * F.nx + c.nz * F.nz > 0.2 ? c : { nx: F.nx, nz: F.nz };
    let off = this.leanOff(ax, az, y, turn.nx, turn.nz);
    // Under the lip of a ledge whose top is within the arms' reach: the body hangs out from the face by the hands on the lip, out
    // as far as it must to be clear of it (eased out, not jumped), and goes on up by them to where it pulls itself over.
    if (off === null && intent.forward > 0 && this.topAhead(bx, bz, y, this.height)) {
      off = this.leanOff(ax, az, y, turn.nx, turn.nz, HANG_MOST);
      if (off !== null && off > F.off + 1e-3) {
        const out = Math.min(off - F.off, v * dt);
        F.off += out; p.x -= F.nx * out; p.z -= F.nz * out;
        return;
      }
    }
    // The head or the body would be in the rock even leaning out (a roof, a shelf over the face): climbing on up, the body works
    // along the face to where the way up is free (as far as a body's width either way, the side it chose kept until it is up), and
    // stays where it is if it is free nowhere near.
    if (off === null) {
      // (Or, with a ledge's top in the hands and room straight up, the body hauls itself over it from here: a chimney's mouth.)
      const top = intent.forward > 0 ? this.topAhead(bx, bz, y, this.height) : null;
      if (top && this.clearUp(p.x, p.y, top[1], p.z)) { this.pullOver(top[0], top[1], top[2]); return; }
      if (intent.forward > 0 && Math.abs(intent.strafe) < 0.1) this.sidestep(v, dt);
      return;
    }
    this.aside = 0;
    F.nx = turn.nx; F.nz = turn.nz; F.off = off;
    p.x = ax - turn.nx * off; p.z = az - turn.nz * off; p.y = y;
    this.yaw = Math.atan2(-turn.nx, -turn.nz);
  }

  /**
   * A floor in front of a climber hanging at (x, z) on a cave's face, feet at y, its top over the feet by less than `rise`, where the
   * body fits stood up on it: the nearest such from just past the face to past an arm's length beyond it (a ledge is seldom square,
   * nor as deep as a step). Null where there is none.
   */
  private topAhead(x: number, z: number, y: number, rise: number): [number, number, number] | null {
    const F = this.face;
    for (let d = F.off + 0.2; d <= F.off + PULL_REACH + 1e-6; d += 0.15) {
      const tx = x + F.nx * d, tz = z + F.nz * d, top = this.support(tx, tz, y + rise);
      if (top > y - 0.1 && top - y < rise && !this.bodyInRock(tx, top, tz)) return [tx, top, tz];
    }
    return null;
  }

  /** Whether the body at (x, z) has room to rise from feet at y0 to feet at y1 (its radius clear of rock at its knee, waist and head all the way, a little leeway at the start). */
  private clearUp(x: number, y0: number, y1: number, z: number): boolean {
    for (let y = y0 + 0.2; y < y1; y += 0.2) if (this.clearance(x, y, z) < this.spec.radius * 0.6) return false;
    return this.clearance(x, y1, z) >= this.spec.radius * 0.6;
  }

  /** Along a cave's face towards where the body fits a hand higher than now (`climbRock`), a step of the climb's sideways pace; whether there is such a place. */
  private sidestep(v: number, dt: number): boolean {
    const p = this.pos, F = this.face, y = p.y + 0.15, rx = -F.nz, rz = F.nx;
    const fits = (s: number): boolean => {
      const bx = p.x + rx * s, bz = p.z + rz * s, hit = this.rockAhead(bx, bz, y, F.nx, F.nz, [0.5, 1.1, this.height - 0.2], F.off + ROCK_REACH);
      return !!hit && this.leanOff(bx + F.nx * hit.t, bz + F.nz * hit.t, y, F.nx, F.nz) !== null;
    };
    if (!this.aside) for (let s = 0.15; s <= ASIDE_MOST + 1e-6 && !this.aside; s += 0.15) this.aside = fits(s) ? 1 : fits(-s) ? -1 : 0;
    if (!this.aside) return false;
    const step = this.aside * v * 0.7 * dt, bx = p.x + rx * step, bz = p.z + rz * step;
    // (Still on the face there: else the way is given up.)
    const hit = this.rockAhead(bx, bz, p.y, F.nx, F.nz, [0.5, 1.1, this.height - 0.2], F.off + ROCK_REACH);
    if (!hit) { this.aside = 0; return false; }
    p.x = bx; p.z = bz;
    return true;
  }

  /** A ledge to pull up onto at (x, z), in from the face, with its top above the feet `y` and within the arms' reach. */
  private lipAbove(x: number, z: number, y: number): boolean {
    if (!this.inRock()) {
      const top = this.world.height(x, z);
      return top > y && top - y < this.height && this.groundSlope(x, z) <= this.spec.maxSlope;
    }
    const top = this.support(x, z, y + this.height);
    return top > y && top - y < this.height && !this.bodyInRock(x, top, z);
  }

  /** The gait for the animator. */
  /** Speed over the ground, m/s. */
  get groundSpeed(): number { return Math.hypot(this.vel.x, this.vel.z); }

  /** Out of breath (game/breath.ts): swimming, the body comes up whatever is pressed. */
  surfacing = false;

  /** The head is under the water (diving): the hero holds their breath (game/breath.ts). */
  get headUnder(): boolean {
    const w = this.mode === 'swim' ? this.world.waterLevel(this.pos.x, this.pos.y, this.pos.z) : null;
    return w !== null && this.pos.y + this.height * 0.9 < w;
  }

  get gait(): 'idle' | 'walk' | 'run' | 'swim' | 'jump' | 'fall' {
    if (this.mode === 'swim') return 'swim';
    if (this.mode === 'air') return this.vel.y > 0 ? 'jump' : 'fall';
    const hs = Math.hypot(this.vel.x, this.vel.z);
    return hs < 0.15 ? 'idle' : hs < 2.6 ? 'walk' : 'run';
  }
}
