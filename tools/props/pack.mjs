// Builds the AssetGenerator props listed in models.json (`ag.py pack --slots`: Blender, AO baked into
// vertex colours, each vertex's material slot) into public/props/<pack>.fmpk, decoded by @futuremagic/props:
// `cellar` (the cellars' dressing) and `inn` (the inn's furniture and lived-in things, src/setting/classic/innProps.ts).
//
//   npm run props            every pack
//   npm run props -- inn     only the packs named
//   (needs Blender: BLENDER_BIN, or BLENDER_PYTHON with pip's bpy==4.5.*)
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { packs } = JSON.parse(readFileSync(join(root, 'tools/props/models.json'), 'utf8'));
const wanted = process.argv.slice(2);
for (const [name, specs] of Object.entries(packs)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const out = join(root, `public/props/${name}.fmpk`);
  execFileSync('python3', [join(root, 'vendor/assetgenerator/tools/ag.py'), 'pack', ...specs, '--slots', '--out', out], { stdio: 'inherit' });
  console.log(`public/props/${name}.fmpk: ${specs.length} props, ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
