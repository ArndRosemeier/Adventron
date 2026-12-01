/**
 * The crowd's far tier (review P6/P11): everyone further off than the full bodies are drawn (PeopleBodies) stands as a
 * plain figure: legs, coat, head and hair as a few boxes in their clothes' colours, every figure of the land in one
 * instanced draw per part. Drawn with the town's building shader (no new shader; the instance colour tints it), cast
 * no shadow, and grow into view and out of it over a moment rather than popping (FADE).
 *
 * Instances are placed relative to an anchor near the eye, so their matrices stay exact far from the world's origin.
 */
import { BuildingMat as M } from '@futuremagic/settlement';
import { Color, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { PersonLook } from '../../setting/classic/looks';
import { MeshKit, type Tint } from '../../world/dungeon/meshKit';
import { buildingMeshAt } from '../materials/building';

/** At most this many figures. */
const MOST = 256;
/** How long a figure takes to grow into view or out of it, s. */
const FADE = 0.4;
/** The standing height the figure is built for, m (each is scaled to their own). */
const BUILT_TALL = 1.75;
/** The anchor moves once the eye is this far from it, m. */
const ANCHOR_STEP = 256;

/** What on a body is drawn in which colour of theirs. */
type Part = 'legs' | 'coat' | 'head' | 'hair';
const PARTS: readonly Part[] = ['legs', 'coat', 'head', 'hair'];

/** Garments over the body's upper half, outermost last in a look's list; and those that hang to the feet. */
const UPPER = /tunic|jerkin|gambeson|gown|dress|robe|shirt|coat|bodice/;
const TO_FEET = /gown|dress|robe|long-tunic/;
const LOWER = /hose|trouser|skirt|breeches/;

/** The colours a far figure of `look` is drawn in (sRGB hex), by part. */
export function figureColours(look: PersonLook): Record<Part, string> {
  let coat: string | null = null, legs: string | null = null, long = false;
  for (const w of look.wear) {
    if (!w.color) continue;
    if (UPPER.test(w.garment)) { coat = w.color; if (TO_FEET.test(w.garment)) { long = true; legs = w.color; } }
    else if (LOWER.test(w.garment) && !long) legs = w.color;
  }
  coat ??= '#7a6a55';
  return { legs: legs ?? coat, coat, head: look.skin, hair: look.hair ? look.hairColor : look.skin };
}

const WHITE: Tint = [255, 255, 255];
/** Part `p` of a figure BUILT_TALL tall, feet at 0, facing +z as the bodies do at yaw 0 (shoulders along x). */
function partMesh(p: Part): MeshKit {
  const k = new MeshKit();
  if (p === 'legs') for (const s of [-1, 1]) k.box(s * 0.09, 0, 0, 0.13, 0.86, 0.15, 0, M.Plaster, WHITE);
  if (p === 'coat') {
    k.box(0, 0.82, 0, 0.4, 0.62, 0.22, 0, M.Plaster, WHITE);
    for (const s of [-1, 1]) k.box(s * 0.25, 0.8, 0, 0.1, 0.6, 0.11, 0, M.Plaster, WHITE);
  }
  if (p === 'head') k.box(0, 1.44, 0.01, 0.17, 0.22, 0.2, 0, M.Plaster, WHITE);
  if (p === 'hair') k.box(0, 1.62, -0.02, 0.19, 0.07, 0.21, 0, M.Plaster, WHITE);
  return k;
}

interface Figure {
  readonly slot: number;
  /** How far grown into view, 0..1. */
  grown: number;
  /** Whether it is wanted this frame (else it shrinks away and is let go). */
  wanted: boolean;
  x: number; y: number; z: number; yaw: number;
  readonly tall: number;
}

const m4 = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), at = new Vector3(), size = new Vector3(), tint = new Color();

export class FarFigures {
  readonly group = new Group();
  private readonly meshes: Record<Part, InstancedMesh>;
  private readonly figures = new Map<string, Figure>();
  private readonly free: number[] = [];
  private used = 0;
  private anchor: { x: number; z: number } | null = null;

  constructor() {
    this.group.name = 'far figures';
    const meshes = {} as Record<Part, InstancedMesh>;
    for (const p of PARTS) {
      const one = buildingMeshAt(partMesh(p).mesh(), 0, 0, 0, `figure ${p}`);
      const im = new InstancedMesh(one.geometry, one.material, MOST);
      im.name = one.name;
      // (One instance, drawn as nothing, so the shader for them is compiled with the crowd's group.)
      im.count = 1;
      im.setMatrixAt(0, m4.makeScale(0, 0, 0));
      im.castShadow = false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      // (A colour per instance from the start, so the shader built for them is the one it keeps.)
      im.setColorAt(0, tint.set(1, 1, 1));
      meshes[p] = im;
      this.group.add(im);
    }
    this.meshes = meshes;
  }

  /** How many figures stand now (for checks). */
  get count(): number { return this.figures.size; }

  /**
   * Person `id` in `look` stands as a figure this frame at (x, y, z) facing `yaw`; `at once`: already full grown
   * (they were drawn whole a moment ago).
   */
  standFigure(id: string, look: PersonLook, x: number, y: number, z: number, yaw: number, atOnce = false): void {
    let f = this.figures.get(id);
    if (!f) {
      const slot = this.free.pop() ?? (this.used < MOST ? this.used++ : -1);
      if (slot < 0) return;
      f = { slot, grown: atOnce ? 1 : 0, wanted: true, x, y, z, yaw, tall: look.height / BUILT_TALL };
      this.figures.set(id, f);
      const c = figureColours(look);
      for (const p of PARTS) this.meshes[p].setColorAt(slot, tint.set(c[p]));
      for (const p of PARTS) this.meshes[p].instanceColor!.needsUpdate = true;
    }
    f.wanted = true;
    f.x = x; f.y = y; f.z = z; f.yaw = yaw;
  }

  /** Person `id`'s figure goes at once (they are drawn whole now, or gone). */
  dropFigure(id: string): void {
    const f = this.figures.get(id);
    if (!f) return;
    this.figures.delete(id);
    this.free.push(f.slot);
  }

  /** One frame seen from (`ex`, `ez`): figures grown or shrunk, the unwanted let go, every instance placed. */
  placeFigures(dt: number, ex: number, ez: number): void {
    if (!this.anchor || Math.hypot(ex - this.anchor.x, ez - this.anchor.z) > ANCHOR_STEP) {
      this.anchor = { x: Math.round(ex), z: Math.round(ez) };
      this.group.position.set(this.anchor.x, 0, this.anchor.z);
      this.group.updateMatrix();
    }
    const a = this.anchor, step = dt / FADE;
    let top = 0;
    for (const [id, f] of this.figures) {
      f.grown = Math.min(1, Math.max(0, f.grown + (f.wanted ? step : -step)));
      if (!f.wanted && f.grown <= 0) { this.dropFigure(id); continue; }
      f.wanted = false;
      top = Math.max(top, f.slot + 1);
      // (Grown upwards from the feet, and filling out as they do.)
      const g = f.grown * f.grown * (3 - 2 * f.grown);
      q.setFromAxisAngle(up, f.yaw);
      at.set(f.x - a.x, f.y, f.z - a.z);
      size.set(f.tall * (0.4 + 0.6 * g), f.tall * g, f.tall * (0.4 + 0.6 * g));
      m4.compose(at, q, size);
      for (const p of PARTS) this.meshes[p].setMatrixAt(f.slot, m4);
    }
    // (Free slots below the top are drawn as nothing.)
    if (!top) { m4.makeScale(0, 0, 0); for (const p of PARTS) this.meshes[p].setMatrixAt(0, m4); }
    for (const s of this.free) if (s < top) { m4.makeScale(0, 0, 0); for (const p of PARTS) this.meshes[p].setMatrixAt(s, m4); }
    for (const p of PARTS) {
      const im = this.meshes[p];
      im.count = Math.max(1, top);
      im.instanceMatrix.needsUpdate = true;
    }
  }
}
