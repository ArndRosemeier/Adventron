/**
 * The farms' animals in play: the cattle in every settlement's paddocks (sim/livestock.ts) and the hens in its
 * farmyards and back yards (sim/poultry.ts). Each settlement's are laid out from the seed the first time the camera
 * comes near it and are the same for everyone; they live only near the camera (sim-LOD by distance, like the people:
 * app/peopleNear.ts), and far off they wait where they were. Nothing of theirs changes the world, so nothing is
 * saved: a game loaded finds them grazing and pecking where the seed puts them. The nearest are drawn
 * (render/livestock: a fixed pool of bodies each).
 */
import type { Vector3 } from 'three/webgpu';
import { deriveSeed } from '@futuremagic/core';
import type { Town } from '../world/town';
import type { PoultryDef } from '../setting/contract';
import { Herds } from '../sim/livestock';
import { Poultry, type HenSound } from '../sim/poultry';
import type { StockView } from '../render/livestock/StockView';
import type { PoultryView } from '../render/livestock/PoultryView';

/** A settlement's cattle live while the camera is this near its ground (m); its hens (they are seen and heard nearer). */
const GRAZE = 400, PECK = 200;

interface Farm {
  readonly town: Town;
  /** Its cattle and hens (undefined: not laid out yet; null: it keeps none). */
  herds?: Herds | null;
  hens?: Poultry | null;
}

export class FarmAnimals {
  private readonly farms: Farm[];

  constructor(
    private readonly seed: number,
    towns: readonly Town[],
    private readonly poultry: PoultryDef | undefined,
    private readonly stock: StockView | null,
    private readonly henView: PoultryView | null,
  ) {
    this.farms = towns.map((town) => ({ town }));
  }

  /**
   * Every frame: the animals near `cam` graze and peck (`hours`: the sky's clock), shy of `onFoot` (the hero on foot out
   * of doors; null: none); the nearest drawn when `drawn`; what the hens say goes to `heard`.
   */
  live(dt: number, hours: number, cam: Vector3, onFoot: { x: number; z: number } | null, drawn: boolean, heard?: (e: HenSound) => void): void {
    const herds: Herds[] = [], flocks: Poultry[] = [];
    for (const f of this.farms) {
      const t = f.town;
      if (t.near(cam.x, cam.z, GRAZE)) {
        const h = (f.herds ??= t.plan.paddocks.length ? new Herds(t.plan, deriveSeed(this.seed, 'herds', t.decision.id)) : null);
        if (h) { h.graze(dt, onFoot && t.near(onFoot.x, onFoot.z, 0) ? onFoot : null); herds.push(h); }
      }
      if (this.poultry && t.near(cam.x, cam.z, PECK)) {
        if (f.hens === undefined) {
          const p = new Poultry(t.plan, deriveSeed(this.seed, 'hens', t.decision.id), this.poultry);
          f.hens = p.hens.length ? p : null;
        }
        const p = f.hens;
        if (p) {
          p.step(dt, hours, this.poultry, onFoot, (x, z, r) => t.solid(x, z, r));
          if (heard) for (const e of p.heard) heard(e);
          flocks.push(p);
        }
      }
    }
    this.stock?.herd(dt, cam, drawn ? herds : []);
    this.henView?.showFlocks(dt, cam, drawn ? flocks : []);
  }

  /** The nearest grazing animal or hen to (x, z) (`hen`: a farmyard's hen), among those laid out; null: none. */
  nearest(x: number, z: number, hen: boolean): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, d = Infinity;
    for (const f of this.farms) {
      const all = hen ? (f.hens?.hens.filter((a) => !a.cock && a.farm) ?? []) : (f.herds?.animals ?? []);
      for (const a of all) {
        const e = Math.hypot(a.x - x, a.z - z);
        if (e < d) { d = e; best = a; }
      }
    }
    return best;
  }

  /** The HUD's part: animals living and laid out. */
  get tally(): string {
    const n = (k: 'herds' | 'hens') => this.farms.reduce((s, f) => s + (k === 'herds' ? (f.herds?.animals.length ?? 0) : (f.hens?.hens.length ?? 0)), 0);
    return `cattle ${n('herds')} · hens ${n('hens')}`;
  }
}
