/**
 * The levelling journey of a land (a slow check: `npm run check:ladder [seed ...]`). It reads the same seeded layout and
 * rules the game does, never one town: the camps each settlement's people talk of (people/lore.ts) and what they make
 * of each for a hero of each level (world/wilds.ts campRisk, the rule people speak by).
 *  - The settlements: every one has houses, the start town a town's worth (START_HOUSES).
 *  - The start: the settlement nearest the start tells of a camp a level 1 hero can take on alone, within FIRST_FAR.
 *  - The journey: at every level up to the land's highest camps, some settlement tells of a camp to go on with, alone
 *    (risk -1 or 0) or with company (risk 1). A level nobody tells of anything for is a dead end on the way up.
 * Prints, per level, how many settlements tell of something and how many camps there are at all (a gap with camps
 * but no settlement telling of them is a lore gap; a gap with no camps is the layout's).
 */
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../../src/world/land';
import { settingById } from '../../src/setting/index';
import { campRisk, wildsNear } from '../../src/world/wilds';
import { campsTalkedOf } from '../../src/people/lore';
import type { TownSite } from '../../src/world/layout';

/** A first fight farther than this from the start's settlement (m) is no first fight: a fresh hero needs one within a walk. */
const FIRST_FAR = 1000;
/** The start town has at least this many houses: a new game begins among people. */
const START_HOUSES = 20;
/** Something to go on with at level `l`: a camp `l` can take on alone and still learn from, or one for company. */
const fits = (risk: number) => risk >= -1 && risk <= 1;

const seeds = process.argv.slice(2).length ? process.argv.slice(2) : ['adventron', '1', '2', '3'];
const setting = settingById('classic');
let failed = 0;
for (const name of seeds) {
  const t0 = performance.now();
  const laid = openLand(parseSeed(name), setting);
  const camps = wildsNear(laid.layout, setting.camps, setting.growth);
  const all = camps(laid.home.x, laid.home.z, Infinity);
  const top = all.reduce((m, c) => Math.max(m, c.level), 0);
  const towns = laid.layout.filter((p): p is TownSite => p.kind === 'town');
  // Every settlement has houses (people to meet), the start a town's worth.
  for (const t of laid.terrain.towns) {
    const least = t.decision.id === 'town:start' ? START_HOUSES : 1;
    if (t.plan.buildings.length < least) { failed++; console.log(`  FAIL ${name}: ${t.decision.id} has ${t.plan.buildings.length} houses (at least ${least})`); }
  }
  const told = new Map(towns.map((t) => [t.id, campsTalkedOf(camps, t.x, t.z)]));
  // The start.
  const start = towns.reduce((b, t) => (Math.hypot(t.x - laid.home.x, t.z - laid.home.z) < Math.hypot(b.x - laid.home.x, b.z - laid.home.z) ? t : b));
  const first = told.get(start.id)!.find((c) => campRisk(c, 1) <= 0 && c.far <= FIRST_FAR);
  if (!first) { failed++; console.log(`  FAIL ${name}: the start (${start.id}) tells of no first fight within ${FIRST_FAR} m`); }
  // The journey.
  const row: string[] = [], dead: number[] = [];
  for (let l = 1; l <= top; l++) {
    const tellers = towns.filter((t) => told.get(t.id)!.some((c) => fits(campRisk(c, l)))).length;
    const there = all.filter((c) => fits(campRisk(c, l))).length;
    row.push(`L${l} ${tellers}/${there}`);
    if (!tellers) dead.push(l);
  }
  if (dead.length) { failed++; console.log(`  FAIL ${name}: nobody tells of anything to go on with at level ${dead.join(', ')}`); }
  console.log(`${name}: ${towns.length} settlements, ${all.length} camps up to level ${top}; first fight ${first ? `${first.foe} L${first.level} ${first.far.toFixed(0)} m from ${start.id}` : 'none'}`);
  console.log(`  settlements telling / camps, by level: ${row.join('  ')} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}
if (failed) { console.log(`${failed} failure(s)`); process.exit(1); }
