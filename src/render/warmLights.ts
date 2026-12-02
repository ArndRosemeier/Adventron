/**
 * Warm firelight: a few point lights, always in the scene (lights are part of every shader's key) and dark
 * until needed, moved each frame to the nearest of a list of spots. On the land the spots are the fires
 * burning in the rooms near (a taproom's hearth, a forge) and at night the lit doorways; in a cellar they are its torches, and the nearest torch also casts shadows. Each light
 * fades as the next spot in line comes as near, so none pops on or off.
 */
import { PointLight, PointShadowNode, type LightShadow, type RenderTarget, type Renderer, type Scene, type Vector3 } from 'three/webgpu';
import { hash32, hashToFloat } from '@futuremagic/core';
import type { TownBuilding, TownWall } from '@futuremagic/settlement';
import { ORIGIN } from './origin';

/**
 * The torch's shadow, its cube map made ready on the GPU as soon as three makes it. three otherwise sizes it at
 * its first draw (down in a cave) and makes its depth texture again then, while the shaders built at load still
 * hold the old one: WebGPU stops every frame that uses it ("Destroyed texture used in a submit").
 */
class ReadyPointShadowNode extends PointShadowNode {
  setupRenderTarget(shadow: LightShadow, builder: { renderer: Renderer }): { shadowMap: RenderTarget } {
    const made = (PointShadowNode.prototype as unknown as { setupRenderTarget(s: LightShadow, b: unknown): { shadowMap: RenderTarget } }).setupRenderTarget.call(this, shadow, builder);
    builder.renderer.initRenderTarget(made.shadowMap);
    return made;
  }
}

/** Plain point lights in the pool (the shadow torch is one more). */
export const WARM_LIGHTS = 3;
/** Metres over which a light fades out as the next spot comes as near. */
const HAND_OVER = 6;
/** In a room: the share of a light's brightness at the eye within which it fades out as the next comes as bright. */
const HAND_OVER_SHARE = 0.5;
/** Candela: a lit doorway, a torch. */
const DOOR = 6;
const TORCH = 9;
/** A gate's lanterns: this far out before the wall's face and in behind its leaves (m), this high over the road. */
const GATE_OUT = 0.5, GATE_IN = 1.6, GATE_UP = 3.4;
/** Candela of a fire burning in a room (a hearth, a forge): it lights the room about it, flickering. */
const FIRE = 12;
/** Candela of a candle on a table, and of a lamp of candles (a wheel over the bar). */
const CANDLE = 2.5;
const LAMP = 10;
/** How much a fire or lamp counts before a candle when the room's few lights are given out. */
const ROOM_FIRST = 100;
/** Candela of the soft fill in a room, how far it reaches (m) and how high over the eye it hangs (m). */
const FILL = 8;
/** The fill's colour in a room: the eye, settled in the lamplight, sees it warm but not orange (the lamps' own colour,
 *  on brown wood, made a taproom read deep red: red 2.5 times green, measured over the picture); outside the lamps'. */
const FILL_COLOR = 0xffd9b8, WARM = 0xffa860;
/** A room's fires and lamps as that eye sees them: still warm, less orange than from the dark street. */
const ROOM_FIRE_COLOR = 0xffc08c;
const FILL_REACH = 9;
const FILL_UP = 0.3;
/** The shadow torch's cube map side (texels) and reach (m). */
const SHADOW_MAP = 512;
const REACH = 12;
/** How far a plain light of the pool reaches (m): a doorway's, a torch's. */
const LIGHT_REACH = 11;

/** A light's place; `power`, `flicker`: its own candela and unsteadiness (a fire's), else the caller's. */
interface Spot { x: number; y: number; z: number; roll: number; power?: number; flicker?: boolean }

/** How underground lights burn: their colour, candela, reach (m), fall-off and whether they flicker. */
export interface BelowLight { readonly color: number; readonly strength: number; readonly reach: number; readonly decay: number; readonly flicker: boolean }
/** A cellar's torches. */
export const TORCHLIGHT: BelowLight = { color: 0xff9a50, strength: TORCH, reach: REACH, decay: 2, flicker: true };

export class WarmLights {
  readonly lights: PointLight[] = [];
  /** The nearest torch underground: the same light, with shadows. Dark (and its map not redrawn) above. */
  readonly shadowed: PointLight;
  private doors: Spot[] = [];
  private torches: Spot[] | null = null;
  /** The fires burning in the rooms near the camera (`lightFires`). */
  private fires: Spot[] = [];
  private time = 0;
  private frames = 0;
  /** The floating origin's steps when the torch's map was last drawn. */
  private steps = -1;

  constructor(scene: Scene) {
    for (let i = 0; i < WARM_LIGHTS; i++) {
      const l = new PointLight(WARM, 0, LIGHT_REACH, 2);
      l.castShadow = false;
      l.name = 'warm light';
      this.lights.push(l);
      scene.add(l);
    }
    const s = new PointLight(0xff9a50, 0, REACH, 2);
    s.name = 'torch shadow light';
    s.castShadow = true;
    s.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    s.shadow.camera.near = 0.1;
    s.shadow.camera.far = REACH;
    s.shadow.bias = -0.002;
    s.shadow.autoUpdate = false;
    (s.shadow as LightShadow & { shadowNode?: PointShadowNode }).shadowNode = new ReadyPointShadowNode(s, s.shadow);
    s.position.set(0, -1e5, 0);
    this.shadowed = s;
    scene.add(s);
  }

  /**
   * The doors: in front of each building's street side, a little above the lintel. And a walled town's gates
   * (`walls`): a lantern before each gateway and one behind its leaves, always lit at night, so a shut gate's
   * oak and iron are seen.
   */
  atDoors(buildings: readonly TownBuilding[], groundAt: (x: number, z: number) => number, walls: readonly TownWall[] = []): void {
    this.doors = buildings.map((b) => {
      const x = b.cx - b.vx * (b.hv + 0.9), z = b.cz - b.vz * (b.hv + 0.9);
      return { x, y: groundAt(x, z) + 2.4, z, roll: hashToFloat(hash32(b.id * 7919 + 17)) };
    });
    for (const w of walls) for (const g of w.gates) {
      // The road's way out is `angle`: out before the wall's face, in behind the leaves.
      for (const d of [w.thick / 2 + GATE_OUT, -(w.thick / 2 + 0.6 + GATE_IN)]) this.doors.push({ x: g.x + d * Math.cos(g.angle), y: g.y + GATE_UP, z: g.z + d * Math.sin(g.angle), roll: -1 });
    }
  }

  /**
   * The fires burning in rooms near the camera (world positions: in the hearth's mouth, over the forge's coals), each
   * lit by day and night; and the lamps (`lamp`), lit as the night comes (`night` 0 by day .. 1).
   */
  lightFires(spots: readonly { x: number; y: number; z: number; candle?: boolean; lamp?: boolean }[], night = 1): void {
    this.fires = spots.filter((s) => !s.lamp || night > 0)
      .map((s, i) => ({ x: s.x, y: s.y, z: s.z, roll: hashToFloat(hash32(i * 7877 + 11)), power: s.lamp ? LAMP * night : s.candle ? CANDLE : FIRE, flicker: true }));
  }

  /**
   * Underground: the torches (world positions), or null on the way up again; `look`: how they burn (a cave's
   * daylight through a crack in a cavern's roof is cool, steady and reaches far). The same lights, recoloured:
   * no new light, so no shader is built again.
   */
  lightTorches(spots: readonly { x: number; y: number; z: number }[] | null, look: BelowLight = TORCHLIGHT): void {
    this.torches = spots ? spots.map((s, i) => ({ ...s, roll: hashToFloat(hash32(i * 104729 + 3)) })) : null;
    if (!spots) this.shadowed.intensity = 0;
    const below = spots ? look : TORCHLIGHT, warm = below === TORCHLIGHT ? WARM : below.color;
    this.look = below;
    for (const l of this.lights) { l.color.setHex(warm); l.decay = below.decay; l.distance = below === TORCHLIGHT ? LIGHT_REACH : below.reach; }
    const s = this.shadowed;
    s.color.setHex(below.color);
    s.decay = below.decay;
    s.distance = below.reach;
    if (s.shadow.camera.far !== below.reach) { s.shadow.camera.far = below.reach; s.shadow.camera.updateProjectionMatrix(); }
  }
  private look: BelowLight = TORCHLIGHT;

  /**
   * Once per frame: `glow` 0 by day .. 1 at night, `share` of the houses with a light on (ignored underground).
   * `hero`: in a room, where the hero stands (null outside). The room's one lamp hangs at the back, so the
   * hero, seen from behind, faced it and showed only a dark back: one light becomes a soft fill from the
   * viewer's side, like the glow of the hearth and the other lamps of the room; the others go to its fires and candles.
   */
  shine(cam: Vector3, glow: number, share: number, dt: number, hero: { x: number; y: number; z: number } | null = null): void {
    this.time += dt;
    if (this.torches) { this.burn(cam); return; }
    if (hero) {
      // Over the eye: whatever stands between the camera and the hero (a drinker in a full taproom) never comes
      // close to it, where it would burn white (it hung a third of the way to the hero).
      const f = { x: cam.x, y: Math.max(cam.y, hero.y + 1.3) + FILL_UP, z: cam.z, roll: 0 };
      this.setLights(this.lights, [{ s: f, dist: 0 }], FILL, false);
      this.lights[0]!.distance = FILL_REACH;
      this.lights[0]!.color.setHex(FILL_COLOR);
      // The room's own fires and lamps in the other lights, the nearest first (a hearth or the bar's candles across
      // the room before a candle at one's elbow); the table candles only where none are; each fading as the next
      // comes as bright.
      const ranked = this.fires.map((s) => { const d = Math.max(1, Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z)); return { s, score: (s.power ?? FIRE) / (d * d) * ((s.power ?? FIRE) > CANDLE ? ROOM_FIRST : 1) }; })
        .sort((a, b) => b.score - a.score);
      const next = ranked[WARM_LIGHTS - 1]?.score ?? 0;
      for (let i = 1; i < WARM_LIGHTS; i++) {
        const l = this.lights[i]!, n = ranked[i - 1];
        if (!n || n.score <= 0) { l.intensity = 0; continue; }
        l.position.set(n.s.x, n.s.y, n.s.z);
        l.color.setHex(ROOM_FIRE_COLOR);
        l.intensity = (n.s.power ?? FIRE) * Math.min(1, (n.score - next) / (n.score * HAND_OVER_SHARE)) * this.flicker(n.s);
      }
      return;
    }
    this.lights[0]!.distance = LIGHT_REACH;
    for (const l of this.lights) l.color.setHex(WARM);
    const near = closest([...(glow > 0 ? this.doors.filter((d) => d.roll < share) : []), ...this.fires], cam, WARM_LIGHTS + 1);
    this.setLights(this.lights, near, DOOR * glow, false);
  }

  private burn(cam: Vector3): void {
    const near = closest(this.torches!, cam, WARM_LIGHTS + 2);
    // The nearest torch casts shadows; the next ones light without.
    const first = near[0];
    const s = this.shadowed;
    if (first) {
      // The cube map (six views) is redrawn when the torch changes and every third frame after:
      // walls stand still, only people and creatures move.
      // A step of the floating origin moves what the map was drawn of: drawn again too.
      const moved = s.position.x !== first.s.x || s.position.y !== first.s.y || s.position.z !== first.s.z || this.steps !== ORIGIN.steps;
      this.steps = ORIGIN.steps;
      s.position.set(first.s.x, first.s.y, first.s.z);
      s.intensity = this.look.strength * (this.look.flicker ? this.flicker(first.s) : 1);
      if (moved || ++this.frames % 3 === 0) s.shadow.needsUpdate = true;
    } else s.intensity = 0;
    this.setLights(this.lights, near.slice(1), this.look.strength, this.look.flicker);
  }

  private setLights(lights: PointLight[], near: { s: Spot; dist: number }[], strength: number, flicker: boolean): void {
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i]!, n = near[i];
      if (!n || (n.s.power ?? strength) <= 0) { l.intensity = 0; continue; }
      const next = near[lights.length]?.dist ?? Infinity;
      l.position.set(n.s.x, n.s.y, n.s.z);
      l.intensity = (n.s.power ?? strength) * Math.min(1, (next - n.dist) / HAND_OVER) * (n.s.flicker ?? flicker ? this.flicker(n.s) : 1);
    }
  }

  /** A torch's own unsteady brightness, out of step per torch. */
  private flicker(s: Spot): number {
    return flameFlicker(this.time + s.roll * 50);
  }
}

/** A flame's unsteady brightness at time `t` (s): two slow waves and a quick one, about 0.86. */
export function flameFlicker(t: number): number {
  return 0.86 + 0.07 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 13.1 + 1.7) + 0.03 * Math.sin(t * 29.7);
}

function closest(spots: readonly Spot[], cam: Vector3, n: number): { s: Spot; dist: number }[] {
  return spots.map((s) => ({ s, dist: Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z) })).sort((a, b) => a.dist - b.dist).slice(0, n);
}
