/**
 * Where raiders hold someone (plan 5a, src/people/raids.ts): a stake driven into the ground behind them, the rope from
 * it, and the takers' fire in the middle of their camp a few steps behind, a ring of stones round burning logs (the rope
 * on their wrists is a thing held, src/people/body/tools.ts 'bonds'). Shown while
 * the hero is near; gone once nobody is held there. Built with the mesh kit in the building shader (oak,
 * thatch for the rope, rubble stones) and torch flames for the fire: no shader of its own.
 */
import { Group, type Mesh } from 'three/webgpu';
import { deriveSeed, Rng } from '@futuremagic/core';
import type { Stage } from '@futuremagic/stage';
import { BuildingMat, MeshKit, type Tint } from '../world/dungeon/meshKit';
import { freeMesh } from './materials';
import { buildingMeshAt } from './materials/building';
import { flameMesh } from './materials/flame';

/** Shown within this of the eye (m). */
const NEAR = 140;
/** The stake behind them (m). */
const STAKE_BEHIND = 0.6;
/** Two held whose fires would be this near (m) share one. */
const SHARED_FIRE = 8;
/** The fire's flames, about its middle. */
const FLAMES = [[0, 0], [0.12, 0.05], [-0.1, 0.08], [0.04, -0.12], [-0.06, -0.06], [0.1, -0.08]].map(([x, z], i) => ({ x, y: 0.22 + (i % 2) * 0.06, z }));

const WOOD: Tint = [150, 118, 92];
const CHAR: Tint = [52, 44, 40];
const ROPE: Tint = [196, 172, 128];
const STONE: Tint = [170, 168, 162];

/** One held, as the scene shows them: where they kneel, which way they face, and the ground's height there. */
export interface HeldSpot {
  readonly who: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** The middle of the place they are kept (the takers' camp), where its fire burns. */
  readonly midst: { readonly x: number; readonly z: number };
}

export class CaptiveProps {
  private readonly shown = new Map<string, { key: string; group: Group; meshes: Mesh[]; fire: { x: number; z: number } | null }>();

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

  private pitch(h: HeldSpot): { group: Group; meshes: Mesh[]; fire: { x: number; z: number } | null } {
    // (A body's yaw looks along (-sin, -cos); the props' boxes turn the other way round.)
    const facing = h.yaw + Math.PI, fx = Math.sin(facing), fz = Math.cos(facing);
    // The stake: behind them, its head cut to a point; a coil of rope round it at their hands' height.
    const sx = h.x - fx * STAKE_BEHIND, sz = h.z - fz * STAKE_BEHIND, sy = this.height(sx, sz);
    const stake = new MeshKit();
    stake.cylinder(0, -0.1, 0, 0.06, 1.45, 7, BuildingMat.Oak, WOOD);
    stake.box(0, 1.35, 0, 0.07, 0.1, 0.07, facing + 0.78, BuildingMat.Oak, CHAR);
    stake.cylinder(0, 0.5, 0, 0.08, 0.07, 9, BuildingMat.Thatch, ROPE);
    // (And from it to their bound wrists.)
    stake.box(fx * 0.25, 0.51, fz * 0.25, 0.025, 0.025, 0.4, facing, BuildingMat.Thatch, ROPE);
    // The fire: a ring of stones round three logs laid to a point, burning.
    const { x: cx, z: cz } = h.midst, cy = this.height(cx, cz);
    // (One fire to a camp: two held there share the one already burning.)
    const lit = [...this.shown.values()].some((o) => o.fire && Math.hypot(o.fire.x - cx, o.fire.z - cz) < SHARED_FIRE);
    const fire = new MeshKit(), rng = new Rng(deriveSeed(0, 'held fire', h.who));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      fire.stone(Math.sin(a) * 0.55, -0.04, Math.cos(a) * 0.55, 0.24, 0.17, 0.19, a, BuildingMat.Rubble, STONE, rng);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      fire.box(Math.sin(a) * 0.2, 0.02, Math.cos(a) * 0.2, 0.1, 0.1, 0.5, a, BuildingMat.Oak, i ? CHAR : WOOD);
    }
    const meshes = lit ? [buildingMeshAt(stake.mesh(), sx, sy, sz, 'stake')] : [buildingMeshAt(stake.mesh(), sx, sy, sz, 'stake'), buildingMeshAt(fire.mesh(), cx, cy, cz, 'fire'), flameMesh(FLAMES, cx, cy, cz)];
    const group = new Group();
    group.name = `held ${h.who}`;
    group.add(...meshes);
    void this.stage.add(group);
    return { group, meshes, fire: lit ? null : { x: cx, z: cz } };
  }

  private strike(who: string): void {
    const s = this.shown.get(who);
    if (!s) return;
    this.stage.remove(s.group);
    for (const m of s.meshes) freeMesh(m);
    this.shown.delete(who);
    // (Its fire was the camp's: the others held there are pitched again, one of them with it.)
    if (s.fire) for (const [other, o] of [...this.shown]) if (!o.fire) this.strike(other);
  }
}
