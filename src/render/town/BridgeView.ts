/**
 * The land's bridges (world/bridges.ts) drawn with the one building shader: those of one square cell merged into one
 * mesh, made on the main thread once the camera comes within DRAW of the cell (a bridge is a few hundred triangles,
 * well under a millisecond to make), let go beyond DROP. One cell is made a frame.
 */
import type { Mesh, Vector3 } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import { bridgeMesh, type Bridge } from '../../world/bridges';
import { mergeMeshes } from '../../world/townMesh';
import { buildingMeshAt } from '../materials/building';
import { keepRecorded, staticGroup } from '../bundles';
import { freeMesh } from '../materials';

/** Side of a cell (m); a cell is drawn once the camera is this near its middle, and let go again beyond DROP. */
const CELL = 256, DRAW = 1400, DROP = 1800;

interface Cell {
  readonly x: number;
  readonly z: number;
  readonly bridges: Bridge[];
  mesh: Mesh | null;
}

export class BridgeView {
  private readonly group = staticGroup('bridges');
  private readonly cells: Cell[] = [];
  private added = false;

  constructor(private readonly stage: Stage, bridges: readonly Bridge[]) {
    const byKey = new Map<string, Cell>();
    for (const b of bridges) {
      const i = Math.floor(b.x / CELL), j = Math.floor(b.z / CELL), key = `${i},${j}`;
      let c = byKey.get(key);
      if (!c) byKey.set(key, (c = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, bridges: [], mesh: null }));
      c.bridges.push(b);
    }
    this.cells = [...byKey.values()];
  }

  /** Every frame: the cells near the camera made (one a frame), those far behind let go. */
  showNear(cam: Vector3): void {
    if (!this.added) { this.added = true; void this.stage.add(this.group); }
    let made = false;
    for (const c of this.cells) {
      const d = Math.hypot(cam.x - c.x, cam.z - c.z);
      if (c.mesh && d > DROP) {
        freeMesh(c.mesh);
        c.mesh = null;
      } else if (!c.mesh && !made && d < DRAW) {
        c.mesh = buildingMeshAt(mergeMeshes(c.bridges.map((b) => bridgeMesh(b, c.x, c.z))), c.x, 0, c.z, 'bridges');
        this.group.add(c.mesh);
        made = true;
      }
    }
    // (Every frame: a draw whose pipeline was not ready yet is left out of the bundle until it is recorded again.)
    keepRecorded(this.group);
  }

  /** The HUD's part: cells of bridges drawn. */
  get drawn(): string {
    return `bridges ${this.cells.filter((c) => c.mesh).length}/${this.cells.length}`;
  }
}
