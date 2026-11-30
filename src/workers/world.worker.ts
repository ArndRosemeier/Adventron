/// <reference lib="webworker" />
/**
 * Jobs over the land around the camera: water and grass masks, and where plants and rocks grow. One worker, so the
 * hydrology tiles both need are computed once.
 */
import type { Terrain } from '../world/terrain';
import { openLand, type GivenLayout } from '../world/land';
import { waterMask, type MaskJob } from '../world/water';
import { floraPlacement, type FloraJob } from '../world/flora';
import { grassMask } from '../world/grass';
import { rockPlacement } from '../world/rocks';
import { settingById } from '../setting/index';
import { roadMask } from '../world/roads';
import { serve } from './serve';
import { packTile } from '../world/hydro';

export type WorldJob = ({ kind: 'mask' } & MaskJob) | ({ kind: 'grass' } & MaskJob) | ({ kind: 'roads' } & MaskJob) | ({ kind: 'flora' } & FloraJob) | { kind: 'rocks'; seed: number; setting: string; x0: number; z0: number; size: number }
  | { kind: 'brooks'; seed: number; setting: string; tx: number; tz: number } | { kind: 'land'; seed: number; setting: string; given: GivenLayout };

/** What a job answers: a mask or plant placements, or a brook tile's brooks. */
export type WorldResult = Float32Array | Float64Array | null;

let terrain: Terrain | null = null;
/** The layout the main thread laid out: settled here instead of laid out again. */
let given: GivenLayout | null = null;

serve<WorldJob, WorldResult>((job) => {
  if (job.kind === 'land') { given = job.given; return { result: null, transfer: [] }; }
  if (!terrain || terrain.seed !== job.seed || terrain.setting.id !== job.setting) terrain = openLand(job.seed, settingById(job.setting), undefined, given).terrain;
  // Tracing a brook tile takes 0.2-0.3 s: here, for the main thread (D50, floor F2).
  if (job.kind === 'brooks') {
    const b = terrain.hydro.brooks!, side = b.core * b.cell;
    const packed = packTile(terrain.hydro.brookTileAt((job.tx + 0.5) * side, (job.tz + 0.5) * side)!);
    return { result: packed, transfer: [packed.buffer] };
  }
  const out = job.kind === 'mask' ? waterMask(terrain, job) : job.kind === 'grass' ? grassMask(terrain, job) : job.kind === 'roads' ? roadMask(terrain.roads, job) : job.kind === 'rocks' ? rockPlacement(terrain, job.x0, job.z0, job.size) : floraPlacement(terrain, job);
  return { result: out, transfer: [out.buffer] };
});
