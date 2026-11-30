/**
 * The fortified gate that shuts a pass (step 1b): a gatehouse of dressed stone across the valley floor, its walls run
 * into the cliffs either side, a gate in its front and its back, both shut. Built from @futuremagic/settlement's town
 * wall (a short ring round the gatehouse), drawn with the one building shader. Nobody goes through: the whole of it
 * stands in the walker's way. Pure.
 */
import { ensureCCW, gateLeaves, wallMesh, type TownGate, type TownTower, type TownWall } from '@futuremagic/settlement';
import type { PassSite } from './layout';
import { mergeMeshes } from './townMesh';
import type { SiteLayout, Solid } from './sites';

/** How deep the gatehouse is along the valley (m), how far its walls run into the rock past the floor's edge, its walls' and towers' heights. */
const DEEP = 14, INTO = 10, HEIGHT = 9, TOWER_HALF = 3.2;
/** Half a gateway's width (m). */
const GATEWAY = 2.6;

/** The gatehouse's ring and gates (world metres) on the land's heights. */
export function passGate(p: PassSite, height: (x: number, z: number) => number): TownWall {
  const ax = p.ox, az = p.oz, bx = -p.oz, bz = p.ox, B = p.half + INTO, D = DEEP / 2;
  const at = (a: number, b: number): [number, number] => [p.x + ax * a + bx * b, p.z + az * a + bz * b];
  // Wound as townWall's ring is.
  const ring = ensureCCW([at(-D, -B), at(-D, B), at(D, B), at(D, -B)].flat());
  const ringY: number[] = [];
  for (let i = 0; i < ring.length; i += 2) ringY.push(height(ring[i], ring[i + 1]));
  const out = Math.atan2(az, ax), gates: TownGate[] = [], towers: TownTower[] = [];
  for (const [a, angle] of [[-D, out + Math.PI], [D, out]] as const) {
    const [x, z] = at(a, 0);
    gates.push({ x, z, angle, half: GATEWAY, road: gates.length, y: height(x, z) });
    for (const k of [1, -1]) {
      const [tx, tz] = at(a, k * (GATEWAY + TOWER_HALF));
      towers.push({ x: tx, z: tz, angle: out + Math.PI / 2, y: height(tx, tz) });
    }
  }
  return { ring, ringY, gates, towers, height: HEIGHT, thick: 2.4, towerH: HEIGHT + 4, towerHalf: TOWER_HALF };
}

/** The gatehouse laid out at its seal: its stone and its shut leaves as one mesh, and its whole footprint solid. */
export function layOutPass(p: PassSite, height: (x: number, z: number) => number): SiteLayout | null {
  if (p.seal !== 'gate') return null;
  const w = passGate(p, height), origin: [number, number, number] = [p.x, p.y, p.z];
  const mesh = mergeMeshes([wallMesh(w, origin), ...w.gates.flatMap((g) => gateLeaves(w, g, origin).map((l) => l.mesh))]);
  const solids: Solid[] = [{ poly: w.ring }];
  return { origin, mesh: { ...mesh, grounded: new Uint32Array(0) }, solids };
}
