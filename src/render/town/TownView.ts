/**
 * A settlement's buildings (world/townMesh.ts, meshed in a terrain worker), one mesh per cell near and one far: the
 * far one (no frames, shutters or sills) takes over past FAR metres. Drawn with the one building shader
 * (materials/building.ts). Its houses stay shut: nothing opens.
 */
import type { Mesh, Vector3 } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import type { TownCellMesh } from '../../world/townMesh';
import { buildingMeshAt } from '../materials/building';
import { keepRecorded, staticGroup } from '../bundles';
import { freeMesh } from '../materials';

/** From this far (m, camera to the cell's middle) the far meshes draw; nearer by HYSTERESIS to switch back (no flicker on the line). */
const FAR = 200, HYSTERESIS = 12;

interface Cell { readonly x: number; readonly z: number; readonly near: Mesh; readonly far: Mesh }

export class TownView {
  /** A render bundle while bundles are on (render/bundles.ts): its cells do not move, they only switch near and far. */
  readonly group;
  private readonly cells: Cell[] = [];

  constructor(private readonly stage: Stage, name: string) {
    this.group = staticGroup(`town ${name}`);
  }

  /** Puts the cells' meshes in (made ready in the worker). */
  async show(cells: readonly TownCellMesh[], cam: Vector3): Promise<void> {
    for (const c of cells) {
      const near = buildingMeshAt(c.near, c.x, 0, c.z, 'buildings'), far = buildingMeshAt(c.far, c.x, 0, c.z, 'buildings far');
      this.group.add(near, far);
      this.cells.push({ x: c.x, z: c.z, near, far });
    }
    this.update(cam, true);
    await this.stage.add(this.group);
  }

  /** Out of the scene, its buffers freed (the settlement is far behind; drawn anew when it comes near). */
  takeDown(): void {
    this.stage.remove(this.group);
    for (const c of this.cells) { freeMesh(c.near); freeMesh(c.far); }
    this.cells.length = 0;
    this.group.clear();
  }

  /** Near or far meshes, by distance. */
  update(cam: Vector3, force = false): void {
    for (const c of this.cells) {
      const d = Math.hypot(cam.x - c.x, cam.z - c.z);
      const far = force || !c.far.visible ? d > FAR : d > FAR - HYSTERESIS;
      c.near.visible = !far;
      c.far.visible = far;
    }
    keepRecorded(this.group);
  }
}
