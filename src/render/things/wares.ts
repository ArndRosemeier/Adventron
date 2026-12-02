/**
 * What lies out on a market stall's counter (people/stalls.ts, WareDef.look): loaves and honey cakes, baskets of
 * apples with cabbages and cheeses, the catch on its trays, bolts of cloth, boots and gloves, bundles of herbs and
 * little bottles, jugs and bowls, rope and torches and blades. Each in the building format (drawn with the town's own
 * shader, no new one), in the stall's frame: a along where its keeper looks (to its buyers), b across, y up from the
 * counter's top. `left` (0..1) is how much of the morning's wares is still there: the counter empties as they are
 * bought. Pure.
 */
import { Rng, v3cross, v3dot, v3norm, v3sub, type Vec3 } from '@futuremagic/core';
import { BuildingMat, Out, type RGB } from '@futuremagic/settlement';
import type { WareLook } from '../../setting/contract';

/** The counter's top across (b); along (a, keeper - and buyers +) it is 0.8 deep about its middle. */
const B0 = -1.12, B1 = 1.12;

const WICKER: RGB = [176, 136, 84];
const DARK_WOOD: RGB = [96, 70, 50];
const WOOD: RGB = [150, 112, 78];
const CRUST: RGB[] = [[190, 128, 62], [176, 112, 52], [204, 146, 76], [160, 98, 46]];
const CAKE: RGB = [214, 166, 88];
const APPLES: RGB[] = [[184, 44, 36], [204, 64, 40], [150, 176, 60], [196, 52, 44]];
const CABBAGE: RGB[] = [[118, 160, 84], [136, 172, 96]];
const WAX: RGB = [224, 186, 80];
const CHEESE: RGB = [240, 214, 140];
const SILVER: RGB[] = [[196, 202, 208], [170, 182, 192], [186, 190, 180]];
const SMOKED: RGB[] = [[176, 120, 54], [160, 104, 44], [190, 136, 66]];
const CRAB: RGB = [196, 70, 48];
const DYES: RGB[] = [[64, 96, 150], [170, 52, 44], [70, 120, 74], [200, 166, 80], [126, 78, 120], [222, 214, 194], [110, 82, 60]];
const LEATHER: RGB[] = [[110, 72, 44], [70, 48, 34], [150, 104, 62], [124, 60, 40], [60, 56, 50]];
const HERB: RGB[] = [[84, 120, 60], [110, 134, 70], [128, 108, 74], [96, 140, 96]];
const GLASS: RGB[] = [[150, 196, 160], [206, 150, 96], [150, 170, 214], [196, 200, 170]];
const CLAY: RGB[] = [[178, 96, 60], [160, 84, 52], [196, 120, 78], [140, 120, 100]];
const LINEN: RGB = [230, 222, 200];
const STEEL: RGB = [168, 176, 188];
const ROPE: RGB = [186, 160, 112];
const PITCH: RGB = [44, 36, 30];

type Point = Vec3;

/**
 * A surface of revolution: `profile` (along its axis h, its radius r) turned round the axis, `n` sides; `point(h, r, θ)`
 * places a point. The profile is its outline in order, the outside on its left as h grows (up the outside of a bowl,
 * over its rim and down its inside), so each face is drawn from the side it faces: a bowl's inside from within it.
 * Closed at either end with a fan where the radius is not 0 there, unless the profile closes on itself (a coil).
 */
function revolve(o: Out, point: (h: number, r: number, t: number) => Point, profile: readonly (readonly [number, number])[], n: number, mat: BuildingMat, c: RGB): void {
  const ring = (k: number) => Array.from({ length: n + 1 }, (_, j) => point(profile[k][0], profile[k][1], (j / n) * Math.PI * 2));
  const onAxis = (k: number) => point(profile[k][0], 0, 0);
  const rings = profile.map((_, k) => ring(k));
  const o0 = point(0, 0, 0), axis = v3norm(v3sub(point(1, 0, 0), o0));
  const out = (t: number) => v3sub(point(0, 1, t), point(0, 0, t));
  /** A face, its normal the one its corners make, turned to `want` (which way the outline says is out). */
  const panel = (p: Point[], want: Point) => {
    let nn = v3cross(v3sub(p[2], p[0]), v3sub(p[p.length - 1], p[1]));
    if (v3dot(nn, want) < 0) nn = [-nn[0], -nn[1], -nn[2]];
    const nrm = v3norm(nn);
    const uv = p.map((q) => [q[0] + q[2], q[1]]);
    if (p.length === 4) o.quad(p.map((q) => [...q]), nrm, uv, mat, c);
    else o.tri(p.map((q) => [...q]), nrm, uv, mat, c);
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const dh = profile[k + 1][0] - profile[k][0], dr = profile[k + 1][1] - profile[k][1];
    for (let j = 0; j < n; j++) {
      const a = rings[k][j], b = rings[k][j + 1], d = rings[k + 1][j + 1], e = rings[k + 1][j];
      const r = out(((j + 0.5) / n) * Math.PI * 2), want: Point = [axis[0] * -dr + r[0] * dh, axis[1] * -dr + r[1] * dh, axis[2] * -dr + r[2] * dh];
      if (profile[k][1] === 0) panel([a, d, e], want);
      else if (profile[k + 1][1] === 0) panel([a, b, d], want);
      else panel([a, b, d, e], want);
    }
  }
  const last = profile.length - 1, closed = profile[0][0] === profile[last][0] && profile[0][1] === profile[last][1];
  for (const k of closed ? [] : [0, last]) {
    if (profile[k][1] === 0) continue;
    const ctr = onAxis(k), want: Point = k === 0 ? [-axis[0], -axis[1], -axis[2]] : axis;
    for (let j = 0; j < n; j++) panel([ctr, rings[k][j], rings[k][j + 1]], want);
  }
}

/** Upright about (a, b) from its foot at y: a jug, a bowl, a cheese. */
const upright = (a: number, y: number, b: number) => (h: number, r: number, t: number): Point => [a + r * Math.cos(t), y + h, b + r * Math.sin(t)];
/** Lying along a line turned `yaw` from b in the counter's plane, its middle at (a, y, b): a loaf, a fish, a bolt of cloth. */
const lying = (a: number, y: number, b: number, yaw: number) => (h: number, r: number, t: number): Point => {
  const ux = Math.sin(yaw), uz = Math.cos(yaw);
  return [a + ux * h - uz * r * Math.cos(t), y + r * Math.sin(t), b + uz * h + ux * r * Math.cos(t)];
};
/** A lump's profile: an ellipsoid `len` long, `r` thick, `n` rings. */
const lumpProfile = (len: number, r: number, n = 4): [number, number][] => Array.from({ length: n + 1 }, (_, k) => {
  const f = (k / n) * Math.PI;
  return [-Math.cos(f) * (len / 2), Math.sin(f) * r];
});

/** A round thing on the counter (an apple, a cabbage, a loaf seen end on): an ellipsoid sitting at y. */
function lump(o: Out, a: number, y: number, b: number, r: number, h: number, mat: BuildingMat, c: RGB, sides = 6): void {
  revolve(o, upright(a, y, b), lumpProfile(h, r).map(([hh, rr]) => [hh + h / 2, rr] as [number, number]), sides, mat, c);
}

/** A shallow basket: a wicker bowl at (a, b), radius r, its rim at y + h. */
function basket(o: Out, a: number, y: number, b: number, r: number, h: number): void {
  revolve(o, upright(a, y, b), [[0, 0], [0, r * 0.75], [h, r], [h, r * 0.94], [h * 0.3, r * 0.7]], 10, BuildingMat.Oak, WICKER);
}

/** A heap of small round things in a basket's mouth: the first `n` of a seeded pile. */
function heap(o: Out, r: Rng, a: number, y: number, b: number, rad: number, size: number, n: number, colours: readonly RGB[]): void {
  for (let i = 0; i < n; i++) {
    const ring = i < 5 ? 0 : 1, k = ring ? i - 5 : i;
    const d = ring ? rad * 0.25 : rad * 0.62, t = k * 1.3 + r.range(-0.2, 0.2);
    lump(o, a + Math.cos(t) * d * (ring ? 0 : 1), y + ring * size * 0.8, b + Math.sin(t) * d * (ring ? 0 : 1), size, size * 1.7, BuildingMat.Plaster, r.pick(colours), 6);
  }
}

/** Positions along the counter, `n` of them evenly across from b0 to b1. */
const across = (n: number, b0 = B0 + 0.12, b1 = B1 - 0.12) => Array.from({ length: n }, (_, i) => (n === 1 ? (b0 + b1) / 2 : b0 + ((b1 - b0) * i) / (n - 1)));

/** How many of `of` are shown when `left` of the wares are still there (at least one while any is). */
const shown = (left: number, of: number) => (left <= 0 ? 0 : Math.max(1, Math.round(left * of)));

/** The wares of a stall whose look is `look`, `left` of them still there, rolled from `seed`; into `o`. */
export function drawWares(o: Out, look: WareLook, left: number, seed: number): void {
  const r = new Rng(seed);
  switch (look) {
    case 'loaves': {
      // Round loaves in two rows, honey cakes on a board at one end.
      const n = shown(left, 12);
      for (let i = 0; i < n; i++) {
        const row = i % 2, b = across(6, B0 + 0.15, B1 - 0.75)[Math.floor(i / 2)];
        lump(o, row ? 0.16 : -0.14, 0, b + (row ? 0.08 : 0), 0.12, 0.14, BuildingMat.Plaster, r.pick(CRUST), 7);
      }
      o.box(-0.25, 0.25, 0, 0.025, B1 - 0.58, B1 - 0.05, BuildingMat.Oak, WOOD);
      for (let i = 0; i < shown(left, 4); i++) revolve(o, upright(i % 2 ? 0.11 : -0.11, 0.025, B1 - 0.44 + Math.floor(i / 2) * 0.25), [[0, 0], [0, 0.08], [0.05, 0.075], [0.06, 0]], 8, BuildingMat.Plaster, CAKE);
      break;
    }
    case 'produce': {
      // Two baskets of apples, cabbages between, cheeses at the end (one cut).
      const n = shown(left, 12);
      basket(o, 0, 0, -0.8, 0.26, 0.14);
      heap(o, r, 0, 0.1, -0.8, 0.26, 0.045, Math.min(8, n), APPLES);
      basket(o, 0, 0, -0.22, 0.26, 0.14);
      heap(o, r, 0, 0.1, -0.22, 0.26, 0.045, Math.max(0, Math.min(8, n - 4)), APPLES);
      for (let i = 0; i < Math.min(3, Math.ceil(n / 4)); i++) lump(o, i === 1 ? 0.12 : -0.12, 0, 0.3 + i * 0.16, 0.11, 0.17, BuildingMat.Plaster, r.pick(CABBAGE), 7);
      for (let i = 0; i < shown(left, 3); i++) {
        revolve(o, upright(0, i * 0.09, 0.85), [[0, 0], [0, 0.15], [0.09, 0.15], [0.09, 0]], 12, BuildingMat.Plaster, i === 2 ? CHEESE : WAX);
      }
      break;
    }
    case 'fish': {
      // Trays of the catch, silver and smoked gold, a crab or two at the end.
      for (const b of across(4, B0 + 0.2, B1 - 0.2)) o.box(-0.3, 0.3, 0, 0.05, b - 0.25, b + 0.25, BuildingMat.Oak, DARK_WOOD);
      const n = shown(left, 16);
      for (let i = 0; i < n; i++) {
        const tray = Math.floor(i / 4), k = i % 4, b = across(4, B0 + 0.2, B1 - 0.2)[tray];
        const c = tray < 2 ? r.pick(SILVER) : r.pick(SMOKED), a = -0.2 + k * 0.13, y = 0.05;
        revolve(o, lying(a, y + 0.03, b, 0), lumpProfile(0.36, 0.045), 6, BuildingMat.Plaster, c);
        o.tri([[a, y + 0.03, b + 0.17], [a - 0.05, y + 0.03, b + 0.24], [a + 0.05, y + 0.03, b + 0.24]], [0, 1, 0], [[0, 0], [1, 0], [0, 1]], BuildingMat.Plaster, c);
      }
      if (left > 0.3) for (const b of [B1 - 0.2, B1 - 0.42]) lump(o, 0.2, 0.05, b, 0.08, 0.05, BuildingMat.Plaster, CRAB, 7);
      break;
    }
    case 'cloth': {
      // Bolts of cloth lying side by side, folded cloaks stacked at one end.
      const n = shown(left, 7);
      for (let i = 0; i < n; i++) revolve(o, lying(-0.05, 0.075, B0 + 0.22 + i * 0.17, Math.PI / 2), [[-0.3, 0], [-0.3, 0.07], [0.3, 0.07], [0.3, 0]], 8, BuildingMat.Plaster, DYES[(i + r.int(0, 2)) % DYES.length]);
      for (let k = 0; k < shown(left, 4); k++) o.box(-0.26, 0.26, k * 0.06, k * 0.06 + 0.055, B1 - 0.62, B1 - 0.12, BuildingMat.Plaster, r.pick(DYES));
      break;
    }
    case 'shoes': {
      // Pairs of boots along the front, gloves and caps behind.
      const n = shown(left, 5);
      for (let i = 0; i < n; i++) {
        const b = across(5)[i], c = r.pick(LEATHER);
        for (const s of [-0.065, 0.065]) {
          o.box(0.02, 0.3, 0, 0.06, b + s - 0.045, b + s + 0.045, BuildingMat.Plaster, c);
          o.box(0.02, 0.13, 0.06, 0.24, b + s - 0.045, b + s + 0.045, BuildingMat.Plaster, c);
        }
      }
      for (let i = 0; i < shown(left, 3); i++) {
        const b = -0.8 + i * 0.75;
        o.box(-0.3, -0.12, 0, 0.025, b - 0.09, b + 0.09, BuildingMat.Plaster, r.pick(LEATHER));
        revolve(o, upright(-0.21, 0, b + 0.3), [[0, 0.1], [0.06, 0.09], [0.1, 0.05], [0.11, 0]], 8, BuildingMat.Plaster, r.pick(LEATHER));
      }
      break;
    }
    case 'herbs': {
      // Bundles of herbs drying, little bottles of draughts, a pestle's bowl.
      const n = shown(left, 12);
      for (let i = 0; i < n; i++) {
        const b = across(6, B0 + 0.3, B1 - 0.3)[i % 6], c = r.pick(HERB);
        if (i < 6) revolve(o, lying(-0.12, 0.09, b, 0.25 * ((i % 3) - 1)), [[-0.24, 0.015], [-0.1, 0.03], [0.1, 0.09], [0.24, 0.06], [0.27, 0]], 7, BuildingMat.Plaster, c);
        else revolve(o, upright(0.17, 0, b + (i % 2 ? 0.07 : -0.07)), [[0, 0], [0, 0.055], [0.13, 0.055], [0.17, 0.02], [0.23, 0.02], [0.23, 0]], 8, BuildingMat.Plaster, r.pick(GLASS));
      }
      revolve(o, upright(-0.2, 0, B1 - 0.2), [[0, 0], [0, 0.07], [0.08, 0.11], [0.08, 0.09], [0.03, 0.06]], 10, BuildingMat.Plaster, CLAY[3]);
      break;
    }
    case 'pots': {
      // Jugs and pots, bowls stacked, candles and torches at one end.
      const n = shown(left, 7);
      for (let i = 0; i < n; i++) {
        const b = across(7, B0 + 0.12, B1 - 0.45)[i], c = r.pick(CLAY);
        if (i % 3 === 2) for (let k = 0; k < 3; k++) revolve(o, upright(0.12, k * 0.04, b), [[0, 0], [0, 0.06], [0.04, 0.13], [0.04, 0.11], [0.01, 0.05]], 10, BuildingMat.Plaster, c);
        else revolve(o, upright(i % 2 ? -0.12 : 0.1, 0, b), [[0, 0], [0, 0.07], [0.1, 0.1], [0.2, 0.08], [0.25, 0.045], [0.28, 0.05], [0.28, 0]], 9, BuildingMat.Plaster, c);
      }
      for (let i = 0; i < shown(left, 5); i++) {
        const b = B1 - 0.38 + (i % 3) * 0.12, a = i < 3 ? 0.15 : -0.12;
        if (i < 3) revolve(o, upright(a, 0, b), [[0, 0], [0, 0.025], [0.2, 0.025], [0.2, 0]], 6, BuildingMat.Plaster, LINEN);
        else { o.box(a - 0.25, a + 0.25, 0, 0.035, b - 0.02, b + 0.02, BuildingMat.Oak, WOOD); o.box(a + 0.18, a + 0.27, 0, 0.05, b - 0.03, b + 0.03, BuildingMat.Plaster, PITCH); }
      }
      break;
    }
    case 'goods': {
      // Coils of rope, a bundle of torches, blades laid out, a buckler leaning on a little chest.
      const n = shown(left, 8);
      for (let i = 0; i < Math.min(3, n); i++) {
        // A coil: a flat ring of rope.
        revolve(o, upright(0.12, i * 0.045, -0.85), [[0, 0.16], [0.045, 0.16], [0.045, 0.06], [0, 0.06], [0, 0.16]], 12, BuildingMat.Plaster, ROPE);
      }
      for (let i = 0; i < Math.min(4, Math.max(0, n - 2)); i++) {
        const b = -0.45 + i * 0.07;
        o.box(-0.28, 0.2, 0, 0.035, b - 0.017, b + 0.017, BuildingMat.Oak, WOOD);
        o.box(0.12, 0.22, 0, 0.05, b - 0.025, b + 0.025, BuildingMat.Plaster, PITCH);
      }
      for (let i = 0; i < Math.min(3, Math.max(0, n - 4)); i++) {
        const b = 0.05 + i * 0.16;
        o.box(-0.06, 0.24, 0, 0.012, b - 0.02, b + 0.02, BuildingMat.Plaster, STEEL);
        o.box(-0.2, -0.06, 0, 0.03, b - 0.022, b + 0.022, BuildingMat.Oak, DARK_WOOD);
        o.box(-0.07, -0.05, 0, 0.03, b - 0.06, b + 0.06, BuildingMat.Plaster, STEEL);
      }
      o.box(-0.32, 0.0, 0, 0.22, B1 - 0.5, B1 - 0.08, BuildingMat.Oak, DARK_WOOD);
      if (left > 0.2) revolve(o, (h, rr, t): Point => [0.08 + h, 0.2 + rr * Math.sin(t), B1 - 0.3 + rr * Math.cos(t)], [[0, 0], [0, 0.17], [0.03, 0.17], [0.05, 0.04], [0.05, 0]], 12, BuildingMat.Oak, WOOD);
      break;
    }
  }
}

