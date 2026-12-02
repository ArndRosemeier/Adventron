/**
 * The wares on the market's stalls near the camera (render/things/wares.ts), as their stalls have them now: set out in
 * the morning, fewer as they are bought, gone when the keepers pack up. Each stall's a mesh of its own in the building
 * format (the town's shader), made again only when what lies on it changes, freed when the camera goes.
 */
import type { Mesh } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import { Frame, Out, fixtureMesh, type BuildingMesh, type Fixture } from '@futuremagic/settlement';
import type { WareLook } from '../../setting/contract';
import { freeMesh } from '../materials';
import { buildingMeshAt } from '../materials/building';
import { drawWares } from './wares';

/** A stall's wares as they are now: its fixture, how they lie out and how much is left (0: none out). */
export interface WaresShown {
  readonly id: string;
  readonly fixture: Fixture;
  readonly look: WareLook;
  readonly left: number;
  /** Where a fixture of its town stands (the land, a quay). */
  readonly stallFloor: (x: number, z: number) => number;
}

/** The plan's stall counter's height over its foot (m). */
const COUNTER = 0.92;

export class WaresView {
  private readonly drawn = new Map<string, { key: string; mesh: Mesh }>();
  /** Each stall's counter top (world y), by stall: where the plan's stall was set on the ground. */
  private readonly tops = new Map<string, number>();

  constructor(private readonly stage: Stage) {}

  /** These stalls' wares drawn (each as `left` has it); any other drawn before goes. */
  lay(list: readonly WaresShown[]): void {
    const seen = new Set<string>();
    for (const w of list) {
      if (w.left <= 0) continue;
      seen.add(w.id);
      // (A twelfth at a time: a loaf bought shows, a crumb does not make a new mesh.)
      const key = `${w.look}|${Math.round(w.left * 24)}`;
      const had = this.drawn.get(w.id);
      if (had?.key === key) continue;
      if (had) { this.stage.remove(had.mesh); freeMesh(had.mesh); }
      const f = w.fixture, c = Math.cos(f.yaw), s = Math.sin(f.yaw);
      const top = this.topOf(w.id, f, w.stallFloor);
      const o = new Out(new Frame({ cx: f.x, cz: f.z, ux: c, uz: s, vx: -s, vz: c, y: top }, [f.x, 0, f.z]));
      drawWares(o, w.look, Math.round(w.left * 24) / 24, f.id * 131 + 7);
      const m: BuildingMesh = {
        position: Float32Array.from(o.pos), normal: Float32Array.from(o.nrm), uv: Float32Array.from(o.uv),
        mat: Uint8Array.from(o.mat), tint: Uint8Array.from(o.tint), index: Uint32Array.from(o.idx),
      };
      const mesh = buildingMeshAt(m, f.x, 0, f.z, `wares ${w.id}`);
      this.drawn.set(w.id, { key, mesh });
      void this.stage.add(mesh);
    }
    for (const [id, d] of this.drawn) if (!seen.has(id)) { this.stage.remove(d.mesh); freeMesh(d.mesh); this.drawn.delete(id); }
  }

  /** The top of stall `id`'s counter: its far mesh's foot (set on the ground as the town sets it) and the counter's height. */
  private topOf(id: string, f: Fixture, ground: (x: number, z: number) => number): number {
    let top = this.tops.get(id);
    if (top === undefined) {
      const p = fixtureMesh([f], ground, [0, 0, 0], false).position;
      let low = Infinity;
      for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
      top = (Number.isFinite(low) ? low : ground(f.x, f.z)) + COUNTER;
      this.tops.set(id, top);
    }
    return top;
  }
}
