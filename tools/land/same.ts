/**
 * The same seed gives the same land (step 1d, a slow check: `npm run check:land`): the layout laid out here and in a
 * worker thread, byte for byte, for a few seeds; and a land settled from the handed-over layout (as the game's workers
 * settle it) has the same heights as the one that laid it out.
 */
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { openLand } from '../../src/world/land';
import { settingById } from '../../src/setting/index';

const SEEDS = [1, 2, 3];
const digest = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex');

if (!isMainThread) {
  const laid = openLand(workerData.seed, settingById('classic'));
  parentPort!.postMessage(digest(laid.layout));
} else {
  let failed = 0;
  for (const seed of SEEDS) {
    const t0 = performance.now();
    const here = openLand(seed, settingById('classic'));
    const mine = digest(here.layout);
    const theirs = await new Promise<string>((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { seed }, execArgv: ['--import', 'tsx'] });
      w.once('message', resolve); w.once('error', reject);
    });
    const given = openLand(seed, settingById('classic'), undefined, { seed, setting: 'classic', layout: here.layout, plans: [...here.plans] });
    let worst = 0;
    for (const d of here.layout) {
      if (d.kind !== 'town' && d.kind !== 'road') continue;
      const [x, z] = d.kind === 'town' ? [d.x, d.z] : [d.pts[0], d.pts[2]];
      for (let k = 0; k < 9; k++) {
        const px = x + ((k % 3) - 1) * 37, pz = z + (Math.floor(k / 3) - 1) * 37;
        worst = Math.max(worst, Math.abs(here.terrain.height(px, pz) - given.terrain.height(px, pz)));
      }
    }
    const towns = here.layout.filter((d) => d.kind === 'town').length, roads = here.layout.filter((d) => d.kind === 'road').length;
    const ok = mine === theirs && worst === 0 && given.home.x === here.home.x && given.home.z === here.home.z;
    if (!ok) failed++;
    console.log(`seed ${seed}: ${ok ? 'same' : 'DIFFERENT'} (${towns} settlements, ${roads} ways, worker ${mine === theirs ? 'same' : 'differs'}, settled heights off by ${worst} m) ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
  process.exit(failed ? 1 : 0);
}
