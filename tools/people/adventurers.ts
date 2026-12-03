/**
 * The adventurers check (`npm run check:adventurers`, a slow check, plan 4b "adventuring is an occupation any NPC can
 * take up"): the settlements of the default land with all their people, as the game runs them, over some days, with the
 * camps of the layout about them. Prints who took up adventuring, when and why, their days out (won, hurt) and whether
 * they gave it up, who went out together and who left their party and why, and how many of their neighbours have heard of it. Exits 1 when anyone took it up who may not (a
 * child, one a house depends on), a settlement has more than its room, the land more than nine, any belief is not
 * earned (the mind audit), or nobody went out at all.
 *
 * `--days=n` (default 12) how long; `--towns=a,b` only these settlements (default the start town and village:2).
 */
import { parseSeed } from '@futuremagic/core';
import { audit } from '@futuremagic/mind';
import { openLand } from '../../src/world/land';
import { classic } from '../../src/setting/classic/index';
import { castOf } from '../../src/people/cast';
import { Society, type SocietyWorld } from '../../src/people/society';
import { roomFor } from '../../src/people/calling';
import { fetchFrom } from '../../src/world/fetchFrom';
import { wildsNear } from '../../src/world/wilds';
import { SMALL } from '../../test/small';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DAYS = Number(arg('days') ?? 12), DAY = 1440, SEED = parseSeed('adventron');
const at0 = performance.now();
const { terrain, layout } = openLand(SEED, classic, SMALL);
const ids = (arg('towns') ?? 'town:start,village:2').split(',');
const world: SocietyWorld = {
  rain: () => 0,
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
  whereFrom: fetchFrom(terrain),
  camps: wildsNear(layout, classic.camps, classic.growth),
};
const societies = new Map(ids.map((id) => {
  const t = terrain.town(id)!;
  return [id, new Society(SEED, t, castOf(SEED, { id, plan: t.plan }, classic), world, 0)] as const;
}));
console.log(`laid out in ${((performance.now() - at0) / 1000).toFixed(1)} s: ${[...societies].map(([id, s]) => `${id} ${s.residents.size} (room for ${roomFor(s.residents.size)})`).join(', ')}`);

const day = (t: number) => `day ${Math.floor(t / DAY)} ${String(Math.floor((t % DAY) / 60)).padStart(2, '0')}:${String(Math.round(t % 60)).padStart(2, '0')}`;
const seenUp = new Map<string, string>();
let bad = 0, most = 0;
for (let t = 60; t <= DAYS * DAY; t += 60) {
  let all = 0;
  for (const [id, s] of societies) {
    s.advance(t);
    const now = s.adventuring;
    all += now.length;
    if (now.length > roomFor(s.residents.size)) { bad++; console.log(`  !! ${id} has ${now.length} adventurers at ${day(t)}`); }
    for (const who of now) {
      if (seenUp.has(who)) continue;
      const d = s.residents.get(who)!.def;
      seenUp.set(who, id);
      console.log(`${day(t)}  ${id}: ${d.name} (${d.day}) took it up, ${s.calling(who)!.why}`);
      if (d.tags.includes('child') || ['elder', 'keeper', 'reeve', 'innkeeper', 'smith', 'scribe', 'merchant', 'carter'].includes(d.day)) { bad++; console.log('  !! who may not'); }
    }
  }
  most = Math.max(most, all);
}
const end = DAYS * DAY;
let ventures = 0;
for (const [id, s] of societies) {
  const snap = s.snapshot().calling;
  for (const [who, c] of Object.entries(snap?.adventurers ?? {})) {
    ventures += c.ventures;
    const heard = [...s.residents.keys()].filter((o) => o !== who && s.community.belief(o, { predicate: 'took_up', args: { who } }, end)).length;
    console.log(`${id}: ${s.residents.get(who)!.def.name} ${c.ventures} days out, ${c.won} won, ${c.ventures - c.won - c.hurt} driven off, ${c.hurt} hurt${c.mending && c.mending > end ? ' (mending)' : ''}; ${heard}/${s.residents.size - 1} have heard`);
  }
  for (const p of Object.values(snap?.parties ?? {})) console.log(`${id}: party of ${p.members.map((m) => s.residents.get(m)!.def.name).join(', ')} since ${day(p.since)}`);
  for (const r of s.residents.keys()) for (const b of s.community.beliefs(r, { predicate: 'left', args: { who: r } }, end)) console.log(`${id}: ${s.residents.get(r)!.def.name} left ${s.residents.get(String(b.atom.args.with))?.def.name ?? b.atom.args.with} ${day(b.aboutTime)}, ${String(b.atom.args.why).slice(4)}`);
  for (const [who, r] of Object.entries(snap?.retired ?? {})) console.log(`${id}: ${s.residents.get(who)!.def.name} gave it up ${day(r.at)}, ${r.why}`);
  const problems = audit(s.community).problems;
  if (problems.length) { bad++; console.log(`  !! ${id}: ${problems.length} beliefs not earned, e.g. ${problems[0]}`); }
}
if (most > 9) { bad++; console.log(`  !! ${most} adventurers at once`); }
if (!ventures) { bad++; console.log('  !! nobody went out'); }
console.log(`${((performance.now() - at0) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);
