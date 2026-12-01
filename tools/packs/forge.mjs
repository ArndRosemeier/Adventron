/**
 * The smith's motion capture (`npm run packs`): Arnd's RBStudio forge animations (bought on Fab, licensed for his games
 * only) from his private PrivateAssets repository, retargeted from the Unreal mannequin onto the Actors human
 * (tools/packs/bvh.mjs) and written as Actors clips into public/packs/forge with public/packs/forge/index.json, which
 * src/people/body/pack.ts reads. The clips go into the built game, never into this public repository (public/packs is
 * ignored). Without PrivateAssets (PRIVATE_ASSETS, vendor/private-assets, ../PrivateAssets) the index lists nothing and
 * the smith's blows are fitted ones (src/people/body/strike.ts).
 *
 * Each clip is one take or takes played one after another (each starting in the pose the last ends in). A clip of
 * blows has the frames the hammer lands in marked (`blows`: the body fits them to the anvil), and the frames where its
 * takes meet (`seams`: all in the same stance, the hammer up over the work; the smith leaves his work at one).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { encodeClipI16 } from '@actors/core';
import { blowFrames, joinTakes, parseBvh, retargetBvh } from './bvh.mjs';
import { findPrivateAssets } from './library.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
/** Where the forge takes are in PrivateAssets. */
export const FORGE_DIR = 'fab-rbstudio-survivors/BSA/100+Forge_Animations/Animations';
const SLAG = 'Slag_Separation/AS_Slag_separation-';
const HEAT = 'Heating_of_Metal/AS_Heating_of_metal-';

/**
 * The clips the body plays (src/people/body/acts.ts names them). The hammer: the smith steps up to the anvil with the
 * hammer and tongs and lays the work on it (in), blows heavy and light with now and then a pause to look the work over
 * (the loop: every take of it starts and ends in the same stance, the hammer up over the work), and steps back (out).
 */
export const FORGE_CLIPS = [
  { name: 'forge hammer in', takes: [`${SLAG}1_1`] },
  {
    name: 'forge hammer', loop: true, blows: true,
    takes: ['1_2', '1_4', '1_3', 'Single_Punch-1_2', '1_4', 'Single_Punch-1_4', '1_2', 'Rest-1_2_1', 'Rest-1_2_2', 'Rest-1_2_3',
      '1_4', 'Single_Punch-1_3', '1_2', '1_4', 'Single_Punch-1_2', '1_3', '1_2', 'Single_Punch-1_4'].map((t) => `${SLAG}${t}`),
  },
  { name: 'forge hammer out', takes: [`${SLAG}1_6`] },
  // At the forge, the tongs in hand (stance A): a step in pushing the iron into the fire, held there, drawn out (1_3,
  // 1_4, 1_5); lifted to look it over and back (1_1 out to a stance with the iron raised, 1_2 back); down on the haunches
  // to look into the fire from that stance and up again (Rest-1_2); a rest with the tongs held (Rest-1_1). Each take starts
  // where the last ends, and the whole begins and ends in stance A; the smith leaves it only where a take starts in that
  // stance (`seams`: the way out stands there).
  {
    name: 'forge heat', loop: true, leaveAt: ['1_3', '1_1', 'Rest-1_1_1'].map((t) => `${HEAT}${t}`),
    takes: ['1_3', '1_4', '1_5', '1_1', 'Rest-1_2_1', 'Rest-1_2_2', 'Rest-1_2_3', '1_2', 'Rest-1_1_1', 'Rest-1_1_2', 'Rest-1_1_3',
      '1_3', '1_4', '1_4', '1_5', '1_1', '1_2'].map((t) => `${HEAT}${t}`),
  },
];

/** The takes whose hand comes down onto the work (the rests lay the hammer down on the anvil's side: no blow). */
const isBlow = (take) => !/Rest-/.test(take);

/** The clips of `list` from the forge takes in `dir` (a take's path less `.bvh.gz`), each an Actors clip and its file's bytes. */
export function forgeClips(read, list = FORGE_CLIPS) {
  const cache = new Map();
  const take = (t) => {
    if (!cache.has(t)) { const b = parseBvh(read(t)); cache.set(t, { bvh: b, clip: retargetBvh(b) }); }
    return cache.get(t);
  };
  return list.map((c) => {
    const parts = c.takes.map((t) => ({ ...take(t).clip, marks: c.blows && isBlow(t) ? blowFrames(take(t).bvh) : [] }));
    const all = parts.length > 1 ? joinTakes(parts) : { ...parts[0] };
    const file = `${c.name.replace(/[^a-z0-9]+/g, '-')}.bin`;
    const def = {
      name: c.name, file, fps: all.fps, frameCount: all.frameCount, loop: !!c.loop, bones: all.bones, refDirs: all.refDirs.map((v) => +v.toFixed(5)),
      rootBone: all.rootBone, encoding: 'i16', category: 'Actions', source: 'RBStudio, 100+ Forge Animations (Fab), licensed for Arnd\'s games only',
      ...(c.blows ? { blows: all.marks, seams: all.seams ?? [0] } : {}),
      // (No blows, but left only at some of its seams.)
      ...(c.leaveAt ? { blows: [], seams: (all.seams ?? [0]).filter((_, i) => c.leaveAt.includes(c.takes[i])) } : {}),
    };
    return { def, bytes: new Uint8Array(encodeClipI16(all.bones.length, all.frameCount, all.data)) };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dest = join(root, 'public/packs/forge');
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const found = findPrivateAssets(FORGE_DIR);
  let clips = [];
  if (!found) {
    console.log('forge clips: no PrivateAssets checkout (PRIVATE_ASSETS, vendor/private-assets, ../PrivateAssets); the smith\'s blows are fitted ones');
  } else {
    const t0 = performance.now();
    const out = forgeClips((t) => gunzipSync(readFileSync(join(found, `${t}.bvh.gz`))).toString());
    for (const c of out) writeFileSync(join(dest, c.def.file), c.bytes);
    clips = out.map((c) => c.def);
    console.log(`forge clips: ${clips.map((c) => `${c.name} (${(c.frameCount / c.fps).toFixed(1)} s${c.blows ? `, ${c.blows.length} blows` : ''})`).join(', ')} from ${found} in ${(performance.now() - t0).toFixed(0)} ms`);
  }
  writeFileSync(join(dest, 'index.json'), JSON.stringify({ clips }));
  if (!existsSync(join(dest, 'index.json'))) throw new Error('forge clips: index not written');
}
