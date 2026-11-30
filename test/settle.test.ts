import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import type { RoadSite, TownSite } from '../src/world/layout';
import { TownGround } from '../src/world/town';
import { SMALL } from './small';

// The land with its settlements and roads, laid out once (step 1d).
const { terrain, layout, home, basin } = openLand(parseSeed('adventron'), classic, SMALL);
const towns = layout.filter((d): d is TownSite => d.kind === 'town');
const roads = layout.filter((d): d is RoadSite => d.kind === 'road');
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
