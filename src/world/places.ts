/**
 * The places that matter in the towns, as the map names them: the homes of the people one can meet (the setting's
 * inhabitants: "Brannoc's smithy") and the houses everyone knows (the inn, the temple, the hall, the smithy, ...).
 * Pure: read from the town plans the layout made (A2), the same for everyone.
 */
import type { BuildingKind, TownBuilding, TownPlan } from '@futuremagic/settlement';
import type { InhabitantDef } from '../setting/contract';

/** A place in a town: `home` where inhabitants live and work, `place` a house everyone knows. */
export interface TownPlace {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly label: string;
  readonly kind: 'home' | 'place';
}

/** An inhabitant's home in a town's plan: the first building of its kind there (InhabitantDef.home). */
export function homeBuilding(plan: TownPlan, kind: BuildingKind): TownBuilding | undefined {
  return plan.buildings.find((b) => b.kind === kind);
}

/** What the houses everyone knows are called (by kind; a hall by its keeper's trade). */
const KNOWN: Partial<Record<BuildingKind, string>> = { inn: 'Inn', temple: 'Temple', hall: 'Moot hall', smithy: 'Smithy', bakery: 'Bakery', mill: 'Mill', stable: 'Stable' };
const HALLS: Readonly<Record<string, string>> = { harbourmaster: 'Harbour hall' };

/** The places of every town (`towns`: each town's layout id and plan), the inhabitants' homes first. */
export function townPlaces(towns: readonly { readonly id: string; readonly plan: TownPlan }[], inhabitants: readonly InhabitantDef[]): TownPlace[] {
  const out: TownPlace[] = [];
  for (const { id, plan } of towns) {
    const homes = new Set<number>();
    for (const d of inhabitants) {
      if (d.home.town !== id) continue;
      const b = homeBuilding(plan, d.home.building);
      if (!b || homes.has(b.id)) continue;
      homes.add(b.id);
      out.push({ id: `${id}#${b.id}`, x: b.door[0], z: b.door[1], label: `${d.name}'s ${(KNOWN[b.kind] ?? b.kind).toLowerCase()}`, kind: 'home' });
    }
    for (const b of plan.buildings) {
      const label = (b.kind === 'hall' && HALLS[b.trade]) || KNOWN[b.kind];
      if (!label || homes.has(b.id)) continue;
      out.push({ id: `${id}#${b.id}`, x: b.door[0], z: b.door[1], label, kind: 'place' });
    }
  }
  return out;
}
