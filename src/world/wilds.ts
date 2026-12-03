/**
 * The camps out on the land as the people of a settlement know them (plan 4b): where each is, what holds it and how
 * strong it is. Everyone living near knows of the den up the hill; whether they would go there is theirs to weigh.
 * Read from the layout and the setting's camp kinds, the same for everyone (A2). Pure.
 */
import type { CampSize, CampsDef } from '../setting/contract';
import type { Layout, CampSite } from './layout';

/** A camp as a place one may set out for: `at:x,z`, its kind of foe, its level, and how far from where one asked (m). */
export interface Wild {
  readonly place: string;
  readonly x: number;
  readonly z: number;
  readonly foe: string;
  readonly level: number;
  /** How big a band keeps it (the camp kind's size): a few round a fire, a hold, a war camp. */
  readonly size?: CampSize;
  readonly far: number;
}

/** The camps within `reach` metres of (x, z), nearest first. */
export function wildsNear(layout: Layout, camps: CampsDef | undefined): (x: number, z: number, reach: number) => Wild[] {
  const kinds = new Map((camps?.camps ?? []).map((c) => [c.id, c]));
  const sites = layout.filter((p): p is CampSite => p.kind === 'camp').map((c) => {
    const def = kinds.get(c.camp);
    // What holds it (goblins, bandits, the dead), else the first creature of its leading post (wolves, boars).
    const foe = def?.holder ? def.holder.replace(/s$/, '') : (def?.posts[0]?.creatures[0] ?? c.camp);
    return { x: c.x, z: c.z, foe, level: c.level, size: def?.size ?? 'small', place: `at:${c.x.toFixed(2)},${c.z.toFixed(2)}` };
  });
  return (x, z, reach) => sites.map((s) => ({ ...s, far: Math.hypot(s.x - x, s.z - z) })).filter((s) => s.far <= reach).sort((a, b) => a.far - b.far || (a.place < b.place ? -1 : 1));
}
