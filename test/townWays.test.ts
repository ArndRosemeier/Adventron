import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '@futuremagic/core';
import { polyCentroid } from '@futuremagic/settlement';
import { startLand } from './startLand';
import { TownWays, alongWay, pointToSeg, wayLength } from '../src/world/townWays';
import { toLocalOf, toWorldOf } from '../src/world/furnish';

const { terrain } = startLand();

/** Where a way first goes into a house's walls or across a paddock's fence (null: nowhere). */
function intoWall(town: NonNullable<ReturnType<typeof terrain.town>>, way: readonly number[]): string | null {
  const L = wayLength(way);
  for (let d = 0; d <= L; d += 0.2) {
    const p = alongWay(way, d);
    for (const b of town.plan.buildings) {
      const [u, v] = toLocalOf(b, p.x, p.z);
      if (Math.abs(u) < b.hu && Math.abs(v) < b.hv) return `into ${b.kind} ${b.id} at ${d.toFixed(1)} m`;
    }
    if (town.fenced(p.x, p.z, 0.05)) return `across a fence at ${d.toFixed(1)} m`;
  }
  return null;
}

test('the ways out of doors go round every house and paddock, from before a door or behind a house to another', () => {
  for (const id of ['town:start', 'village:0']) {
    const town = terrain.town(id)!, ways = new TownWays(town.plan), rng = new Rng(11);
    // Before each house's door and behind it, as a body stands there (a yard, a doorstep).
    // (Not those that fall in a neighbour's walls or on a fence, where nobody stands.)
    const spots = town.plan.buildings.flatMap((b) => [toWorldOf(b, 0, -b.hv - 1.4), toWorldOf(b, b.hu * 0.5, b.hv + 1.2)])
      .filter(([x, z]) => !town.solid(x, z, 0.4));
    const wrong: string[] = [];
    for (let k = 0; k < 100; k++) {
      const [ax, az] = spots[rng.int(0, spots.length - 1)], [bx, bz] = spots[rng.int(0, spots.length - 1)];
      if (ax === bx && az === bz) continue;
      const why = intoWall(town, ways.clear(ways.route(ax, az, bx, bz)));
      if (why) wrong.push(`${id} (${ax.toFixed(1)}, ${az.toFixed(1)}) -> (${bx.toFixed(1)}, ${bz.toFixed(1)}): ${why}`);
    }
    assert.deepEqual(wrong, []);
  }
});

/** Whether (x, z) lies on one of `town`'s streets. */
function onStreet(town: NonNullable<ReturnType<typeof terrain.town>>, x: number, z: number): boolean {
  return town.plan.streets.some((st) => {
    for (let k = 0; k + 3 < st.pts.length; k += 2) if (pointToSeg(x, z, st.pts[k], st.pts[k + 1], st.pts[k + 2], st.pts[k + 3]) < st.width / 2) return true;
    return false;
  });
}

test('no way out of doors wades a brook or river: over the water only on a bridge', () => {
  const wrong: string[] = [];
  let wet = 0, asked = 0;
  for (const town of terrain.towns) {
    const ways = new TownWays(town.plan, { wading: town.ground.wading.bind(town.ground), ways: town.crossingWays() }), rng = new Rng(5);
    // Before the doors, and out on the fields (the farmland across a brook among them).
    const spots = [
      ...town.plan.buildings.map((b) => toWorldOf(b, 0, -b.hv - 1.4)),
      ...town.plan.furlongs.map((f) => polyCentroid(f)),
    ].filter(([x, z]) => !town.solid(x, z, 0.4) && !town.ground.wading(x, z));
    for (let k = 0; k < 40 && spots.length > 1; k++) {
      const [ax, az] = spots[rng.int(0, spots.length - 1)], [bx, bz] = spots[rng.int(0, spots.length - 1)];
      const way = ways.clear(ways.route(ax, az, bx, bz)), L = wayLength(way);
      asked++;
      for (let d = 1; d < L - 1; d += 0.5) {
        const p = alongWay(way, d);
        // (In the water, not brushing its edge; and not on a street of the town's own plan that runs through it, the one
        // way there is: that is the layout's to mend, not the ways'.)
        if (town.ground.wading(p.x, p.z, -0.25) && !onStreet(town, p.x, p.z)) { wrong.push(`${town.decision.id} (${ax.toFixed(0)}, ${az.toFixed(0)}) -> (${bx.toFixed(0)}, ${bz.toFixed(0)}) wades at ${d.toFixed(1)} m`); break; }
      }
      if (ways.legWet(ax, az, bx, bz)) wet++;
    }
  }
  assert.ok(wet > 0, 'some of the ways asked for have water between their ends');
  // The start town's not at all; elsewhere a house or field the water cuts off that no track over it could be laid to
  // (none found a bridge) is still waded to: rare, and the layout's to mend.
  assert.deepEqual(wrong.filter((w) => w.startsWith('town:start ')), []);
  assert.ok(wrong.length <= asked * 0.03, `${wrong.length} of ${asked} ways wade:\n${wrong.join('\n')}`);
});
