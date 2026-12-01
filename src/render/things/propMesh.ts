/**
 * A prop model (@futuremagic/props, made in Blender, its colour and occlusion baked into its vertices) in the building
 * format (@futuremagic/settlement BuildingMesh), so the building shader draws it with the town's own surfaces: wood
 * grain on what its slots name wood, stone on stone, a plain fine grain under everything else, each tinted by its baked
 * colour (as the town's timbers are tinted). Texture coordinates in metres, projected along each face's main axis.
 * Pure.
 */
import { BuildingMat, type BuildingMesh } from '@futuremagic/settlement';
import type { PropModel } from '@futuremagic/props';

/** Slot names (the specs' material names, or their stems) drawn with the oak's grain, and with the stone's. */
const WOOD = /^(oak|top|seat|board|boards|panel|stave|handle|wheel|frame|endgrain|split|bark|lintel|peg|cup|bowl|spoon|plate|groove|ember_log|cover)/;
const STONE = /^(stone|flag|mortar|hearthstone)/;
const SLATE = /^slate/;

/** The building material a prop's slot is drawn with. */
export function slotMat(name: string): BuildingMat {
  return WOOD.test(name) ? BuildingMat.Oak : STONE.test(name) ? BuildingMat.Ashlar : SLATE.test(name) ? BuildingMat.Slate : BuildingMat.Plaster;
}

/**
 * Model `m` turned by `yaw` about +y (its front, +z, then faces (sin yaw, cos yaw)) and moved by (x, y, z), in the
 * building format.
 */
export function propMesh(m: PropModel, x = 0, y = 0, z = 0, yaw = 0): BuildingMesh {
  const n = m.positions.length / 3, c = Math.cos(yaw), s = Math.sin(yaw);
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const mat = new Uint8Array(n), tint = new Uint8Array(n * 3);
  const mats = m.slotNames.map(slotMat);
  for (let i = 0; i < n; i++) {
    const px = m.positions[i * 3], py = m.positions[i * 3 + 1], pz = m.positions[i * 3 + 2];
    const nx = m.normals[i * 3], ny = m.normals[i * 3 + 1], nz = m.normals[i * 3 + 2];
    position[i * 3] = x + px * c + pz * s; position[i * 3 + 1] = y + py; position[i * 3 + 2] = z - px * s + pz * c;
    normal[i * 3] = nx * c + nz * s; normal[i * 3 + 1] = ny; normal[i * 3 + 2] = -nx * s + nz * c;
    // Projected along the face's main axis (in the model's own frame: the grain turns with it).
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const [u, v] = ay >= ax && ay >= az ? [px, pz] : ax >= az ? [pz, py] : [px, py];
    uv[i * 2] = u; uv[i * 2 + 1] = v;
    mat[i] = mats[m.slots[i]] ?? BuildingMat.Plaster;
    // The baked colour is linear: the tint is sRGB.
    for (let k = 0; k < 3; k++) tint[i * 3 + k] = Math.round(Math.sqrt(Math.max(0, Math.min(1, m.colors[i * 3 + k]))) * 255);
  }
  return { position, normal, uv, mat, tint, index: new Uint32Array(m.indices) };
}
