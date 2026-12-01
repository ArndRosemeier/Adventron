/**
 * The people of every settlement in the running game (plan 3c): the start town, each village and each farmstead lives
 * its day (app/residents.ts, people/society.ts) by the same rules, and is shown the same way.
 *
 * What it costs scales with where the hero is, not with how many settlements there are (sim-LOD): a settlement's day is
 * only worked out while the hero is within reach of it. Because the day happens at event times, never at call times
 * (plan 2g), a settlement left alone while the hero is far is not behind the world: coming near, its day is brought on
 * from where it stopped, a few game minutes a frame, to the same day it would have had if worked out all along (A2: the
 * world is laid out once from the seed and only shown). Its people are drawn once that is done, well before the hero is
 * in their streets.
 */
import type { Town } from '../world/town';
import type { CastDef, InhabitantDef } from '../setting/contract';
import { castOf } from '../people/cast';
import type { Society, SocietySnapshot, SocietyWorld } from '../people/society';
import type { KeptTown } from './peopleSave';
import { Residents, type Hero, type ResidentBodies } from './residents';

/**
 * Within this of a settlement's ground (m) its day is brought on and its people drawn; past the further one it is let
 * be. At a run (about 6 m/s) the hero takes over a minute and a half from the one to its edge: time enough to catch up
 * a day of the start town's size a few milliseconds a frame.
 */
const WAKE = 600, SLEEP = 900;
/** Real ms a frame spent bringing a settlement's day on; more while the hero is already in its streets. */
const BUDGET = 4, BUDGET_INSIDE = 24;

interface Settlement {
  readonly town: Town;
  /** Its people, made from the seed once it is first near. */
  residents: Residents | null;
  /** Its day is brought on (near), or let be (far). */
  awake: boolean;
  /** Near, and its day brought to the clock: its people are shown. */
  ready: boolean;
}

export class PeopleNear {
  private readonly all: Settlement[];
  /** The settlement nearest the hero whose day is there (its people are those the hero meets and hears). */
  private focus: Settlement | null = null;

  constructor(
    private readonly seed: number,
    towns: readonly Town[],
    private readonly setting: { readonly inhabitants?: readonly InhabitantDef[]; readonly cast?: CastDef },
    private readonly world: SocietyWorld,
    private readonly bodies: ResidentBodies | null,
    /** Real time in ms (performance.now in the game), for the frame's budget. */
    private readonly msNow: () => number,
    /** Each settlement's people as saved (app/peopleSave.ts), by its id: they go on from there. */
    private readonly saved: Readonly<Record<string, SocietySnapshot>> | null = null,
  ) {
    this.all = towns.map((town) => ({ town, residents: null, awake: false, ready: false }));
  }

  /** Settlement `town`'s people (made when first asked). */
  private residentsOf(s: Settlement): Residents {
    s.residents ??= new Residents(this.seed, s.town, castOf(this.seed, { id: s.town.decision.id, plan: s.town.plan }, this.setting), this.world, this.bodies, this.saved?.[s.town.decision.id] ?? null);
    return s.residents;
  }

  /**
   * While loading: the day of every settlement within reach of (x, z) laid out to game minute `t` at once (behind the
   * loading screen, not over the first frames).
   */
  settle(x: number, z: number, t: number): void {
    for (const s of this.all) {
      if (!s.town.near(x, z, WAKE)) continue;
      s.awake = s.ready = true;
      this.residentsOf(s).at(t);
    }
    this.focus = this.nearestReady(x, z);
  }

  /**
   * One frame: settlements come within reach or are let be; the day of those near brought on (a few ms a frame till it
   * is there), and theirs kept to game minute `t` with the hero's coming noticed and each body told what to do.
   * `eye`: where the settlements are seen from, when not the hero (a camera flying free): those near it live.
   */
  update(dt: number, t: number, rate: number, hero: Hero, eye: { readonly x: number; readonly z: number } = hero): void {
    for (const s of this.all) {
      if (!s.awake && s.town.near(eye.x, eye.z, WAKE)) s.awake = true;
      else if (s.awake && !s.town.near(eye.x, eye.z, SLEEP)) { s.awake = s.ready = false; s.residents?.hide(); }
    }
    // The nearest first: of two brought on in one frame, the one the eye goes into.
    const near = this.all.filter((s) => s.awake).sort((a, b) => fromMiddle(a, eye) - fromMiddle(b, eye));
    let caught = false;
    for (const s of near) {
      const r = this.residentsOf(s);
      if (!s.ready) {
        // (One brought on a frame: the rest wait their turn.)
        if (caught) continue;
        s.ready = r.catchUp(t, s.town.near(eye.x, eye.z, 0) ? BUDGET_INSIDE : BUDGET, this.msNow);
        if (!s.ready) { caught = true; continue; }
      }
      // (Once there, kept to the clock every frame, whatever it does.)
      r.update(dt, t, rate, hero);
    }
    this.focus = this.nearestReady(eye.x, eye.z);
  }

  private nearestReady(x: number, z: number): Settlement | null {
    let best: Settlement | null = null;
    for (const s of this.all) if (s.ready && (!best || fromMiddle(s, { x, z }) < fromMiddle(best, { x, z }))) best = s;
    return best;
  }

  /** The day of settlement `town` as the last frame left it, while near and there (null: far, or still being brought on). */
  societyOf(town: Town): Society | null {
    const s = this.all.find((x) => x.town === town);
    return s?.ready ? s.residents?.societyNow ?? null : null;
  }

  /** The residents of the settlement nearest the hero whose day is there: those the hero meets, hears and talks with. */
  get nearest(): Residents | null { return this.focus?.residents ?? null; }

  /** The society the hero is among now (the nearest settlement's), null when none is near. */
  get societyNow(): Society | null { return this.nearest?.societyNow ?? null; }

  /** Where person `id` of the nearest settlement stands (see Residents.standing). */
  standing(id: string): { x: number; y: number; z: number } | null { return this.nearest?.standing(id) ?? null; }

  /** Where person `id` of the nearest settlement is drawn (see Residents.drawnAt). */
  drawnAt(id: string): { x: number; y: number; z: number } | null { return this.nearest?.drawnAt(id) ?? null; }

  /**
   * Every settlement's people to save, by its id: those met this time as they stand, the others as they were saved
   * (packed by app/peopleSave.ts at once: they share the living minds).
   */
  *keptTowns(): Iterable<readonly [string, KeptTown]> {
    for (const s of this.all) {
      const id = s.town.decision.id, saved = this.saved?.[id];
      if (s.residents) yield [id, s.residents];
      else if (saved) yield [id, { now: saved.t, snapshot: () => saved }];
    }
  }

  /** For the hud: which settlements live near, and what the nearest people do. */
  doings(at: { x: number; z: number }): string {
    const near = this.all.filter((s) => s.awake).map((s) => `${s.town.decision.id}${s.ready ? '' : ' (coming)'}`);
    const here = this.nearest?.doings(at) ?? '';
    return near.length ? `people: ${near.join(', ')}${here ? `\n${here}` : ''}` : '';
  }
}

/** How far (x, z) is from the settlement's middle (m). */
function fromMiddle(s: Settlement, at: { readonly x: number; readonly z: number }): number {
  return Math.hypot(s.town.plan.centre[0] - at.x, s.town.plan.centre[1] - at.z);
}
