import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distToPoly, pointInPoly } from '@futuremagic/settlement';
import { startLand } from './startLand';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
/** The hero's radius (game/walker.ts). */
const R = 0.32;

test('no point in a house\'s walls, its corners among them, lets the hero stand there', () => {
  const shut = town.plan.buildings;
  let into = 0;
  const at: string[] = [];
  for (const b of shut) {
    const xs = b.poly.filter((_, i) => i % 2 === 0), zs = b.poly.filter((_, i) => i % 2 === 1);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    // Every 0.1 m inside the footprint along its walls and corners: against it.
    for (let x = x0; x <= x1; x += 0.1) for (let z = z0; z <= z1; z += 0.1) {
      if (!pointInPoly(b.poly, x, z) || distToPoly(b.poly, x, z) < 0.02 || distToPoly(b.poly, x, z) > 0.6) continue;
      if (town.solid(x, z, R) && !town.againstBuilding(x, z, R)) { into++; if (at.length < 5) at.push(`${b.kind} ${b.id} at ${x.toFixed(2)},${z.toFixed(2)}`); }
    }
  }
  assert.equal(into, 0, `the hero could stand inside: ${at.join('; ')}`);
});
