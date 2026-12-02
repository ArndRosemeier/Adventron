/**
 * The places that matter in the towns, as the map names them: the homes of the people one can meet (the setting's
 * inhabitants: "Brannoc's smithy") and the houses everyone knows (the inn, the temple, the hall, the smithy, ...).
 * Pure: read from the town plans the layout made (A2), the same for everyone.
 */
import type { BuildingKind, TownBuilding, TownPlan } from '@futuremagic/settlement';
import type { HomeDef, InhabitantDef } from '../setting/contract';

/** A place in a town: `home` where inhabitants live and work, `place` a house everyone knows. */
export interface TownPlace {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly label: string;
  readonly kind: 'home' | 'place';
  /** How much a newcomer looks for it (0 first: the inn, then the smithy, the temple, the hall; the rest after). */
  readonly rank: number;
}

/** An inhabitant's home in a town's plan (InhabitantDef.home): the nth building of its kind and trade, else the first of `or` that stands. */
export function homeBuilding(plan: TownPlan, home: HomeDef & { readonly or?: readonly HomeDef[] }): TownBuilding | undefined {
  for (const h of [home, ...(home.or ?? [])]) {
    const b = plan.buildings.filter((b) => b.kind === h.building && (h.trade === undefined || b.trade === h.trade))[h.nth ?? 0];
    if (b) return b;
  }
  return undefined;
}

/** What the houses everyone knows are called (by kind; a hall by its keeper's trade). */
const KNOWN: Partial<Record<BuildingKind, string>> = { inn: 'Inn', temple: 'Temple', hall: 'Moot hall', smithy: 'Smithy', bakery: 'Bakery', mill: 'Mill', stable: 'Stable' };
const HALLS: Readonly<Record<string, string>> = { harbourmaster: 'Harbour hall' };
/** The houses a newcomer looks for first, in order (the map writes their names before the rest). */
const LOOKED_FOR: readonly BuildingKind[] = ['inn', 'smithy', 'temple', 'hall'];
const rankOf = (k: BuildingKind) => { const i = LOOKED_FOR.indexOf(k); return i < 0 ? LOOKED_FOR.length : i; };
/** Homes that are only homes. */
const PLAIN: ReadonlySet<BuildingKind> = new Set(['house', 'cottage']);

/** The places of every town (`towns`: each town's layout id and plan), the inhabitants' homes first. */
export function townPlaces(towns: readonly { readonly id: string; readonly plan: TownPlan }[], inhabitants: readonly InhabitantDef[]): TownPlace[] {
  const out: TownPlace[] = [];
  for (const { id, plan } of towns) {
    const homes = new Set<number>();
    for (const d of inhabitants) {
      if (d.home.town !== id) continue;
      const b = homeBuilding(plan, d.home);
      // A plain house is no one's sign on the map (the town would be all names); a house of a trade is its keeper's.
      if (!b || homes.has(b.id) || PLAIN.has(b.kind)) continue;
      homes.add(b.id);
      const what = (b.kind === 'hall' && HALLS[b.trade]) || KNOWN[b.kind] || b.kind;
      out.push({ id: `${id}#${b.id}`, x: b.door[0], z: b.door[1], label: `${d.name}'s ${what.toLowerCase()}`, kind: 'home', rank: rankOf(b.kind) });
    }
    for (const b of plan.buildings) {
      const label = (b.kind === 'hall' && HALLS[b.trade]) || KNOWN[b.kind];
      if (!label || homes.has(b.id)) continue;
      out.push({ id: `${id}#${b.id}`, x: b.door[0], z: b.door[1], label, kind: 'place', rank: rankOf(b.kind) });
    }
  }
  return out;
}
