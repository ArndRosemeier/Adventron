/// <reference lib="webworker" />
/** Terrain meshes: height field chunks, the rock volumes standing on the land, water masks and camp landmarks. */
import { buildChunk, finerFor, type ChunkSpec, type ChunkMesh } from '../world/chunkMesh';
import { archMesh, type VolumeMesh } from '../world/volumes';
import type { Terrain } from '../world/terrain';
import { openLand, type GivenLayout } from '../world/land';
import { adoptTiles, traced, type TracedTile } from '../world/hydro';
import { waterMask, type MaskJob } from '../world/water';
import { settingById } from '../setting/index';
import { horizonMap, type HorizonSpec } from '../world/horizon';
import { serve } from './serve';
import type { BuildingMesh } from '@futuremagic/settlement';
import { layOut, type SiteJob, type SiteLayout } from '../world/sites';
import { readyMesh, townMeshBuffers, townMeshes, type TownCellMesh } from '../world/townMesh';
import { townMaskData } from '../world/townMask';

export type TerrainJob = { seed: number; setting: string } & (({ kind: 'chunk' } & ChunkSpec) | { kind: 'volumes' } | ({ kind: 'horizon' } & HorizonSpec) | { kind: 'site'; site: SiteJob } | { kind: 'tiles'; tiles: readonly TracedTile[] } | { kind: 'land'; given: GivenLayout } | { kind: 'town'; id: string } | { kind: 'townMask'; id: string; w: number; h: number; i0: number; j0: number } | { kind: 'trace'; brook: boolean; tx: number; tz: number } | ({ kind: 'water' } & Omit<MaskJob, 'seed' | 'setting'>));
export type TerrainResult = TracedTile | Float32Array | Uint8Array | ChunkMesh | VolumeMesh[] | SiteLayout | TownCellMesh[] | null;

const meshBuffers = (m: BuildingMesh): ArrayBuffer[] => Object.values(m).flatMap((v) => (ArrayBuffer.isView(v) ? [v.buffer as ArrayBuffer] : []));

let terrain: Terrain | null = null;
/** The layout the main thread laid out: settled here instead of laid out again. */
let given: GivenLayout | null = null;
/** Time spent opening the land here (ms). */
let openMs = 0;

serve<TerrainJob, TerrainResult>((job) => {
  // The rivers' and brooks' tiles the main thread traced: this worker opens the land on them instead of tracing them.
  if (job.kind === 'tiles') { adoptTiles(job.tiles); return { result: null, transfer: [] }; }
  if (job.kind === 'land') { given = job.given; return { result: null, transfer: [] }; }
  if (!terrain || terrain.seed !== job.seed || terrain.setting.id !== job.setting) { const t0 = performance.now(); terrain = openLand(job.seed, settingById(job.setting), undefined, given).terrain; openMs += performance.now() - t0; }
  // A tile traced here for every worker (TerrainJobs.shareTiles).
  if (job.kind === 'trace') { const t = terrain.hydro.traceTile(job.brook, job.tx, job.tz); return { result: t, transfer: [t.data.buffer] }; }
  if (job.kind === 'water') { const out = waterMask(terrain, job); return { result: out, transfer: [out.buffer] }; }
  if (job.kind === 'volumes') {
    const t = terrain;
    const meshes = t.volumes.map((f) => archMesh(t, f.site)).filter((m): m is VolumeMesh => !!m);
    return { result: meshes, transfer: meshes.flatMap((m) => [m.position.buffer, m.normal.buffer, m.color.buffer, m.surface.buffer, m.level.buffer, m.index.buffer]) };
  }
  // A camp's landmark (tens of milliseconds for a barrow field): here, off the main thread (floor F2).
  if (job.kind === 'site') {
    const t = terrain, laid = layOut(job.site, (x, z) => t.height(x, z), (id) => t.ruinOf(id));
    return { result: laid, transfer: laid ? meshBuffers(laid.mesh) : [] };
  }
  // A settlement's buildings, merged per cell, made ready for the GPU here (seconds for a town, off the main thread).
  if (job.kind === 'town') {
    const t = terrain, town = t.town(job.id);
    const cells = (town ? townMeshes(town, new Map(), (x, z) => t.height(x, z)) : []).map((c) => ({ ...c, near: readyMesh(c.near), far: readyMesh(c.far) }));
    return { result: cells, transfer: townMeshBuffers(cells) };
  }
  // A settlement's ground masks (world/townMask.ts) at the size the terrain shader's texture has.
  if (job.kind === 'townMask') {
    const town = terrain.town(job.id), data = town ? townMaskData(town, job.w, job.h, job.i0, job.j0) : new Uint8Array(job.w * 2 * job.h * 4);
    return { result: data, transfer: [data.buffer] };
  }
  if (job.kind === 'horizon') {
    const t = terrain;
    const map = horizonMap((x, z) => t.height(x, z), job);
    return { result: map, transfer: [map.buffer] };
  }
  const mesh = buildChunk(terrain, { ...job, segs: finerFor(terrain, job) });
  return { result: mesh, transfer: [mesh.position.buffer, mesh.normal.buffer, mesh.color.buffer, mesh.surface.buffer, mesh.level.buffer, mesh.canopy.buffer, mesh.ground.buffer, ...(mesh.index ? [mesh.index.buffer] : [])] };
}, () => ({ ...traced, openMs }));
