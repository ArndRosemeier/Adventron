import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { basinLand, passSites } from '../src/world/land';
import { layOutPass } from '../src/world/passGate';
import { hitsSolid, type Solid } from '../src/world/sites';
import type { PassSite } from '../src/world/layout';
import { slideOf } from '../src/world/rocks';
import { classic } from '../src/setting/classic/index';
import { WALK, Walker, type WalkWorld } from '../src/game/walker';
import { SMALL } from './small';

const { terrain, basin, home } = basinLand(parseSeed('adventron'), classic, SMALL);

/** Metres a straight walk goes between looks at the ground. */
const STEP = 2;
/** A rise at least this high (m), every step of it steeper than the hero walks, is a cliff: the walk ends at it. */
const CLIFF = 12;

/**
 * Walks straight from the start along `bearing` and says how it ends: at the sea, at a cliff of the ring, or out
 * past the ring (a way out). A steep bank inside the land is stepped round (the walk goes on beyond it): only the
 * ring has to hold.
 */
function walk(bearing: number): { end: 'sea' | 'cliff' | 'out'; x: number; z: number } {
  const dx = Math.cos(bearing), dz = Math.sin(bearing);
  let x = home.x, z = home.z, h = terrain.height(x, z), rise = 0;
  for (let d = 0; d < 20000; d += STEP) {
    const nx = x + dx * STEP, nz = z + dz * STEP, nh = terrain.height(nx, nz);
    if (terrain.waterDepth(nx, nz, nh) > 0 && nh < 0.3) return { end: 'sea', x: nx, z: nz };
    const steep = (nh - h) / STEP > WALK.maxSlope;
    rise = steep ? rise + (nh - h) : 0;
    if (rise >= CLIFF && !basin!.inside(nx, nz, 300)) {
      assert.equal(terrain.climbable(nx, nz), null, `holds on the ring's cliff at ${nx.toFixed(0)}, ${nz.toFixed(0)}`);
      return { end: 'cliff', x: nx, z: nz };
    }
    x = nx; z = nz; h = nh;
    if (!basin!.inside(x, z, -3000)) return { end: 'out', x, z };
  }
  return { end: 'out', x, z };
}

test('basin: every straight walk from the start ends at the sea or at a cliff of the ring (16 bearings)', () => {
  assert.ok(basin, 'the classic setting has a basin');
  const ends = { sea: 0, cliff: 0 };
  for (let k = 0; k < 16; k++) {
    const r = walk((k * Math.PI * 2) / 16);
    assert.notEqual(r.end, 'out', `bearing ${k}/16 walks out of the land at ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`);
    ends[r.end as 'sea' | 'cliff']++;
  }
  // The sea on one side, the mountains on the other three.
  assert.ok(ends.sea >= 3 && ends.cliff >= 5, JSON.stringify(ends));
});

test('basin: the start stands on dry, gentle land inside the ring, about 8 by 8 km of it', () => {
  assert.ok(basin!.inside(home.x, home.z, 1500));
  assert.ok(home.elevation > 2);
  assert.equal(basin!.half * 2, 8000);
  // Land all across the middle line, from the back wall's foot to the coast.
  for (let u = -basin!.half + 400; u < basin!.coastAt(0) - 200; u += 400) {
    const p = basin!.world(u, 0);
    assert.ok(terrain.skeleton.elevation(p.x, p.z) > 0, `sea at u ${u}`);
  }
});

test('basin: the sea carries a swimmer heading out back before the edge of the drawn sea', () => {
  const b = basin!, sk = terrain.skeleton, flow = { x: 0, z: 0 };
  const world: WalkWorld = {
    height: (x, z) => sk.elevation(x, z),
    rockSurface: () => null,
    waterLevel: (x, _y, z) => (sk.elevation(x, z) < 0 ? 0 : null),
    current: (x, z) => b.current(x, z, flow),
  };
  // Straight out, out at a slant both ways, and along the coast past the headlands.
  for (const [du, dv] of [[1, 0], [1, 1], [1, -1], [0.2, 1], [0.2, -1]]) {
    const from = b.world(b.coastAt(0) + 300, 0), to = b.world(b.coastAt(0) + 300 + du, dv);
    const dx = to.x - from.x, dz = to.z - from.z;
    const w = new Walker(world);
    w.pos.x = from.x; w.pos.z = from.z; w.pos.y = -0.9; w.mode = 'swim';
    let most = -Infinity;
    for (let t = 0; t < 600; t += 0.1) {
      w.step({ forward: 1, strafe: 0, heading: Math.atan2(-dx, -dz), walk: false, up: false, down: false }, 0.1);
      most = Math.max(most, b.offshore(w.pos.x, w.pos.z));
    }
    assert.ok(most < 450, `heading ${du}, ${dv}: ${most.toFixed(0)} m past the safe water`);
    b.frame(w.pos.x, w.pos.z);
    assert.ok(Math.abs(b.v) < b.half, `heading ${du}, ${dv}: out past the headlands`);
  }
});

test('basin: each pass is in the layout with its seal, drawn, and shut: a walk up its valley ends at the seal', () => {
  const b = basin!, passes = passSites(terrain, b);
  assert.deepEqual(passes.map((p) => p.seal).sort(), ['gate', 'landslide', 'snow']);
  for (const p of passes) {
    const def = b.passes.find((q) => p.id.endsWith(q.seal))!.def;
    const gate = layOutPass(p, (x, z) => terrain.height(x, z));
    assert.equal(!!gate, p.seal === 'gate', `${p.id}: a gatehouse only for the gate`);
    if (gate) assert.ok(gate.mesh.index.length > 300, `${p.id}: the gatehouse is drawn`);
    if (p.seal === 'landslide') assert.ok(slideOf(terrain, Math.floor(p.x / 256) * 256 - 256, Math.floor(p.z / 256) * 256 - 256, 768).length / 5 > 20, `${p.id}: its blocks lie on it`);
    // Up the valley from its mouth towards the seal, going round what is too steep (a brook's falls, rough rock) as a
    // walker would, but never out of the valley.
    const r = valleyWalk(p, def.length - 100, def.half, gate?.solids ?? null);
    const best = (r.x - p.x) * p.ox + (r.z - p.z) * p.oz, end = r.end;
    assert.ok(best < 25, `${p.id}: a walk gets ${best.toFixed(0)} m past the seal`);
    assert.equal(end, p.seal === 'gate' ? 'gate' : 'cliff', `${p.id}: the walk ends at ${end}`);
    assert.ok(best > -25, `${p.id}: the furthest walk ends ${best.toFixed(0)} m before the seal`);
  }
});

/**
 * A walk up a pass's valley from `from` metres before its seal: straight on, and where the next step is a cliff or a
 * wall, the nearest way on to either side within the valley floor (a few metres at a time). Ends at what it cannot
 * get round.
 */
function valleyWalk(p: PassSite, from: number, half: number, solids: readonly Solid[] | null): { end: string; x: number; z: number } {
  const ax = p.ox, az = p.oz, bx = -p.oz, bz = p.ox;
  let a = -from, b = 0, h = terrain.height(p.x + ax * a, p.z + az * a), end = 'none';
  const at = (aa: number, bb: number) => [p.x + ax * aa + bx * bb, p.z + az * aa + bz * bb] as const;
  for (let n = 0; n < 4000 && a < 200; n++) {
    let moved = false;
    for (const db of [0, 3, -3, 6, -6, 10, -10, 15, -15, 20, -20]) {
      const nb = b + db;
      if (Math.abs(nb) > half * 0.85) continue;
      const [x, z] = at(a + STEP, nb), nh = terrain.height(x, z);
      if (solids && hitsSolid(solids, x, z, WALK.radius)) { end = 'gate'; continue; }
      // Steep is steep whichever way one goes up it (the walker's own rule, game/walker.ts): a slant up a face creeps
      // up it only where the face is less than twice as steep as is walked.
      const run = Math.hypot(STEP, db), hf = nh - h, slope = groundSlope(x, z);
      if (hf > 0 && (hf / run > WALK.maxSlope || (hf / run > WALK.maxSlope * 0.25 ? slope > WALK.maxSlope : hf > run * 0.02 && slope > WALK.maxSlope * 2))) { end = end === 'gate' ? end : 'cliff'; continue; }
      a += STEP; b = nb; h = nh; moved = true; end = 'none';
      break;
    }
    if (!moved) break;
  }
  const [x, z] = at(a, b);
  return { end, x, z };
}

/** The ground's slope at (x, z), rise per metre, over a metre either way. */
function groundSlope(x: number, z: number): number {
  return Math.hypot(terrain.height(x + 1, z) - terrain.height(x - 1, z), terrain.height(x, z + 1) - terrain.height(x, z - 1)) / 2;
}
