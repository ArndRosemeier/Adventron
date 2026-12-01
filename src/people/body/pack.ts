/**
 * The people's motion database from the Actors human pack (public/packs/human, `npm run packs`): the pack's base
 * skeleton fitted, every clip of `PEOPLE_CLIPS` and the cuts decoded and built into one database, with the smith's own
 * motion capture when the build has it (public/packs/forge, tools/packs/forge.mjs: Arnd's private clips; without them
 * the smith's acts play the pack's clips, acts.ts). `bytes` reads a file of the pack by its path in it (a fetch in the
 * motion worker, a file read in the day check). Pure.
 */
import { type ClipDef, decodeClip, fitSkeleton } from '@actors/core';
import { actClips } from './acts';
import { PEOPLE_CLIPS, PEOPLE_CUTS, PEOPLE_WALKS_CUT } from './clips';
import { type BodyDatabase, type ClipIn, type ClipMarks, buildBodyDatabase, tagsOf } from './database';
import type { FittedLike } from './rig';

/** A file of the pack, by its path in it. */
export type PackBytes = (path: string) => Promise<ArrayBuffer>;

type PackClip = ClipDef & { name: string; file: string; description?: string };

interface Manifest {
  skeleton: Parameters<typeof fitSkeleton>[0];
  basePositions: { file?: string; offset?: number; count: number };
  blob?: string;
  clips: PackClip[];
}

/** The forge clips' folder, from the human pack's. */
export const FORGE_DIR = '../forge/';

/** The forge clips' index (tools/packs/forge.mjs): each clip, and for a smith's blows its marked frames. */
interface ForgeIndex { clips: (PackClip & Partial<ClipMarks>)[] }

/** The forge clips the build has (none when it was built without PrivateAssets, or the index cannot be read). */
async function forgeClips(bytes: PackBytes): Promise<{ clips: ClipIn[]; marks: Record<string, ClipMarks> }> {
  let index: ForgeIndex;
  try { index = JSON.parse(new TextDecoder().decode(await bytes(`${FORGE_DIR}index.json`))) as ForgeIndex; } catch { return { clips: [], marks: {} }; }
  if (!Array.isArray(index?.clips)) return { clips: [], marks: {} };
  const marks: Record<string, ClipMarks> = {};
  const clips = await Promise.all(index.clips.map(async (def) => {
    if (def.blows) marks[def.name] = { blows: def.blows, seams: def.seams ?? [0] };
    return { name: def.name, clip: { def, data: decodeClip(def, await bytes(FORGE_DIR + def.file)) }, tags: ['act'] };
  }));
  return { clips, marks };
}

/** The reference body (the pack's base skeleton, fitted) and the database built on it. */
export async function peopleMotion(bytes: PackBytes): Promise<BodyDatabase & { fitted: FittedLike }> {
  const manifest = JSON.parse(new TextDecoder().decode(await bytes('manifest.json'))) as Manifest;
  const bp = manifest.basePositions;
  const base = await bytes(bp.file ?? manifest.blob ?? 'base.bin');
  const fitted = fitSkeleton(manifest.skeleton, new Float32Array(base, bp.offset ?? 0, bp.count)) as unknown as FittedLike;
  const acts = actClips();
  const names = [...PEOPLE_CLIPS, ...PEOPLE_CUTS.map((c) => c.clip), ...PEOPLE_WALKS_CUT.map((c) => c.clip)];
  const clips = await Promise.all(names.map(async (name) => {
    const def = manifest.clips.find((c) => c.name === name);
    if (!def) throw new Error(`body: the pack has no clip ${name} (npm run packs)`);
    return { name, clip: { def, data: decodeClip(def, await bytes(def.file)) }, tags: tagsOf(name, def.description, acts) };
  }));
  const forge = await forgeClips(bytes);
  return { ...buildBodyDatabase(fitted, [...clips, ...forge.clips]), marks: forge.marks, fitted };
}
