/**
 * Playing the hero (D13): WASD to move, A and D turn (and strafe while the right mouse button is held),
 * Q and E strafe, R autoruns, Shift walks, Space jumps (rises when swimming), X dives (all rebindable,
 * src/input/controls.ts). Right mouse button held:
 * mouse look, the hero turns with the camera; left button held: the camera alone orbits the hero; both
 * buttons: run forward. The wheel zooms, all the way into first person. The camera stays out of the
 * ground and the rock.
 */
import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import { clamp, damp } from '@futuremagic/core';
import type { WalkIntent, WalkWorld } from '../game/walker';
import { Keys } from '../input/controls';
import { onScreen, solidBetween, type Floors, type Solid } from './sight';

/** Turn rate of the A and D keys, rad/s. */
const TURN = 2.6;
/** Mouse look, rad per pixel. */
const LOOK = 0.0035;
/** Zoom range (m from the head); below FIRST it is first person. */
const NEAR = 0, FAR = 18, FIRST = 0.6;
/** The camera's own reach as a body (m), the radius from which a body counts as a giant's, and how far under the head the hero's feet are. */
const CAM_R = 0.3, GIANT_R = 2, HERO_EYE = 1.6;
/** In a room the camera keeps this far (m) under its ceiling and over its floor (a little past the sight margin). */
const ROOM_CLEAR = 0.4;
/** The camera keeps this far (m) from walls and rock; by a wall the hero stands closer to, as close as they are but no closer than SIGHT_LEAST (the near plane's reach). */
const SIGHT_MARGIN = 0.35, SIGHT_LEAST = 0.22;
/** How far past the free distance the camera may still be while it comes in (m): SIGHT_MARGIN less the near plane's reach. */
const SIGHT_GIVE = 0.12;
/** Backed against a wall in a room, the camera rises over the hero by up to LIFT_MOST (rad, in LIFT_STEP steps) until LIFT_ENOUGH m is free. */
const LIFT_MOST = 0.8, LIFT_STEP = 0.1, LIFT_ENOUGH = 1.8;
/**
 * In a room, the view's way out a little to either side (rad) and what each counts for (m less free per radian aside):
 * a corner met at a turn of the view brings the camera in over SOFT_TURNS' reach, about 0.1 m a degree.
 */
const SOFT_TURNS = [-0.17, -0.12, -0.08, -0.04, 0.04, 0.08, 0.12, 0.17], SOFT = 5.5;
/** A talk's view (m): this far above the aim (about eye height, under a room's wall tops), and at least this far above the hero's head. */
const TALK_UP = 0.3, TALK_OVER_HEAD = 0.1;
/** The heights tried over that (m), the first the best. */
const TALK_HEIGHTS = [0, -0.3, 0.4];
/** The head of the one talked to over the aim (their chest, m). */
const TALK_HEAD = 0.5;
/** The view looks this share of the way from the head of the one talked to towards the hero's: both in the frame, the one talked to nearer its middle. */
const TALK_LOOK = 0.3;
/**
 * The camera keeps this far (m) from walls and rock; and the heads in its frame keep within these bounds of it (-1..1
 * across and up): clear of the chat at the left (its talk's choices) and of the action bar along the bottom.
 */
const TALK_CLEAR = 0.3, TALK_FRAME_LEFT = -0.35, TALK_FRAME_RIGHT = 0.8, TALK_FRAME_LOW = -0.45, TALK_FRAME_HIGH = 0.75;
/** Half the hero's width (m), and how far (screen, -1..1) the other's head keeps clear of the hero's body beside that: not hidden behind them. */
const TALK_HERO_HALF = 0.32, TALK_APART = 0.1;
/**
 * The shots tried for a talk, best first: this far from the hero's head (m), and this far round from straight behind
 * them (rad), to their left first (the hero at the right of the frame, away from the chat), then to their right. From
 * straight behind, the hero's head (a hood, a helmet) filled the bottom middle of the frame and hid the other; from
 * close over the shoulder the hero was a dark blob at its edge.
 */
const TALK_DIST = [1.8, 2.3, 1.4, 3], TALK_ROUND = [0.95, 0.8, 1.2, 0.6];
/** Then wider ones from beside the two, where over the shoulder is walled in: this far aside of between them (m), a little to the hero's side. */
const TALK_WIDE = [2.4, 3.2, 4], TALK_WIDE_BACK = 0.8;
/** What spoils a talk's shot: a wall between the camera and a head, a head out of the frame, the hero's head hiding the other's, someone between, a post or a counter on the way. */
const TALK_HIDDEN = 100, TALK_OUT = 20, TALK_COVERED = 15, TALK_CROWDED = 10, TALK_GRAZED = 2;

/** A held shot's distances from what it shows (m; the first the best), and its heights over its floor. */
const SHOT_OFF = [2.2, 1.8, 2.7, 1.4], SHOT_UP = [1.9, 1.6, 2.2];
/** A held shot's camera this far from any wall (m); and nothing within SHOT_NEAR of it across its frame (the turns, rad). */
const SHOT_CLEAR = 0.45, SHOT_NEAR = 1.2, SHOT_EDGES = [-0.55, -0.3, 0.3, 0.55];

/** A scene played out, seen from a held camera (HeroCamera.hold). World coordinates. */
export interface Shot {
  /** What the scene is round, on its floor (a hatch, a ladder's foot): the camera's spot is chosen for it. */
  readonly round: Vector3;
  /** Where the camera looks (the hero's chest). */
  readonly at: Vector3;
  /** How much worse it is seen from the side (dx, dz) of `round` (a lid in the way, the hero's back). */
  cost?(dx: number, dz: number): number;
}

export class HeroCamera {
  /** The camera's own direction (rad): yaw as the walker's, pitch up positive. */
  yaw = 0;
  pitch = -0.18;
  /** Wanted distance from the head, and the one the camera is at (pulled in by ground and rock). */
  zoom = 5;
  private dist = 5;
  readonly keys = new Keys();
  /** Mouse look speed (times the default) and up-down inverted (from the settings). */
  mouseSpeed = 1;
  invertMouse = false;
  private on = true;
  private lmb = false;
  private rmb = false;
  private readonly eye = new Vector3();
  private readonly off = new Vector3();
  /**
   * Through a portal (app/portals.ts): a point behind the head that lies beyond an opening is looked up in the
   * world on the far side, at the point it joins (null: not beyond one).
   */
  lens: ((head: Vector3, p: { x: number; y: number; z: number }) => { world: WalkWorld; p: { x: number; y: number; z: number } } | null) | null = null;

  constructor(private readonly camera: PerspectiveCamera, el: HTMLElement, private readonly world: WalkWorld) {
    window.addEventListener('keydown', (e) => { if (this.on && !e.repeat) this.keys.press(e.code); });
    window.addEventListener('keyup', (e) => this.keys.release(e.code));
    window.addEventListener('blur', () => this.letGo());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mousedown', (e) => {
      if (!this.on) return;
      if (e.button === 0) this.lmb = true;
      if (e.button === 2) { this.rmb = true; void el.requestPointerLock?.(); }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.lmb = false;
      if (e.button === 2) { this.rmb = false; document.exitPointerLock?.(); }
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.lmb && !this.rmb) return;
      const look = LOOK * this.mouseSpeed;
      this.yaw -= e.movementX * look;
      this.pitch = clamp(this.pitch - e.movementY * look * (this.invertMouse ? -1 : 1), -1.45, 1.4);
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.on) return;
      this.zoom = this.zoom < FIRST && e.deltaY > 0 ? FIRST + 0.9 : clamp(this.zoom * (e.deltaY < 0 ? 0.85 : 1.18), NEAR, FAR);
      if (this.zoom < FIRST + 0.05 && e.deltaY < 0) this.zoom = 0;
    }, { passive: false });
  }

  /** Off while a dialog is open: keys and buttons are let go (autorun keeps going). */
  set enabled(on: boolean) {
    this.on = on;
    if (!on) this.letGo();
  }

  private letGo(): void {
    this.keys.clear();
    if (this.rmb) document.exitPointerLock?.();
    this.lmb = this.rmb = false;
  }

  /** In first person (the hero's body is not drawn). */
  /** Seen from the eyes: zoomed in, or pulled in that close by walls (a small room). */
  get firstPerson(): boolean { return this.zoom < FIRST || this.dist < FIRST; }


  /**
   * Read the keys for this frame: what the hero wants, and the facing it turns to (`facing` the current
   * one). While the right button is held the hero faces where the camera looks.
   */
  intent(dt: number, facing: number): { intent: WalkIntent; facing: number } {
    const c = this.keys;
    let forward = c.axis('back', 'forward');
    if ((this.lmb && this.rmb) || c.autorun) forward = 1;
    let strafe = c.axis('strafeLeft', 'strafeRight');
    const turnKeys = c.axis('turnLeft', 'turnRight');
    if (this.rmb) {
      strafe = clamp(strafe + turnKeys, -1, 1);
      facing = this.yaw;
    } else if (turnKeys) {
      // Keyboard turning carries the camera round with the hero.
      facing -= turnKeys * TURN * dt;
      this.yaw -= turnKeys * TURN * dt;
    }
    return {
      intent: { forward, strafe, heading: facing, walk: c.held('walk'), up: c.held('jump'), down: c.held('dive'), look: this.pitch },
      facing,
    };
  }

  /** In a talk: the camera holds the talk's view (`frameTalk`) instead of trailing. */
  private talking = false;
  /** The talk's shot as chosen (where the camera stands, what spoils it), for checks. */
  talkShot: { eye: Vector3; cost: number } | null = null;
  /** What hides one from sight (a house's wall, a rock, a trunk) and whether a floor lies between: a talk's view sees both talkers past them. */
  solid: Solid | null = null;
  floors: Floors | null = null;

  /**
   * A talk's view (`on`): over the hero's shoulder at the one talked to (`at`, about chest high), else from beside
   * the two, so that both heads are in the frame, the hero's not over the other's, with no wall, rock or floor
   * between the camera and either head (never from inside a house or behind the speaker's), the camera itself clear of
   * walls, and as few of `others` (the people about) as can be in between. No such place: trailing as before.
   * Off: trailing again.
   */
  frameTalk(on: boolean, head: Vector3, at?: Vector3, others: readonly { x: number; z: number }[] = []): void {
    this.talking = false;
    this.talkShot = null;
    if (!on || !at) { this.trail(head, 0); return; }
    const dx = at.x - head.x, dz = at.z - head.z, len = Math.hypot(dx, dz) || 1;
    const fx = dx / len, fz = dz / len;
    const feet = head.y - HERO_EYE, level = feet + 1.2;
    const theirHead = new Vector3(at.x, at.y + TALK_HEAD, at.z);
    const look = theirHead.clone().lerp(head, TALK_LOOK);
    look.y -= 0.15;
    const sight = this.world.sightSurface ?? this.world.rockSurface;
    const solid: Solid = this.solid ?? ((x, _y, z, r) => !!this.world.wall?.(x, z, r, feet));
    const p = new Vector3();
    const base = Math.max(head.y + TALK_OVER_HEAD, at.y + TALK_UP);
    const spots: Vector3[] = [];
    for (const d of TALK_DIST) for (const r of TALK_ROUND) for (const sign of [-1, 1]) {
      const b = d * Math.cos(r), sd = sign * d * Math.sin(r);
      spots.push(new Vector3(head.x - fx * b - fz * sd, 0, head.z - fz * b + fx * sd));
    }
    const mx = (head.x + at.x) / 2 - fx * TALK_WIDE_BACK, mz = (head.z + at.z) / 2 - fz * TALK_WIDE_BACK;
    for (const w of TALK_WIDE) for (const sd of [w, -w]) spots.push(new Vector3(mx - fz * sd, 0, mz + fx * sd));
    let best: Vector3 | null = null, least = Infinity;
    for (let i = 0; i < spots.length && least >= 1; i++) for (let j = 0; j < TALK_HEIGHTS.length; j++) {
      const spot = spots[i], up = TALK_HEIGHTS[j];
      const eye = new Vector3(spot.x, base + up, spot.z);
      // The camera itself out of walls, rock and ground.
      const rock = sight(eye.x, eye.y, eye.z);
      if ((rock !== null && rock < TALK_CLEAR) || this.world.wall?.(eye.x, eye.z, TALK_CLEAR, feet) || eye.y < this.world.height(eye.x, eye.z) + 0.5) continue;
      let cost = i * 0.1 + j * 0.2;
      // Nothing that hides between it and either head.
      if (solidBetween(eye, head, solid, 0.3, level) || this.floors?.(eye.x, eye.y, eye.z, head.x, feet, head.z)) cost += TALK_HIDDEN;
      if (solidBetween(eye, theirHead, solid, 0.3, level) || this.floors?.(eye.x, eye.y, eye.z, at.x, feet, at.z)) cost += TALK_HIDDEN;
      // Posts, counters and the like on the near half of the way (a counter may stand in the far half).
      for (let t = 0.15; t < 0.6; t += 0.15) if (this.world.wall?.(eye.x + (at.x - eye.x) * t, eye.z + (at.z - eye.z) * t, 0.08, feet)) cost += TALK_GRAZED;
      // Both heads in the frame, the hero's not over the other's.
      this.aimTalk(eye, look);
      const hero = onScreen(this.camera, p, head.x, head.y, head.z) ? p.clone() : null;
      const them = onScreen(this.camera, p, theirHead.x, theirHead.y, theirHead.z) ? p.clone() : null;
      const framed = (q: Vector3 | null) => !!q && q.x >= TALK_FRAME_LEFT && q.x <= TALK_FRAME_RIGHT && q.y >= TALK_FRAME_LOW && q.y <= TALK_FRAME_HIGH;
      if (!framed(hero)) cost += TALK_OUT;
      if (!framed(them)) cost += TALK_OUT;
      if (hero && them) {
        // The hero's body as wide as it is seen from here (nearer, wider): the other's head clear of it.
        const ex = eye.z - head.z, ez = head.x - eye.x, el = Math.hypot(ex, ez) || 1;
        const edge = onScreen(this.camera, p, head.x + (ex / el) * TALK_HERO_HALF, head.y, head.z + (ez / el) * TALK_HERO_HALF) ? Math.abs(p.x - hero.x) : 1;
        if (Math.abs(hero.x - them.x) < edge + TALK_APART) cost += TALK_COVERED;
      }
      // Others between the camera and either talker, in the frame.
      for (const o of others) for (const to of [at, head]) {
        const ax = to.x - eye.x, az = to.z - eye.z, far = Math.hypot(ax, az), ox = o.x - eye.x, oz = o.z - eye.z, d = Math.hypot(ox, oz);
        if (d > 0.3 && d < far - 0.3 && (ax * ox + az * oz) / (far * d) > Math.cos(0.12)) { cost += TALK_CROWDED; break; }
      }
      if (cost < least) { least = cost; best = eye; }
    }
    if (!best) { this.trail(head, 0); return; }
    this.talking = true;
    this.talkShot = { eye: best, cost: least };
    this.aimTalk(best, look);
  }

  private aimTalk(eye: Vector3, at: Vector3): void {
    this.camera.position.copy(eye);
    this.camera.lookAt(at);
    this.camera.updateMatrixWorld();
  }

  /** A held shot (Puppet.shot): the spot chosen for the scene it shows, and where it looks (eased). */
  private held: { round: Vector3; eye: Vector3; look: Vector3 } | null = null;

  /**
   * Show a scene played out (Puppet.shot): the camera stands still at a clear spot some way off `shot.round` (a
   * hatch, a ladder's foot; y its floor), a little over head height, and follows `shot.at` with its look. A
   * room is too small to trail the hero in (the camera would be pulled into first person). Afterwards the
   * trailing camera goes on from there.
   */
  hold(shot: Shot, dt: number): void {
    this.talking = false;
    const h = this.held && this.held.round.equals(shot.round) ? this.held : (this.held = { round: shot.round.clone(), eye: this.spotFor(shot), look: shot.at.clone() });
    h.look.lerp(shot.at, dt > 0 ? damp(5, dt) : 1);
    this.camera.position.copy(h.eye);
    this.camera.lookAt(h.look);
    this.camera.updateMatrixWorld();
    const dx = h.look.x - h.eye.x, dy = h.look.y - h.eye.y, dz = h.look.z - h.eye.z, len = Math.hypot(dx, dy, dz) || 1;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.asin(dy / len);
    this.dist = Math.max(this.dist, FIRST + 0.1);
  }

  /** The held shot is over: the next one chooses its spot anew. */
  release(): void { this.held = null; }

  /** The clearest spot round `shot.round` to watch it from: out of walls, with a free line to it, best side first. */
  private spotFor(shot: Shot): Vector3 {
    const sight = this.world.sightSurface ?? this.world.rockSurface, r = shot.round;
    const open = (x: number, y: number, z: number, m: number) => { const d = sight(x, y, z); return d === null || d >= m; };
    const aim = new Vector3(r.x, r.y + 0.7, r.z);
    let best = new Vector3(r.x, r.y + SHOT_UP[0], r.z), least = Infinity;
    for (const dist of SHOT_OFF) for (const up of SHOT_UP) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
      const p = new Vector3(r.x + dx * dist, r.y + up, r.z + dz * dist);
      if (!open(p.x, p.y, p.z, SHOT_CLEAR) || this.world.wall?.(p.x, p.z, SHOT_CLEAR, r.y)) continue;
      let cost = shot.cost?.(dx, dz) ?? 0;
      for (let t = 0.1; t < 0.95; t += 0.1) if (!open(p.x + (aim.x - p.x) * t, p.y + (aim.y - p.y) * t, p.z + (aim.z - p.z) * t, 0.05)) cost += 10;
      // Nothing close across the frame either (a chimney breast, a wall's corner beside the camera fills a third of it).
      const ax = aim.x - p.x, az = aim.z - p.z, al = Math.hypot(ax, az) || 1;
      for (const turn of SHOT_EDGES) {
        const c = Math.cos(turn), sn = Math.sin(turn), rx = (ax * c - az * sn) / al, rz = (ax * sn + az * c) / al;
        for (let d = 0.3; d <= SHOT_NEAR; d += 0.3) {
          const x = p.x + rx * d, z = p.z + rz * d;
          if (!open(x, p.y - d * 0.4, z, 0.05) || this.world.wall?.(x, z, 0.05, r.y)) { cost += 3; break; }
        }
      }
      cost += Math.abs(dist - SHOT_OFF[0]) * 0.5 + Math.abs(up - SHOT_UP[0]);
      if (cost < least) { least = cost; best = p; }
    }
    return best;
  }

  /** Place the camera behind the hero's head (`head` the point it orbits). */
  trail(head: Vector3, dt: number): void {
    if (this.talking) return;
    // In a room the camera keeps between its floor and its ceiling, sliding along under the ceiling (and over the
    // floor) instead of being pulled in to the head: looking down at the hero in a taproom is from under its beams.
    // With a wall close behind the hero it rises over their head, looking down on them, as far as the ceiling lets it,
    // rather than coming into their eyes (`lift`, eased).
    const room = this.world.roomAt?.(head.x, head.y - HERO_EYE, head.z) ?? null;
    let want = 0;
    if (room && this.zoom > FIRST) {
      let most = -1;
      for (let lift = 0; lift <= LIFT_MOST + 1e-6; lift += LIFT_STEP) {
        const { free, len } = this.trailAim(head, room, lift);
        if (free > most + 0.05) { most = free; want = lift; }
        if (free >= Math.min(len, LIFT_ENOUGH)) { want = lift; break; }
      }
    }
    this.lift += (want - this.lift) * (dt > 0 ? damp(6, dt) : 1);
    const { back, len, free, slid } = this.trailAim(head, room, this.lift, true);
    // As far back as wanted, short of walls, ground and rock (with a margin), eased out again after.
    // (Coming in it eases too, but never more than SIGHT_GIVE past what is free: still short of the wall by the near
    // plane's reach. Snapping in at once, it jumped as the hero turned by a wall.)
    this.dist = free < this.dist
      ? Math.max(free, Math.min(free + SIGHT_GIVE, this.dist - (this.dist - free) * (dt > 0 ? damp(14, dt) : 1)))
      : this.dist + (free - this.dist) * damp(room ? 6 : 3, dt);
    this.eye.copy(head).addScaledVector(back, this.dist);
    this.camera.position.copy(this.eye);
    if ((slid || this.lift > 0.02) && this.dist > FIRST && len > 1e-6) this.camera.lookAt(head);
    else this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** How much more the camera looks down on the hero than asked, to keep clear of a wall behind them in a room (rad). */
  private lift = 0;

  /**
   * The camera's way back from `head` (a unit vector), the distance it wants and the distance free along it: the
   * pitch asked for, `lift` steeper, and in a `room` kept under its ceiling and over its floor (`slid`: it was).
   */
  private trailAim(head: Vector3, room: { floor: number; ceiling: number } | null, lift: number, soft = false): { back: Vector3; len: number; free: number; slid: boolean } {
    const pitch = Math.max(-1.45, this.pitch - lift), cp = Math.cos(pitch);
    const back = this.off.set(Math.sin(this.yaw) * cp, -Math.sin(pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.zoom);
    let slid = false;
    if (room && this.zoom > 0) {
      const top = Math.max(0, room.ceiling - ROOM_CLEAR - head.y), bottom = Math.min(0, room.floor + ROOM_CLEAR - head.y);
      const y = clamp(back.y, bottom, top);
      if (y !== back.y) { back.y = y; slid = true; }
    }
    const len = back.length();
    if (len > 1e-6) back.divideScalar(len);
    let free = len > 1e-6 ? this.reach(head, back, len) : 0;
    // (`soft`, in a room: what is free a little to either side counts too, the less the further aside, so the camera
    // comes in before the corner of a chimney breast or a forge as the view turns towards it, not in one jump at it.)
    if (soft && room && len > 1e-6) {
      for (const turn of SOFT_TURNS) {
        if (free <= Math.abs(turn) * SOFT) continue;
        const c = Math.cos(turn), s = Math.sin(turn);
        const side = this.side.set(back.x * c + back.z * s, back.y, -back.x * s + back.z * c);
        free = Math.min(free, this.reach(head, side, len) + Math.abs(turn) * SOFT);
      }
    }
    return { back, len, free, slid };
  }
  private readonly side = new Vector3();

  /**
   * How far (m) the camera may stand from `head` along `ray` (a unit vector), up to `len`: the last clear point before
   * the first that is in ground, rock, a wall or a giant, found to a couple of centimetres (stepping by a quarter metre
   * alone, the camera jumped a step at a time as the hero turned by a wall).
   */
  private reach(head: Vector3, ray: Vector3, len: number): number {
    // (Where the hero stands closer to a wall than the margin, by a doorway's jamb, the camera may come as close as
    // they are, or it would be in their eyes the moment it turned to that wall.)
    const own = (this.world.sightSurface ?? this.world.rockSurface)(head.x, head.y, head.z);
    const margin = own === null ? SIGHT_MARGIN : Math.min(SIGHT_MARGIN, Math.max(SIGHT_LEAST, own - 0.02));
    const blocked = (d: number): boolean => {
      const at = { x: head.x + ray.x * d, y: head.y + ray.y * d, z: head.z + ray.z * d };
      const far = this.lens?.(head, at), w = far?.world ?? this.world, { x, y, z } = far?.p ?? at;
      const rock = (w.sightSurface ?? w.rockSurface)(x, y, z);
      if (y < w.height(x, z) + 0.35 || (rock !== null && rock < (far ? SIGHT_MARGIN : margin))) return true;
      // Nor inside a giant: a body wider than a bear's that the hero stands against has the camera in front of it (feet: the hero's, the body is judged by its footprint).
      return !far && !!w.bodies?.(x, z, CAM_R, head.y - HERO_EYE, head.x, head.z, GIANT_R);
    };
    const steps = Math.ceil(len / 0.25);
    for (let i = 1; i <= steps; i++) {
      const d = (i / steps) * len;
      if (!blocked(d)) continue;
      let lo = ((i - 1) / steps) * len, hi = d;
      for (let k = 0; k < 4; k++) { const mid = (lo + hi) / 2; if (blocked(mid)) hi = mid; else lo = mid; }
      return Math.max(0, lo - 0.05);
    }
    return len;
  }
}
