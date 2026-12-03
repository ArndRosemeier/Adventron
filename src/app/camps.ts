/**
 * The monster camps of the layout in the game (D69, Z2): each built once the hero comes within a few hundred metres
 * (its bodies warm in the Stage's frame slots and show once warm), awake while the hero is near, resting at home when
 * far, and taken off the stage when far behind. Its dead come back at their posts (sim/camps.ts), shown as they come
 * (rule 11). Monsters only: no people live here.
 */
import type { PerspectiveCamera, WebGPURenderer } from 'three/webgpu';
import { deriveSeed } from '@futuremagic/core';
import type { Stage } from '@futuremagic/stage';
import type { Character } from '../game/character';
import { Delve, type DelveSave } from '../game/delve';
import { CreatureView } from '../render/dungeon/CreatureView';
import { campDefOf, type SettingModule } from '../setting/contract';
import { Den } from '../sim/creatures';
import { OpenGround, awake, bedOf, dangerOfAll, extraOf, type Land, type Territory } from '../sim/wild';
import { POST_GATHER, POST_R, RETURN_SEEN, campTerritory, died, freePost, postDef, returned, returnsDue, type CampSave, type CampsSave } from '../sim/camps';
import type { CampSite } from '../world/layout';
import { Encounter, type Arena, type FightCue, type FightHost } from './encounter';
import type { FightHud } from './fightHud';
import type { Notes } from './notes';
import type { Player } from './player';

/** A camp's foes in these states stop nobody freeing the one they hold. */
const GIVEN_UP: ReadonlySet<string> = new Set(['dead', 'down', 'flee', 'meek', 'beg']);

export interface CampsHost {
  readonly stage: Stage;
  readonly renderer: WebGPURenderer;
  readonly camera: PerspectiveCamera;
  readonly canvas: HTMLElement;
  readonly player: Player;
  readonly notes: Notes;
  readonly setting: SettingModule;
  readonly character: Character;
  readonly seed: number;
  readonly hud: FightHud;
  readonly fight: FightHost;
  cue(c: FightCue): void;
  /** The hero walks the land (not flying). */
  out(): boolean;
  /** How far off the hero is seen out of doors now, metres (far by day, near by night). */
  light(): number;
}

/** A camp is built this near (m): its landmark shows from far before its foes do. */
const BUILD = 320;
/** Past this a camp's bodies are taken off the stage (what happened there is kept). */
const DROP = 900;

interface Camp {
  readonly site: CampSite;
  readonly territory: Territory;
  /** The ground its den walks on, once built. */
  ground?: OpenGround;
  awake: boolean;
  /** How much farther off than the usual it is built and awake (extraOf), once known. */
  extra?: number;
  built: Promise<void> | null;
  /** Once its bodies are warm. */
  encounter: Encounter | null;
  delve: Delve | null;
  view?: CreatureView;
}

/** The camps' state for a save with what was searched at each (game/delve.ts DelveSave), by camp id. */
export interface CampsKept extends CampsSave {
  readonly kept?: Readonly<Record<string, DelveSave>>;
}

export class Camps {
  private readonly camps: Camp[] = [];
  /** Seconds of play (the respawn clock), each camp's dead, and when the returns were last looked at. */
  private clock: number;
  private readonly state = new Map<string, CampSave>();
  private looked = 0;
  /** What happened at camps taken off the stage (who fell, what was searched), by camp id. */
  private readonly kept = new Map<string, DelveSave>();

  constructor(private readonly host: CampsHost, private readonly land: Land, sites: readonly CampSite[], saved?: CampsKept) {
    this.clock = saved?.clock ?? 0;
    for (const [id, c] of Object.entries(saved?.camps ?? {})) this.state.set(id, c);
    for (const [id, d] of Object.entries(saved?.kept ?? {})) this.kept.set(id, d);
    for (const s of sites) this.add(s);
  }

  private add(site: CampSite): void {
    const h = this.host, rules = h.setting.camps, def = campDefOf(rules, site.camp);
    if (!rules || !def) return;
    const territory = campTerritory(site, def, rules, h.setting.creatures, h.setting.growth, this.state.get(site.id));
    this.camps.push({ site, territory, awake: false, built: null, encounter: null, delve: null });
  }

  /** The territories of the camps (what else on the land keeps clear of). */
  get territories(): Territory[] { return this.camps.map((c) => c.territory); }

  /** All a save keeps of the camps (step 1f, toSave): who of each is dead since when, and what was searched at each, those on the stage too. */
  toSave(): CampsKept {
    const kept = new Map(this.kept);
    for (const c of this.camps) if (c.delve) kept.set(c.site.id, c.delve.tally());
    return { ...this.save(), kept: Object.fromEntries(kept) };
  }

  /** The camps' state for a save: the play clock and who of each camp is dead since when. */
  save(): CampsSave {
    return { clock: this.clock, camps: Object.fromEntries(this.state) };
  }

  /**
   * Every frame (`dt` of play), the hero at `q`: the clock runs, the fallen of a built camp are noted, and those whose
   * time has come come back (looked at once a second): the dead rise where they fell, the living walk in from the edge
   * of their ground where the hero does not see (sim/camps.ts returnsDue; rule 11).
   */
  keep(dt: number, q: { readonly x: number; readonly y: number; readonly z: number }): void {
    this.clock += dt;
    if (this.clock - this.looked < 1) return;
    this.looked = this.clock;
    const h = this.host, rules = h.setting.camps;
    if (!rules) return;
    for (const c of this.camps) {
      const d = c.site, den = c.delve?.den, ground = c.ground;
      if (!den || !ground) continue;
      const def = campDefOf(rules, d.camp)!;
      let s = this.state.get(d.id) ?? { dead: {}, rounds: {} };
      for (const b of den.creatures) if (b.state === 'dead' && !(b.id in s.dead)) s = died(s, b.id, this.clock);
      const seen = (x: number, z: number): boolean => Math.hypot(x - q.x, z - q.z) <= RETURN_SEEN && ground.sees(q.x, q.y, q.z, x, ground.floorAt(x, z), z, 1.6);
      const body = (post: number) => { const b = den.creatures[post]; return b?.state === 'dead' ? { x: b.x, z: b.z } : null; };
      for (const r of returnsDue(d, def, rules, s, this.clock, seen, body)) {
        const next = returned(s, r.post);
        const back = den.revive(r.post, postDef(d, def, rules, h.setting.creatures, h.setting.growth, r.post, next.rounds[r.post] ?? 0), r.from, def.arrive);
        if (!back) continue;
        c.delve!.revived(r.post);
        s = next;
      }
      this.state.set(d.id, s);
    }
  }

  /** Every frame, where the hero is: camps coming near are built, near ones wake, far ones rest or leave the stage. */
  near(x: number, z: number): void {
    const light = this.host.light();
    for (const c of this.camps) {
      const d = this.away(c, x, z);
      if (!c.built && d < BUILD) c.built = this.raise(c);
      c.awake = awake(c.awake, d);
      if (c.encounter && !c.awake && d > DROP) this.drop(c);
      if (c.delve) c.delve.fight.light = light;
    }
  }

  /** A camp far behind: what happened there is kept, its encounter retired and its bodies taken off the stage. */
  private drop(c: Camp): void {
    this.kept.set(c.site.id, c.delve!.tally());
    c.encounter!.retired = true;
    c.view?.retire();
    c.encounter = null;
    c.delve = null;
    c.view = undefined;
    c.ground = undefined;
    c.built = null;
  }

  /** How far the hero at (x, z) is from a camp's edge, less how much farther than the usual it is built and awake. */
  private away(c: Camp, x: number, z: number): number {
    const t = c.territory;
    return Math.hypot(x - t.x, z - t.z) - t.r - (c.extra ??= extraOf(t.members, this.host.setting.creatures));
  }

  /** The encounters standing (app/encounter.ts plays those the hero is near). */
  get encounters(): Encounter[] {
    const out: Encounter[] = [];
    for (const c of this.camps) if (c.encounter) out.push(c.encounter);
    return out;
  }

  /**
   * Is any foe of a camp shown within `r` m of (x, z) who would stop the hero? (One held there cannot be got out under
   * their eyes; one dead, down, running for its life or spared and cowed stops nobody.)
   */
  foesNear(x: number, z: number, r: number): boolean {
    for (const c of this.camps) for (const b of c.delve?.den.creatures ?? []) if (!GIVEN_UP.has(b.state) && Math.hypot(b.x - x, b.z - z) <= r) return true;
    return false;
  }

  /** Camps near enough to be shown (awake) whose bodies are not drawn yet. */
  get warming(): number { return this.camps.filter((c) => c.awake && c.built && !c.encounter).length; }

  /** A living member of the first built camp, where it is now (for looking at them). */
  sight(): { x: number; y: number; z: number } | null {
    const b = this.camps.find((c) => c.delve)?.delve?.den.creatures.find((x) => x.state !== 'dead');
    return b ? { x: b.x, y: b.y, z: b.z } : null;
  }

  /** The HUD's line: camps built and awake. */
  get hudText(): string {
    const up = this.camps.filter((c) => c.encounter), on = up.filter((c) => c.awake);
    return `camps ${on.map((c) => c.site.id).join(' ') || '-'} (${up.length}/${this.camps.length} built)`;
  }

  private async raise(c: Camp): Promise<void> {
    const h = this.host, t = c.territory, saved = this.kept.get(t.id);
    const w = h.player.walker, prey = () => (w.mode === 'swim' && !h.player.offFoot ? w.pos.y : null);
    const posts = t.posts ?? [], bed = bedOf(t.members, h.setting.creatures);
    // Each body keeps to its post (a patrol to its round).
    const ground = new OpenGround(this.land, posts.map((p) => ({ ...freePost(p.x, p.z, (x, z, r) => !!this.land.blocked?.(x, z, r)), r: POST_R })), prey, bed, POST_GATHER, posts.map((p) => p.round));
    c.ground = ground;
    // Its dead whose time came while nobody was near are back at their posts (unseen: the hero was far off).
    const site = c.site, rules = h.setting.camps!, def = campDefOf(rules, site.camp)!;
    let dead = saved?.dead ?? [];
    let s = this.state.get(site.id) ?? { dead: {}, rounds: {} };
    for (const id of dead) if (!(id in s.dead)) s = died(s, id, this.clock);
    for (const r of returnsDue(site, def, rules, s, this.clock, () => false, () => null)) s = returned(s, r.post);
    this.state.set(site.id, s);
    dead = dead.filter((id) => id in s.dead);
    const spawns = t.members.map((creature, i) => ({ creature, room: i, def: postDef(site, def, rules, h.setting.creatures, h.setting.growth, i, s.rounds[i] ?? 0) }));
    const den = new Den(ground, spawns, h.setting.creatures, deriveSeed(t.seed, 'den'), dead);
    const delve = new Delve(null, den, h.setting, h.character, h.seed, saved ? { ...saved, dead, searched: saved.searched.filter((i) => dead.includes(i)) } : saved);
    const creatures = await CreatureView.build(den, deriveSeed(h.seed, 'camp'), { x: 0, y: 0, z: 0 }, h.renderer);
    creatures.group.visible = false;
    await creatures.warm(h.stage);
    h.stage.add(creatures.group);
    const arena: Arena = {
      get inside() { return c.awake && h.out(); },
      get shown() { return c.awake; },
      enclosed: false,
      id: t.id,
      place: def.name,
      danger: dangerOfAll(den.creatures.map((b) => b.def.danger)),
    };
    const e = new Encounter(arena, delve, creatures, h.hud, h.player, h.notes, h.setting, h.camera, h.canvas, h.fight);
    e.onCue = (cue) => h.cue(cue);
    c.delve = delve;
    c.encounter = e;
    c.view = creatures;
  }
}
