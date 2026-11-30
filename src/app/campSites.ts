/**
 * The landmarks of the layout's monster camps and the gates that shut its passes in the game (world/sites.ts): laid
 * out in a terrain worker once the hero comes within a walk, drawn with the one building shader, let go again far
 * behind. The walker cannot go through them.
 */
import type { Mesh } from 'three/webgpu';
import type { Stage } from '@futuremagic/stage';
import type { CampSite, PassSite } from '../world/layout';
import { hitsSolid, type SiteJob, type SiteLayout, type Solid } from '../world/sites';
import { ruinSolids } from '../world/campRuin';
import { buildingMeshAt } from '../render/materials/building';
import type { Terrain } from '../world/terrain';
import { freeMesh } from '../render/materials';

/** Landmarks are drawn once the hero is this near (m), and let go again beyond `DROP`. */
const BUILD = 1600, DROP = 2400;
/** How much farther than its camp's reach a camp's great ruin may stand (m). */
const RUIN_MARGIN = 40;

interface Site {
  readonly at: { readonly x: number; readonly z: number; readonly r: number };
  readonly label: string;
  readonly job: SiteJob;
  /** Laid out (null: nothing stands there; undefined: not yet, `laying` while a worker lays it out). */
  layout: SiteLayout | null | undefined;
  laying: boolean;
  mesh: Mesh | null;
  /** A great ruin's walls before its layout is back from the workers (its foes are placed out of them). */
  early?: readonly Solid[] | null;
}

export class CampSites {
  private readonly sites: Site[];

  constructor(private readonly stage: Stage, private readonly terrain: Terrain, camps: readonly CampSite[], private readonly lay: (job: SiteJob) => Promise<SiteLayout | null>, passes: readonly PassSite[] = []) {
    this.sites = camps.map((d): Site => ({ at: { x: d.x, z: d.z, r: d.r + RUIN_MARGIN }, label: `${d.landmark} ${d.id}`, job: { camp: d }, layout: undefined, laying: false, mesh: null }));
    for (const p of passes) if (p.seal === 'gate') this.sites.push({ at: { x: p.x, z: p.z, r: p.half + 20 }, label: p.id, job: { pass: p }, layout: undefined, laying: false, mesh: null });
  }

  /** Every frame, where the hero is: near landmarks are laid out and drawn (one a frame), far ones let go. */
  around(x: number, z: number): void {
    let built = false;
    for (const s of this.sites) {
      const d = Math.hypot(s.at.x - x, s.at.z - z);
      if (d > DROP && !s.laying && s.layout) {
        if (s.mesh) { this.stage.remove(s.mesh); freeMesh(s.mesh); s.mesh = null; }
        s.layout = undefined;
      } else if (!s.mesh && !built && !s.laying && d < BUILD) {
        built = true;
        if (s.layout === undefined) {
          s.laying = true;
          void this.lay(s.job).then((l) => { s.layout = l; }, (e: unknown) => { s.layout = null; console.warn(`laying out ${s.label}:`, e); }).finally(() => { s.laying = false; });
          continue;
        }
        if (!s.layout) continue;
        const [ox, oy, oz] = s.layout.origin;
        s.mesh = buildingMeshAt(s.layout.mesh, ox, oy, oz, s.label);
        void this.stage.add(s.mesh);
      }
    }
  }

  /** Is a body of radius `r` at (x, z) inside a landmark's tents, walls or mounds? */
  standsIn(x: number, z: number, r: number): boolean {
    for (const s of this.sites) {
      const at = s.at;
      if (Math.abs(x - at.x) > at.r + r + 5 || Math.abs(z - at.z) > at.r + r + 5) continue;
      const solids = s.layout ? s.layout.solids : this.earlyOf(s);
      if (solids && hitsSolid(solids, x, z, r)) return true;
    }
    return false;
  }

  /** A camp's great ruin stands in the way as soon as the terrain has it (the same walls its layout will have). */
  private earlyOf(s: Site): readonly Solid[] | null {
    if (s.early !== undefined) return s.early;
    if (!('camp' in s.job) || s.job.camp.landmark !== 'great-ruin') return (s.early = null);
    const r = this.terrain.ruinOf(s.job.camp.id);
    return r ? (s.early = ruinSolids(r).map((poly) => ({ poly }))) : null;
  }

  /** The HUD's part: landmarks drawn. */
  get status(): string {
    return `landmarks ${this.sites.filter((s) => s.mesh).length}/${this.sites.length}`;
  }
}
