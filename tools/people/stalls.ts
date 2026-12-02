/**
 * The market's stalls through a day (`npm run check:stalls`, a slow check): the start town's people as the game makes
 * them, its stalls dealt to wares and keepers, and at each hour who stands keeping which, and how many buy at them.
 * Fails when, over the market's hours (9 to 17), fewer than half the stalls dealt have their keeper at them on the
 * whole, or ever fewer than a quarter (over dinner a few stand unkept a while).
 */
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Society, type SocietyWorld } from '../../src/people/society';
import { fetchFrom } from '../../src/world/fetchFrom';
import { stallsOf } from '../../src/world/furnish';

const DAY = 1440;
const seed = parseSeed(process.env.SEED ?? 'adventron');
const { terrain } = openLand(seed, classic);
const town = terrain.town(process.env.TOWN ?? 'town:start')!;
const people = castOf(seed, { id: town.decision.id, plan: town.plan }, classic);
const world: SocietyWorld = {
  rain: () => 0,
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
  whereFrom: fetchFrom(terrain),
};
const s = new Society(seed, town, people, world, 0);
const stalls = s.things.find({ area: stallsOf(town.decision.id) });
const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
console.log(`${town.decision.id}: ${people.length} people, ${stalls.length} stalls`);
for (const x of stalls) console.log(`  ${x.id} ${x.state.on} ${x.state.ware ?? '(nobody)'} ${x.owner ? `${name(x.owner)} (${people.find((p) => p.id === x.owner)?.known})` : ''}`);
const kept = stalls.filter((x) => x.owner);
const fails: string[] = [];
const counts: number[] = [];
for (let h = 6; h <= 20; h++) {
  s.advance(DAY + h * 60);
  const at = kept.filter((x) => s.dealsIn(x.owner!, s.now) !== null);
  const buying = people.filter((p) => s.whereabouts(p.id).view.place.includes('stall:') && s.whereabouts(p.id).activity === 'chores').length;
  console.log(`${String(h).padStart(2)}:00  kept ${at.length}/${kept.length}  buying ${buying}  ${kept.map((x) => `${name(x.owner!)}:${s.whereabouts(x.owner!).activity}`).join(' ')}`);
  if (h >= 9 && h <= 17) counts.push(at.length);
  if (h >= 9 && h <= 17 && at.length < kept.length / 4) fails.push(`${h}:00 only ${at.length} of ${kept.length} stalls kept`);
}
const mean = counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length);
console.log(`kept on the whole, 9 to 17: ${mean.toFixed(1)} of ${kept.length}`);
if (mean < kept.length / 2) fails.push(`on the whole only ${mean.toFixed(1)} of ${kept.length} stalls kept`);
for (const f of fails) console.log(`FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
