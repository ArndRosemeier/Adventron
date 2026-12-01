import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '@futuremagic/core';
import { startLand } from './startLand';
import { TownWays, alongWay, wayLength } from '../src/world/townWays';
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
