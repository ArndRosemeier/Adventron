/**
 * The word check (`npm run check:word`, a slow check, plan 3e "news of an event reaches the far village late, and
 * sometimes wrong"): every settlement of the default land with all its people and the travellers between them, the
 * same as the game runs them, over some days. On the first morning someone in the start town is taken by goblins
 * before the eyes of whoever is near. Prints, for each settlement, when its first person heard of it, through how many
 * mouths, how many there know by the end, and what they believe took them (the retelling may make goblins bandits).
 * Exits 1 when a settlement knew before any traveller from where it was known could have come, or none beyond the
 * town heard of it at all.
 *
 * `--days=n` (default 9) how long; `--folk=n` only the first n people of each settlement besides its travellers (quicker).
 */
import { parseSeed } from '@futuremagic/core';
import { audit } from '@futuremagic/mind';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Society, type SocietyWorld } from '../../src/people/society';
import { Journeys, travelWorld } from '../../src/people/travel';
import { travelNet } from '../../src/world/travelNet';
import { fetchFrom } from '../../src/world/fetchFrom';
import { wildsNear } from '../../src/world/wilds';
import { SMALL } from '../../test/small';

const arg = (k: string, d: number) => Number(process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d);
const DAYS = arg('days', 9), FOLK = arg('folk', Infinity), DAY = 1440, SEED = parseSeed('adventron');
const at0 = performance.now();
const { terrain, layout } = openLand(SEED, classic, SMALL);
const towns = terrain.towns;
const net = travelNet(layout, towns.map((t) => ({ id: t.decision.id, near: (x: number, z: number, r: number) => t.near(x, z, r) })));
const casts = new Map(towns.map((t) => [t.decision.id, castOf(SEED, { id: t.decision.id, plan: t.plan }, classic)]));
const journeys = new Journeys(SEED, net, casts);
const societies = new Map<string, Society>();
const world: SocietyWorld = {
  rain: () => 0,
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
  whereFrom: fetchFrom(terrain),
  camps: wildsNear(layout, classic.camps, classic.growth),
  travel: travelWorld(journeys, (id) => societies.get(id) ?? null),
};
for (const t of towns) {
  const id = t.decision.id, all = casts.get(id)!;
  const folk = all.filter((d, i) => i < FOLK || journeys.travels(d.id));
  societies.set(id, new Society(SEED, t, folk, world, 0));
}
console.log(`land and people laid out in ${((performance.now() - at0) / 1000).toFixed(1)} s: ${[...societies].map(([id, s]) => `${id} ${s.residents.size}`).join(', ')}`);

// The first morning: someone of the town taken at the market, before whoever is near.
const town = societies.get('town:start')!, WHEN = 9 * 60;
town.advance(WHEN);
const victim = town.inhabitants.find((d) => !journeys.travels(d.id) && !d.tags.includes('child') && !town.whereabouts(d.id, WHEN).hidden)!;
const w = town.whereabouts(victim.id, WHEN);
town.take(victim.id, 'goblin', w.x + 40, w.z + 40, WHEN);
console.log(`${victim.name} (${victim.id}) taken by goblins at ${(WHEN / 60).toFixed(0)}:00 on day 0`);

// All of them on, an hour at a time, in turn (as the game does near and far).
const first = new Map<string, { t: number; hops: number; by: string }>();
const knows = (s: Society, id: string, t: number) => s.community.belief(id, { predicate: 'taken', args: { who: victim.id } }, t);
for (let t = WHEN + 60; t <= DAYS * DAY; t += 60) {
  const a = performance.now();
  for (const [id, s] of societies) {
    s.advance(t);
    if (first.has(id)) continue;
    for (const r of s.residents.values()) {
      if (s.isVisitor(r.def.id)) continue;
      const b = knows(s, r.def.id, t);
      if (b) { first.set(id, { t, hops: b.evidence[0].via.length - 1, by: String(b.atom.args.by) }); break; }
    }
  }
  if (performance.now() - a > 20000) console.log(`  (hour ${t / 60}: ${((performance.now() - a) / 1000).toFixed(1)} s)`);
}
const end = DAYS * DAY;
let bad = 0;
const day = (t: number) => `day ${Math.floor(t / DAY)} ${String(Math.floor((t % DAY) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
for (const [id, s] of societies) {
  const f = first.get(id), locals = [...s.residents.values()].filter((r) => !s.isVisitor(r.def.id));
  const said = new Map<string, number>();
  for (const r of locals) { const b = knows(s, r.def.id, end); if (b) said.set(String(b.atom.args.by), (said.get(String(b.atom.args.by)) ?? 0) + 1); }
  const soonest = id === 'town:start' ? WHEN : WHEN + net.distance('town:start', id) / 3.25;
  if (f && f.t < soonest) { bad++; console.log(`  !! ${id} knew at ${day(f.t)}, before anyone could have walked there`); }
  const problems = audit(s.community).problems;
  if (problems.length) { bad++; console.log(`  !! ${id}: ${problems.length} beliefs not earned, e.g. ${problems[0]}`); }
  console.log(`${id.padEnd(11)} ${String(Math.round(net.distance('town:start', id))).padStart(5)} m  ${f ? `first heard ${day(f.t)} after ${f.hops} mouths` : 'never heard'}; by the end ${[...said.values()].reduce((a, b) => a + b, 0)}/${locals.length} know: ${[...said].map(([k, n]) => `${n} say ${k}s`).join(', ')}`);
}
if (first.size < 2) { bad++; console.log('  !! nobody beyond the town heard of it'); }
console.log(`${((performance.now() - at0) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);
