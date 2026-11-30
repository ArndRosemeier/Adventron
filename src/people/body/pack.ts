/**
 * The people's motion database from the Actors human pack (public/packs/human, `npm run packs`): the pack's base
 * skeleton fitted, every clip of `PEOPLE_CLIPS` and the cuts decoded and built into one database. `bytes` reads a
 * file of the pack by its path in it (a fetch in the motion worker, a file read in the day check). Pure.
 */
import { type ClipDef, decodeClip, fitSkeleton } from '@actors/core';
import { actClips } from './acts';
import { PEOPLE_CLIPS, PEOPLE_CUTS } from './clips';
import { type BodyDatabase, buildBodyDatabase, tagsOf } from './database';
import type { FittedLike } from './rig';

/** A file of the pack, by its path in it. */
export type PackBytes = (path: string) => Promise<ArrayBuffer>;

interface Manifest {
  skeleton: Parameters<typeof fitSkeleton>[0];
  basePositions: { file?: string; offset?: number; count: number };
  blob?: string;
  clips: (ClipDef & { name: string; file: string; description?: string })[];
}

/** The reference body (the pack's base skeleton, fitted) and the database built on it. */
export async function peopleMotion(bytes: PackBytes): Promise<BodyDatabase & { fitted: FittedLike }> {
  const manifest = JSON.parse(new TextDecoder().decode(await bytes('manifest.json'))) as Manifest;
  const bp = manifest.basePositions;
  const base = await bytes(bp.file ?? manifest.blob ?? 'base.bin');
  const fitted = fitSkeleton(manifest.skeleton, new Float32Array(base, bp.offset ?? 0, bp.count)) as unknown as FittedLike;
  const acts = actClips();
  const names = [...PEOPLE_CLIPS, ...PEOPLE_CUTS.map((c) => c.clip)];
  const clips = await Promise.all(names.map(async (name) => {
    const def = manifest.clips.find((c) => c.name === name);
    if (!def) throw new Error(`body: the pack has no clip ${name} (npm run packs)`);
    return { name, clip: { def, data: decodeClip(def, await bytes(def.file)) }, tags: tagsOf(name, def.description, acts) };
  }));
  return { ...buildBodyDatabase(fitted, clips), fitted };
}
