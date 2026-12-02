/**
 * Where raiders hold someone (plan 5a, src/people/raids.ts): a stake driven into the ground behind them, the rope from
 * it to their wrists, and the takers' fire a few steps behind them, off to one side, a ring of stones round burning logs. Shown while
 * the hero is near; gone once nobody is held there. Boxes in the rocks' kind (lit, coloured per vertex) and torch
 * flames for the fire: no shader of its own.
 */
import { BufferAttribute, BufferGeometry, Group, type Mesh } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import { freeMesh, kindMesh, ROCKS } from './materials';
import { flameMesh } from './materials/flame';

/** Shown within this of the eye (m). */
const NEAR = 140;
/** The stake behind them, and the fire behind and to one side, where whoever comes to them is not standing in it (m). */
const STAKE_BEHIND = 0.45, FIRE_BEHIND = 2.4, FIRE_SIDE = 1.6;

const WOOD: readonly [number, number, number] = [0.33, 0.22, 0.13];
const CHAR: readonly [number, number, number] = [0.12, 0.09, 0.07];
const ROPE: readonly [number, number, number] = [0.55, 0.47, 0.32];
const STONE: readonly [number, number, number] = [0.42, 0.41, 0.39];

/** One held, as the scene shows them: where they kneel, which way they face, and the ground's height there. */
export interface HeldSpot {
  readonly who: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

/** Boxes (centre, half sizes, turn about y, colour) into one geometry with normals and colours. */
function boxes(list: readonly { c: readonly [number, number, number]; h: readonly [number, number, number]; turn: number; col: readonly [number, number, number]; tilt?: number }[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const FACES: readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]][] = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const b of list) {
    const cy = Math.cos(b.turn), sy = Math.sin(b.turn), ct = Math.cos(b.tilt ?? 0), st = Math.sin(b.tilt ?? 0);
    // (Tilted about the box's own x first, then turned about y.)
    const rotate = (v: readonly [number, number, number]): [number, number, number] => {
      const y1 = v[1] * ct - v[2] * st, z1 = v[1] * st + v[2] * ct;
      return [v[0] * cy + z1 * sy, y1, -v[0] * sy + z1 * cy];
    };
    for (const [n, u, w] of FACES) {
      const o = pos.length / 3, nn = rotate(n);
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const local: [number, number, number] = [0, 1, 2].map((i) => (n[i] + u[i] * a + w[i] * c) * b.h[i]) as [number, number, number];
        const p = rotate(local);
        pos.push(b.c[0] + p[0], b.c[1] + p[1], b.c[2] + p[2]);
        nor.push(...nn);
        col.push(...b.col);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class CaptiveProps {
  private readonly shown = new Map<string, { key: string; group: Group; meshes: Mesh[] }>();

  constructor(private readonly stage: Stage, private readonly height: (x: number, z: number) => number) {}

  /** Each frame (or less often): those held near the eye at (ex, ez). */
  show(held: readonly HeldSpot[], ex: number, ez: number): void {
    const seen = new Set<string>();
    for (const h of held) {
      if (Math.hypot(h.x - ex, h.z - ez) > NEAR) continue;
      const key = `${h.x.toFixed(2)},${h.z.toFixed(2)}`;
      seen.add(h.who);
      const had = this.shown.get(h.who);
      if (had?.key === key) continue;
      if (had) this.strike(h.who);
      this.shown.set(h.who, { key, ...this.pitch(h) });
    }
    for (const who of [...this.shown.keys()]) if (!seen.has(who)) this.strike(who);
  }

  private pitch(h: HeldSpot): { group: Group; meshes: Mesh[] } {
    const { yaw: facing } = h, fx = Math.sin(facing), fz = Math.cos(facing);
    // The stake: behind them, a little leaning, its head cut to a point; the rope from it down to their hands.
    const sx = h.x - fx * STAKE_BEHIND, sz = h.z - fz * STAKE_BEHIND, sy = this.height(sx, sz);
    const stake = boxes([
      { c: [0, 0.65, 0], h: [0.06, 0.75, 0.06], turn: facing, col: WOOD, tilt: -0.08 },
      { c: [0, 1.42, -0.06], h: [0.04, 0.05, 0.04], turn: facing + 0.78, col: CHAR },
      { c: [fx * 0.2, 0.42, fz * 0.2], h: [0.015, 0.015, 0.22], turn: facing, col: ROPE, tilt: 0.35 },
      { c: [0, 0.55, 0], h: [0.075, 0.03, 0.075], turn: facing, col: ROPE },
    ]);
    // The fire: a ring of stones round three logs laid to a point, burning.
    const cx = h.x - fx * FIRE_BEHIND + fz * FIRE_SIDE, cz = h.z - fz * FIRE_BEHIND - fx * FIRE_SIDE, cy = this.height(cx, cz);
    const ring = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ring.push({ c: [Math.sin(a) * 0.55, 0.07, Math.cos(a) * 0.55] as const, h: [0.12, 0.08, 0.09] as const, turn: a, col: STONE });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      ring.push({ c: [Math.sin(a) * 0.18, 0.1, Math.cos(a) * 0.18] as const, h: [0.05, 0.05, 0.28] as const, turn: a, col: i ? CHAR : WOOD, tilt: 0.3 });
    }
    const fire = boxes(ring);
    const flames = flameMesh([[0, 0], [0.12, 0.05], [-0.1, 0.08], [0.04, -0.12], [-0.06, -0.06], [0.1, -0.08]].map(([x, z], i) => ({ x, y: 0.22 + (i % 2) * 0.06, z })), cx, cy, cz);
    const meshes = [kindMesh(stake, ROCKS, sx, sy, sz), kindMesh(fire, ROCKS, cx, cy, cz), flames];
    const group = new Group();
    group.name = `held ${h.who}`;
    group.add(...meshes);
    void this.stage.add(group);
    return { group, meshes };
  }

  private strike(who: string): void {
    const s = this.shown.get(who);
    if (!s) return;
    this.stage.remove(s.group);
    for (const m of s.meshes) freeMesh(m);
    this.shown.delete(who);
  }
}
