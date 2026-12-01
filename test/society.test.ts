import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { audit } from '@futuremagic/mind';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { SECONDS_PER_GAME_MINUTE, Society, type SocietyWorld } from '../src/people/society';
import { interiorBlocked } from '@futuremagic/settlement';
import { toLocalOf, type Furnished } from '../src/world/furnish';
import { alongWay, wayLength } from '../src/world/townWays';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
/** Those who live in the smithy and the inn (the houses that are open): everyone else's day is the same, unseen. */
const FOLK = classic.inhabitants!.filter((d) => d.home.building === 'smithy' || d.home.building === 'inn');
const DAY = 1440;
/** A shower on the second day from ten to half past eleven; daylight from six to eighteen. */
const world: SocietyWorld = {
  rain: (_x, _z, t) => (t >= DAY + 600 && t < DAY + 690 ? 0.8 : 0),
  light: (t) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)),
  height: (x, z) => terrain.height(x, z),
};
const make = (start = 0) => new Society(1234, town, FOLK, world, start);

/** What each is doing every quarter hour of `days` days. */
function diary(s: Society, from: number, to: number, step = 15): Record<string, string[]> {
  const out: Record<string, string[]> = { brannoc: [], wenna: [] };
  for (let t = from; t < to; t += step) {
    s.advance(t);
    for (const id of Object.keys(out)) { const w = s.whereabouts(id, t); out[id].push(`${(t / 60 % 24).toFixed(2)} ${w.activity}${w.walking ? '>' : ''} ${w.act}`); }
  }
  return out;
}

test('up the steps into the smithy the floor rises a step at a time, never down into the ground between them', () => {
  const [house] = [...town.furnished().open.values()].filter((h) => h.building.kind === 'smithy');
  const b = house.building, v = Math.hypot(b.vx, b.vz);
  let was = -Infinity, steps = 0;
  // From three metres out before the door to two in, every 2 cm.
  for (let d = 3; d > -2; d -= 0.02) {
    const x = b.door[0] - (b.vx / v) * d, z = b.door[1] - (b.vz / v) * d;
    const y = town.stand(x, z) ?? terrain.height(x, z);
    if (was > -Infinity) {
      assert.ok(y > was - 0.02, `down ${(was - y).toFixed(2)} m going in at ${d.toFixed(2)} m from the door`);
      assert.ok(y - was < 0.35, `up ${(y - was).toFixed(2)} m at once at ${d.toFixed(2)} m from the door`);
      if (y - was > 0.1) steps++;
    }
    was = y;
  }
  assert.ok(steps >= 3, `${steps} steps up`);
});

test('out of the smithy and down its steps to the yard anvil one goes at a stair\'s pace', () => {
  const s = make();
  const [house] = [...town.furnished().open.values()].filter((h) => h.building.kind === 'smithy');
  const things = s.things, anvil = things.find({ area: house.yard }).find((t) => things.kindOf(t).id === 'yard-anvil')!;
  const from = `home:${house.building.id}`, to = `spot:${anvil.id}|0|0`;
  const way = s.wayBetween(from, to), secs = s.walk(from, to) * SECONDS_PER_GAME_MINUTE;
  const along = (k: number) => (s as unknown as { alongPaced(w: number[], k: number): number }).alongPaced(way, k);
  const N = 600, ys: number[] = [];
  for (let i = 0; i <= N; i++) { const p = alongWay(way, along(i / N)); ys.push(town.stand(p.x, p.z) ?? terrain.height(p.x, p.z)); }
  // The height over each second of the walk: down the flight no faster than a stair is walked (half a metre a
  // second, give or take a little for the one step one is on).
  const w = Math.max(1, Math.round(N / secs)), fall = ys[0] - Math.min(...ys);
  let fastest = 0;
  for (let i = 0; i + w <= N; i++) fastest = Math.max(fastest, Math.abs(ys[i + w] - ys[i]) / (w * secs / N));
  assert.ok(fall > 0.5, `down ${fall.toFixed(2)} m from the floor`);
  assert.ok(fastest < 0.6, `${fastest.toFixed(2)} m a second up or down`);
  // Out of the house to anywhere the day goes, and in again: down the flight and up it a step at a time, never off
  // the floor's edge or a step's side beside it. (Not the inn: the way there climbs onto the quay over its edge.)
  // (The town's own ground: the market, the well; not the strips out in the fields, a long walk over the land.)
  const outside = [to, ...things.find({ tags: 'outdoors' }).filter((t) => things.is(t, 'ground') && !things.is(t, 'field')).map((t) => `spot:${t.id}|0|0`), ...things.find({ area: house.yard }).map((t) => `spot:${t.id}|0|0`).filter((k) => { try { return s.placeOf(k).inside === undefined; } catch { return false; } })];
  const jumps: string[] = [];
  for (const there of outside) for (const [a, b] of [[from, there], [there, from]]) {
    const w = s.wayBetween(a, b);
    let prev: number | null = null;
    for (let d = 0; d <= wayLength(w); d += 0.05) {
      const p = alongWay(w, d), y = town.stand(p.x, p.z) ?? terrain.height(p.x, p.z);
      if (prev !== null && Math.abs(y - prev) > 0.25) { jumps.push(`${a} -> ${b}: ${(y - prev).toFixed(2)} m at ${d.toFixed(2)} m`); break; }
      prev = y;
    }
  }
  assert.deepEqual(jumps, []);
});

test('the smith and his daughter live their day: work, meals, the inn, rest', () => {
  const s = make();
  const d = diary(s, 0, DAY);
  const hours = (id: string, what: (l: string) => boolean) => d[id].filter(what).length / 4;
  const at = (id: string, h: number) => d[id][h * 4];
  assert.ok(hours('brannoc', (l) => / work hammer$/.test(l)) >= 6, `${hours('brannoc', (l) => / work hammer$/.test(l))} h at the anvil\n${d.brannoc.join('\n')}`);
  assert.match(at('brannoc', 3), /sleep/);
  assert.match(at('brannoc', 10), /work/);
  assert.ok(d.brannoc.some((l) => / eat eat$/.test(l)), 'he eats at the table');
  assert.ok(d.brannoc.some((l) => /^(19|20|21|22)\.\d+ inn /.test(l)), 'the inn in the evening (a walk of an hour or more across town first)');
  assert.ok(hours('wenna', (l) => / chores /.test(l)) >= 2, `${d.wenna.join('\n')}`);
  assert.ok(d.wenna.some((l) => / market /.test(l)), 'the market in the afternoon');
  assert.ok(!d.wenna.some((l) => /hammer/.test(l)), 'she is no smith');
  assert.match(at('wenna', 2), /sleep/);
});

test('rain sends the daughter in from her chores outside, and she goes back out when it stops', () => {
  const s = make();
  const where = (t: number) => { s.advance(t); const w = s.whereabouts('wenna', t); return { activity: w.activity, place: w.view.place, outside: !!w.view.from || /well|market|garden|woodpile|yard/.test(w.view.place) }; };
  const before = where(DAY + 595);
  assert.ok(before.outside && before.activity === 'chores', `out at her chores before the shower: ${JSON.stringify(before)}`);
  for (let t = DAY + 615; t < DAY + 690; t += 5) {
    const w = where(t);
    assert.ok(!/well|market|garden|woodpile|yard/.test(w.place), `under the roof at ${(t / 60 - 24).toFixed(2)}: ${JSON.stringify(w)}`);
  }
  let back = false;
  for (let t = DAY + 690; t < DAY + 780; t += 5) back ||= where(t).activity === 'chores';
  assert.ok(back, 'back at her chores within an hour and a half of the rain stopping');
});

test('nothing known that was not perceived, and the follow test: watched every minute, left alone, or saved and restored, the day ends the same', () => {
  // (Into the second day's shower: a night, a day, a night and a morning's rain.)
  const end = DAY + 720;
  const watched = make();
  for (let t = 0; t <= end; t += 1) { watched.advance(t); watched.whereabouts('brannoc', t); watched.whereabouts('wenna', t); }
  const alone = make();
  alone.advance(end);
  const first = make();
  first.advance(DAY + 333.5);
  const restored = new Society(1234, town, FOLK, world, 0, JSON.parse(JSON.stringify(first.snapshot())));
  restored.advance(end);
  const hash = (s: Society) => createHash('sha1').update(JSON.stringify(s.snapshot())).digest('hex');
  assert.equal(hash(watched), hash(alone));
  assert.equal(hash(restored), hash(alone));
  assert.deepEqual(audit(alone.community).problems, []);
});

test('a fight in the lane takes the smith from his anvil, and he goes back to work after', () => {
  const s = make();
  const t = DAY + 14 * 60;
  s.advance(t);
  const w = s.whereabouts('brannoc', t);
  assert.equal(w.activity, 'work');
  const witnesses = s.happen(
    { id: 'brawl', atoms: [{ predicate: 'fight_at', args: { who: 'carter', foe: 'drunkards', place: 'lane' } }], place: 'lane' },
    { x: w.x + 9, y: w.y, z: w.z + 9, loud: 60, size: 3 },
    t, { kind: 'fight', until: t + 15, data: { near: 0.9 } },
  );
  assert.ok(witnesses.includes('brannoc'), 'he hears it');
  s.advance(t + 5);
  const during = s.whereabouts('brannoc', t + 5).activity;
  assert.notEqual(during, 'work', 'he stops hammering');
  let back = false;
  for (let m = t + 20; m < t + 90; m += 5) back ||= s.whereabouts('brannoc', (s.advance(m), m)).activity === 'work';
  assert.ok(back, `back at the anvil after (during: ${during})`);
});

test('their ways go round the furniture and round the house, never through a wall or a table', () => {
  const s = make();
  const places = new Set<string>();
  for (let t = 0; t < DAY; t += 15) { s.advance(t); for (const id of ['brannoc', 'wenna']) places.add(s.whereabouts(id, t).view.place); }
  const h = s.residents.get('brannoc')!.home as Furnished, b = h.building;
  const through: string[] = [];
  for (const from of places) for (const to of places) {
    if (from === to) continue;
    const w = s.wayBetween(from, to), L = wayLength(w);
    // The first and last half metre are the body stepping off and onto its spot (a stool, the bed's side).
    for (let d = 0.5; d < L - 0.5; d += 0.1) {
      const p = alongWay(w, d), [la, lb] = toLocalOf(b, p.x, p.z);
      if (Math.abs(la) < b.hu && Math.abs(lb) < b.hv && interiorBlocked(h.plan, la, lb, 0.12, 0, true)) { through.push(`${from} -> ${to} at ${d.toFixed(1)} m`); break; }
    }
  }
  assert.deepEqual(through, []);
});

test('every way between outside and in goes in and out by the door, never through a wall (from the garden, the yard, under a window)', () => {
  const s = make();
  const places: string[] = [];
  // (The taproom's many alike: one of each kind.)
  const kinds = new Set<string>();
  // (Not the shut houses' yard work: no way leads into a shut house, and their ways to the streets are the streets' own.)
  const open = new Set([...town.furnished().open.values()].flatMap((h) => [h.room, h.yard]));
  for (const t of s.things.find({})) {
    if (t.area?.endsWith(':yard') && !open.has(t.area)) continue;
    if (t.area?.startsWith('inn:') && kinds.has(t.kind)) continue;
    kinds.add(t.kind);
    s.things.kindOf(t).offers.forEach((_, i) => places.push(`spot:${t.id}|${i}|0`));
  }
  for (const r of s.residents.values()) if ('plan' in r.home) places.push(`home:${r.home.building.id}`);
  places.push('inn');
  const inside = places.filter((p) => s.placeOf(p).inside !== undefined), outside = places.filter((p) => s.placeOf(p).inside === undefined);
  assert.ok(inside.length > 0 && outside.length > 0);
  // Which house's walls a point is within, and where (its own frame: the door at u 0, v -hv).
  let near = town.plan.buildings;
  const within = (x: number, z: number): { id: number; u: number; v: number } | null => {
    for (const b of near) {
      const [u, v] = toLocalOf(b, x, z);
      if (Math.abs(u) < b.hu && Math.abs(v) < b.hv) return { id: b.id, u, v };
    }
    return null;
  };
  const wrong: string[] = [];
  const check = (what: string, w: readonly number[]) => {
    const L = wayLength(w);
    // (Only the houses by the way, and the way walked leg by leg.)
    near = town.plan.buildings.filter((b) => {
      for (let i = 0; i + 3 < w.length; i += 2) {
        const sx = w[i + 2] - w[i], sz = w[i + 3] - w[i + 1], l2 = sx * sx + sz * sz;
        const f = l2 > 0 ? Math.max(0, Math.min(1, ((b.cx - w[i]) * sx + (b.cz - w[i + 1]) * sz) / l2)) : 0;
        if (Math.hypot(w[i] + sx * f - b.cx, w[i + 1] + sz * f - b.cz) < b.hu + b.hv + 1) return true;
      }
      return Math.hypot(w[0] - b.cx, w[1] - b.cz) < b.hu + b.hv + 1;
    });
    let was = within(w[0], w[1]), leg = 0, legAt = 0;
    for (let d = 0.1; d <= L; d += 0.1) {
      while (leg + 4 < w.length && d > legAt + Math.hypot(w[leg + 2] - w[leg], w[leg + 3] - w[leg + 1])) { legAt += Math.hypot(w[leg + 2] - w[leg], w[leg + 3] - w[leg + 1]); leg += 2; }
      const p = alongWay(w.slice(leg, leg + 4), d - legAt), now = within(p.x, p.z);
      // Each crossing of a house's walls, in or out: through its doorway (across the front wall, about the door's middle).
      const cross = now && now.id !== was?.id ? now : was && was.id !== now?.id ? was : null;
      if (cross) {
        const b = town.plan.buildings[cross.id];
        if (Math.abs(cross.u) > 0.7 || cross.v > -b.hv + 0.3) { wrong.push(`${what}: across a wall of ${b.kind} ${b.id} at ${d.toFixed(1)} m (${cross.u.toFixed(2)}, ${cross.v.toFixed(2)})`); return; }
      }
      was = now;
    }
  };
  for (const a of outside) for (const b of inside) { check(`${a} -> ${b}`, s.wayBetween(a, b)); check(`${b} -> ${a}`, s.wayBetween(b, a)); }
  // From just outside each wall of each house lived in (under a window, at its back) to every place inside it.
  for (const r of s.residents.values()) {
    if (!('plan' in r.home)) continue;
    const b = r.home.building;
    for (const [u, v] of [[b.hu + 0.6, 0], [-b.hu - 0.6, 0], [0, b.hv + 0.6], [b.hu * 0.6, -b.hv - 0.6]]) {
      const x = b.cx + u * Math.cos(b.angle) + v * b.vx, z = b.cz + u * Math.sin(b.angle) + v * b.vz;
      if (within(x, z)) continue;
      for (const to of inside) check(`(${u.toFixed(1)}, ${v.toFixed(1)}) by ${b.kind} -> ${to}`, s.wayFrom(x, z, to));
    }
  }
  assert.deepEqual(wrong, []);
});

test('of an evening the neighbours from the shut houses fill the inn\'s benches, and leave their mugs on its tables', () => {
  const s = new Society(1234, town, classic.inhabitants!, world, 17 * 60);
  const staff = new Set(FOLK.map((d) => d.id));
  const drinkers = new Set<string>();
  // (Till half past nine: those at work out of doors till dusk come home from it first.)
  for (let t = 17 * 60; t <= 21.5 * 60; t += 15) {
    s.advance(t);
    for (const id of s.residents.keys()) {
      const w = s.whereabouts(id, t);
      if (!staff.has(id) && !w.walking && w.activity === 'inn' && /^spot:/.test(w.view.place)) drinkers.add(id);
    }
  }
  assert.ok(drinkers.size >= 8, [...drinkers].join(' '));
  const inn = [...town.furnished().open.values()].find((h) => h.building.kind === 'inn')!;
  assert.ok(s.things.find({ area: inn.room }).some((t) => s.things.is(t, 'mug') && !town.furnished().things.has(t.id)), 'a mug left behind');
});
