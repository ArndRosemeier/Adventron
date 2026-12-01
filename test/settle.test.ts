import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import type { CampSite, RoadSite, TownSite } from '../src/world/layout';
import { TownGround } from '../src/world/town';
import { TownWays, alongWay, wayLength } from '../src/world/townWays';
import { SMALL } from './small';

// The land with its settlements and roads, laid out once (step 1d).
const { terrain, layout, home, basin } = openLand(parseSeed('adventron'), classic, SMALL);
const towns = layout.filter((d): d is TownSite => d.kind === 'town');
const roads = layout.filter((d): d is RoadSite => d.kind === 'road');
const camps = layout.filter((d): d is CampSite => d.kind === 'camp');
const b = basin!;

test('the start town is a harbour town on the coast, and the game begins on its market', () => {
  const start = towns[0];
  assert.equal(start.id, 'town:start');
  assert.equal(start.size, 'town');
  assert.ok(start.harbour, 'it has a harbour');
  b.frame(start.harbour.x, start.harbour.z);
  assert.ok(Math.abs(b.u - b.coastAt(b.v)) < 700, `its harbour is on the coast (${(b.u - b.coastAt(b.v)).toFixed(0)} m off its line)`);
  assert.ok(terrain.waterDepth(start.x, start.z) <= 0, 'its market is dry');
  assert.ok(Math.hypot(home.x - start.x, home.z - start.z) < start.radius, 'the hero starts in it');
  assert.ok(terrain.town(start.id)!.plan.harbour, 'its plan has a quay');
});

test('villages and farmsteads stand inside the basin on dry land, apart', () => {
  const villages = towns.filter((d) => d.size === 'village'), farms = towns.filter((d) => d.size === 'hamlet');
  assert.ok(villages.length >= 2 && villages.length <= 3, `${villages.length} villages`);
  assert.ok(farms.length >= 3, `${farms.length} farmsteads`);
  for (const d of towns) {
    assert.ok(b.inside(d.x, d.z, 300), `${d.id} is well inside the ring`);
    assert.ok(terrain.waterDepth(d.x, d.z) <= 0, `${d.id} is on dry land`);
    for (const o of towns) if (o !== d) assert.ok(Math.hypot(o.x - d.x, o.z - d.z) > 500, `${d.id} and ${o.id} apart`);
  }
});

test('roads join every settlement and lead up to every pass, round the buildings', () => {
  const ends = new Set(roads.flatMap((r) => [r.from, r.to]));
  for (const d of towns) assert.ok(ends.has(d.id), `a way serves ${d.id}`);
  for (const p of layout) if (p.kind === 'pass') assert.ok(ends.has(p.id), `a way leads to ${p.id}`);
  for (const d of towns) if (d.size === 'village') assert.ok(roads.some((r) => r.way === 'road' && r.to === d.id && r.from === 'town:start'), `a road from the start town to ${d.id}`);
  for (const r of roads) {
    for (let k = 0; k < r.pts.length; k += 3) {
      assert.ok(terrain.townGround(r.pts[k], r.pts[k + 2]) !== TownGround.Building, `${r.id} runs through a building at ${r.pts[k]}, ${r.pts[k + 2]}`);
      assert.ok(b.inside(r.pts[k], r.pts[k + 2], 0), `${r.id} stays in the basin`);
    }
  }
});

test('a town\'s streets leave towards the places it is joined to', () => {
  for (const d of towns) assert.ok(d.roads && d.roads.length >= 1, `${d.id} has its roads out`);
});

test('camp levels rise with distance from the start town, from 1 to 20', () => {
  assert.ok(camps.length > 100, `${camps.length} camps`);
  const start = towns[0], far = (c: CampSite) => Math.hypot(c.x - start.x, c.z - start.z);
  const sorted = [...camps].sort((a, b) => far(a) - far(b)), third = Math.floor(sorted.length / 3);
  const mean = (cs: CampSite[]) => cs.reduce((s, c) => s + c.level, 0) / cs.length;
  const near = mean(sorted.slice(0, third)), mid = mean(sorted.slice(third, 2 * third)), out = mean(sorted.slice(2 * third));
  assert.ok(near < mid && mid < out, `mean levels by distance: ${near.toFixed(1)}, ${mid.toFixed(1)}, ${out.toFixed(1)}`);
  assert.ok(camps.every((c) => c.level >= 1 && c.level <= 20), 'levels within 1 to 20');
  assert.ok(camps.filter((c) => c.level <= 2).length >= 3, 'camps for a fresh hero');
  assert.ok(camps.some((c) => c.level >= 18), 'camps for a seasoned one');
  // The nearest camp of each level band is no nearer than the band below's nearest (give or take a band's width).
  const nearestOf = (lo: number, hi: number) => Math.min(...camps.filter((c) => c.level >= lo && c.level <= hi).map(far));
  assert.ok(nearestOf(1, 5) < nearestOf(11, 15) && nearestOf(6, 10) < nearestOf(16, 20), 'the higher bands lie farther out');
});

test("no camp's aggro reaches a road, and none stands in a settlement", () => {
  const widest = classic.aggro.max;
  for (const c of camps) {
    // Its farthest foe: a post, or a patrol's round.
    const out = Math.max(...c.posts.flatMap((p) => [Math.hypot(p.x - c.x, p.z - c.z), ...(p.round ?? []).flatMap((_, i, a) => (i % 2 ? [] : [Math.hypot(a[i] - c.x, a[i + 1] - c.z)]))]));
    for (const r of roads) for (let k = 0; k < r.pts.length; k += 3) {
      const d = Math.hypot(r.pts[k] - c.x, r.pts[k + 2] - c.z);
      assert.ok(d > out + widest + 2.75, `${c.id}'s farthest foe (${out.toFixed(0)} m out) sets on a hero ${(d - out - widest).toFixed(0)} m into ${r.id}`);
    }
    assert.equal(terrain.townGround(c.x, c.z), TownGround.None, `${c.id} is out of every settlement`);
  }
});

test('the smithy stands open: one walks in through its doorway onto its floor, and its walls and forge stand in the way', () => {
  const town = terrain.town('town:start')!;
  const b = town.plan.buildings.find((x) => x.kind === 'smithy')!;
  const h = town.openHouse(b.id)!;
  assert.ok(h, 'the smithy is furnished');
  const S = h.plan.storeys[0];
  const at = (a: number, v: number): [number, number] => [b.cx + a * Math.cos(b.angle) + v * b.vx, b.cz + a * Math.sin(b.angle) + v * b.vz];
  // Straight in through the doorway, from a step before it to the middle of the room.
  for (let v = -b.hv - 1; v <= 0; v += 0.1) assert.ok(!town.solid(...at(0, v), 0.3), `free at v ${v.toFixed(1)}`);
  assert.ok(Math.abs(town.stand(...at(0, 0))! - (b.floorY + S.y)) < 1e-9, 'on its floor inside');
  // Beside the doorway the front wall stands; the side walls and the forge too.
  assert.ok(town.solid(...at(b.hu - 0.5, -b.hv), 0.3), 'the front wall');
  assert.ok(town.solid(...at(S.a1 - 0.1, 0), 0.3), 'a side wall from inside');
  const forge = h.plan.fixtures.find((f) => f.kind === 'forge')!;
  assert.ok(town.solid(...at(forge.a, forge.b), 0.3), 'the forge');
  assert.ok(town.furnished().things.find({ area: h.room }).some((t) => t.kind === 'cot'), 'her bed inside');
});

test('rain stops at the smithy\'s roof: under it the roof is overhead, in the street before its door the sky', () => {
  const town = terrain.town('town:start')!;
  const b = town.plan.buildings.find((x) => x.kind === 'smithy')!;
  const S = town.openHouse(b.id)!.plan.storeys[0];
  const at = (a: number, v: number): [number, number] => [b.cx + a * Math.cos(b.angle) + v * b.vx, b.cz + a * Math.sin(b.angle) + v * b.vz];
  const head = b.floorY + S.y + 2;
  for (const [a, v] of [[0, 0], [b.hu - 0.3, b.hv - 0.3], [-b.hu + 0.3, -b.hv + 0.3]]) assert.ok(town.roofOver(...at(a, v)) > head, `a roof over the room at ${a.toFixed(1)}, ${v.toFixed(1)}`);
  assert.ok(terrain.roofOver(...at(0, 0)) > head, 'the land knows the town\'s roofs');
  assert.equal(town.roofOver(...at(0, -b.hv - 3)), -Infinity, 'open sky in the street before the door');
});

test('people walk from the smithy to the inn along the streets, through no building', () => {
  const town = terrain.town('town:start')!;
  const ways = new TownWays(town.plan);
  const door = (k: string) => { const b = town.plan.buildings.find((x) => x.kind === k)!; return [b.door[0], b.door[1]] as const; };
  const [ax, az] = door('smithy'), [bx, bz] = door('inn');
  // The quickest of three routings (the same work each time, nothing kept between them): a slow route is slow every
  // time, a busy machine only now and then.
  let p: number[] = [], ms = Infinity;
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    p = ways.route(ax, az, bx, bz);
    ms = Math.min(ms, performance.now() - t0);
  }
  assert.ok(ms < 50, `${ms.toFixed(1)} ms at best of three`);
  assert.deepEqual([p[0], p[1], p.at(-2), p.at(-1)], [ax, az, bx, bz]);
  const L = wayLength(p), straight = Math.hypot(bx - ax, bz - az);
  assert.ok(L >= straight - 1e-6 && L < straight * 2, `${L.toFixed(0)} m for ${straight.toFixed(0)} m as the crow flies`);
  let blocked = 0;
  for (let d = 1.5; d < L - 1.5; d += 0.5) { const q = alongWay(p, d); if (town.solid(q.x, q.z, 0.25)) blocked++; }
  assert.equal(blocked, 0, 'no stretch runs through a wall');
});
