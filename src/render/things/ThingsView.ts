/**
 * The things of open buildings that are drawn by their own models (plan 3a: the inn's taproom, every piece a prop made
 * in Blender, @futuremagic/props) with the building shader (render/things/propMesh.ts), lit as their room is
 * (@futuremagic/settlement lightInside). What never moves (the bar, the tables, the hearth) is one mesh per building,
 * made once; what use moves, leaves or takes away (a mug, a puddle, a notice) is a mesh of its own, made when it
 * appears and freed when it goes, so the room shows the ground truth: a mug stands where a drinker left it until
 * someone clears it.
 */
import { Group, type Mesh } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import { decodePack, type PropModel } from '@futuremagic/props';
import { lightInside, type BuildingMesh } from '@futuremagic/settlement';
import { toWorld, type Thing, type Things } from '@futuremagic/things';
import type { InnDef } from '../../setting/contract';
import type { Furnished } from '../../world/furnish';
import { mergeMeshes } from '../../world/townMesh';
import { freeMesh } from '../materials';
import { buildingMeshAt } from '../materials/building';
import { propMesh } from './propMesh';
import { flameMesh } from '../materials/flame';

/** Where a hearth's fire burns in its own frame: this far out from its middle (m, +z its front), this high. */
const HEARTH_FIRE = { back: -0.1, up: 0.3 };

/** A building's things are drawn while the camera is this near it (m). */
const NEAR = 70;

type Models = InnDef['models'];

/** The model drawn for thing `t` (by its state where its look changes with it), if any. */
export function modelOf(models: Models, things: Things, t: Thing): string | null {
  for (const id of [t.kind, ...things.kindOf(t).lineage]) {
    const m = models[id];
    if (m === undefined) continue;
    return typeof m === 'string' ? m : m.by[String(t.state[m.state] ?? Object.keys(m.by)[0])] ?? null;
  }
  return null;
}

/** Does thing `t` stay put all game (furniture and fittings: drawn in its building's one mesh)? */
export function staysPut(models: Models, things: Things, t: Thing): boolean {
  const k = things.kindOf(t);
  if (k.movable || t.on !== undefined || (k.place?.layer ?? 1) > 2) return false;
  if (k.offers.some((o) => o.removes)) return false;
  const m = models[t.kind];
  return typeof m === 'string';
}

interface Drawn {
  readonly house: Furnished;
  readonly group: Group;
  stat: Mesh | null;
  /** Each loose thing's mesh, by thing id, with the key it was made for (model and pose). */
  readonly loose: Map<string, { key: string; mesh: Mesh }>;
}

export class ThingsView {
  private models: Map<string, PropModel> | null = null;
  private readonly drawn = new Map<number, Drawn>();

  constructor(private readonly stage: Stage, private readonly def: InnDef) {}

  /** Fetch the props' pack. */
  async load(): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}props/${this.def.pack}.fmpk`);
    if (!res.ok) throw new Error(`props: ${this.def.pack}.fmpk ${res.status}`);
    this.models = decodePack(new Uint8Array(await res.arrayBuffer()));
  }

  /** One frame: the houses near the camera drawn as `things` has them now. */
  dressRooms(things: Things, houses: Iterable<Furnished>, cx: number, cz: number): void {
    if (!this.models) return;
    for (const h of houses) {
      if (!h.drawn) continue;
      const b = h.building, near = Math.hypot(b.cx - cx, b.cz - cz) < NEAR;
      let d = this.drawn.get(b.id);
      if (!near) { if (d) d.group.visible = false; continue; }
      if (!d) {
        d = { house: h, group: new Group(), stat: null, loose: new Map() };
        d.group.name = `things ${b.kind} ${b.id}`;
        this.drawn.set(b.id, d);
        void this.stage.add(d.group);
      }
      d.group.visible = true;
      this.sync(d, things);
    }
  }

  private sync(d: Drawn, things: Things): void {
    const h = d.house, b = h.building, all = things.find({ area: h.room });
    if (!d.stat) {
      const parts = all.filter((t) => staysPut(this.def.models, things, t)).map((t) => this.propOf(t, things, b)).filter((m): m is BuildingMesh => !!m);
      if (parts.length) {
        const m = mergeMeshes(parts);
        lightInside(m, b, h.plan, 0, [b.cx, 0, b.cz]);
        d.stat = buildingMeshAt(m, b.cx, 0, b.cz, `${d.group.name} furniture`);
        d.group.add(d.stat);
      }
    }
    const seen = new Set<string>();
    for (const t of all) {
      if (staysPut(this.def.models, things, t)) continue;
      const model = modelOf(this.def.models, things, t);
      if (!model) continue;
      seen.add(t.id);
      const key = `${model}|${t.x.toFixed(3)},${t.y.toFixed(3)},${t.z.toFixed(3)},${t.yaw.toFixed(3)}`;
      const had = d.loose.get(t.id);
      if (had?.key === key) continue;
      if (had) { d.group.remove(had.mesh); freeMesh(had.mesh); }
      const m = this.propOf(t, things, b);
      if (!m) continue;
      lightInside(m, b, h.plan, 0, [b.cx, 0, b.cz]);
      const mesh = buildingMeshAt(m, b.cx, 0, b.cz, t.id);
      d.group.add(mesh);
      d.loose.set(t.id, { key, mesh });
    }
    // A burning hearth's flames, over its logs (the torch's flame, three of them side by side).
    for (const t of all) {
      if (t.state.lit !== 1 || !things.is(t, 'hearth')) continue;
      const id = `${t.id}#flames`, key = `flames|${t.x},${t.z},${t.yaw}`;
      seen.add(id);
      if (d.loose.get(id)?.key === key) continue;
      const spots = [-0.28, 0, 0.28].map((a) => { const [x, z] = toWorld(t.x, t.z, t.yaw, a, HEARTH_FIRE.back); return { x: x - b.cx, y: t.y + HEARTH_FIRE.up, z: z - b.cz }; });
      const mesh = flameMesh(spots, b.cx, 0, b.cz);
      mesh.name = id;
      d.group.add(mesh);
      d.loose.set(id, { key, mesh });
    }
    for (const [id, l] of d.loose) if (!seen.has(id)) { d.group.remove(l.mesh); freeMesh(l.mesh); d.loose.delete(id); }
  }

  /** The fires burning in the houses near (`dressRooms`' houses: a lit hearth or forge, a candle), where their light comes from. */
  firesNear(things: Things, houses: Iterable<Furnished>, cx: number, cz: number): { x: number; y: number; z: number; candle?: boolean; lamp?: boolean }[] {
    const out: { x: number; y: number; z: number; candle?: boolean; lamp?: boolean }[] = [];
    for (const h of houses) {
      const b = h.building;
      if (Math.hypot(b.cx - cx, b.cz - cz) > NEAR) continue;
      // The candles on a bar are one light over them, the keeper's lamp: brighter, at night, for the shelves behind
      // (two alike shared the room's lights between them and faded each other out).
      const bar: { x: number; y: number; z: number }[] = [];
      for (const t of things.find({ area: h.room })) {
        if (t.state.lit !== 1) continue;
        // A candle burning on a table: a little light over it.
        if (things.is(t, 'candle')) {
          const spot = { x: t.x, y: t.y + things.kindOf(t).size!.h + 0.25, z: t.z };
          if (onBar(things, t)) bar.push(spot); else out.push({ ...spot, candle: true });
          continue;
        }
        if (!things.is(t, { any: ['hearth', 'forge'] })) continue;
        // In its mouth, at the height of the flames: one who stokes it kneels a body's length off the light, not in it
        // (a light at the stoker's place burned them white).
        const [x, z] = toWorld(t.x, t.z, t.yaw, 0, things.kindOf(t).size!.d / 2 - 0.15);
        out.push({ x, y: t.y + 0.5, z });
      }
      if (bar.length) out.push({ x: bar.reduce((a, p) => a + p.x, 0) / bar.length, y: bar.reduce((a, p) => a + p.y, 0) / bar.length + 0.4, z: bar.reduce((a, p) => a + p.z, 0) / bar.length, lamp: true });
    }
    return out;
  }

  /** What lies out in the streets near the camera (a purse someone dropped), each where it lies, until it is picked up. */
  dressStreets(things: Things, lying: readonly Thing[], cx: number, cz: number): void {
    if (!this.models) return;
    const seen = new Set<string>();
    for (const t of lying) {
      if (Math.hypot(t.x - cx, t.z - cz) > NEAR) continue;
      const name = modelOf(this.def.models, things, t), model = name ? this.models.get(name) : undefined;
      if (!model) continue;
      seen.add(t.id);
      if (this.street.has(t.id)) continue;
      const mesh = buildingMeshAt(propMesh(model, 0, t.y, 0, t.yaw, this.scaleOf(things, t)), t.x, 0, t.z, t.id);
      this.street.set(t.id, mesh);
      void this.stage.add(mesh);
    }
    for (const [id, m] of this.street) if (!seen.has(id)) { this.stage.remove(m); freeMesh(m); this.street.delete(id); }
  }

  /** What lies out in the streets, drawn (`dressStreets`), by thing id. */
  private readonly street = new Map<string, Mesh>();

  /** Thing `t` in the building format, relative to its building's middle (ground level 0). */
  private propOf(t: Thing, things: Things, b: Furnished['building']): BuildingMesh | null {
    const name = modelOf(this.def.models, things, t), model = name ? this.models!.get(name) : undefined;
    return model ? propMesh(model, t.x - b.cx, t.y, t.z - b.cz, t.yaw, this.scaleOf(things, t)) : null;
  }

  /** How many times its model's size a thing is drawn (InnDef `scales`). */
  private scaleOf(things: Things, t: Thing): number {
    return this.def.scales?.[things.kindOf(t).id] ?? 1;
  }
}

/** Does `t` stand on a bar (its support's thing is one)? */
function onBar(things: Things, t: Thing): boolean {
  if (t.on === undefined) return false;
  // (A support is a thing's id, or a thing's id and its surface.)
  const under = things.has(t.on) ? t.on : t.on.replace(/:\d+$/, '');
  return things.has(under) && things.is(things.get(under), 'bar');
}
