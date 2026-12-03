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
 *
 * People travel between them (plan 3e, people/travel.ts): a settlement someone comes to asks the one they left what
 * they took with them, so that one's day is brought on as far as that, even far off, a little each frame (`AFAR`)
 * so that it is seldom asked for much at once. Bodies are drawn only near the hero.
 */
import type { Town } from '../world/town';
import type { Layout } from '../world/layout';
import { travelNet } from '../world/travelNet';
import { Journeys, travelWorld } from '../people/travel';
import type { CastDef, InhabitantDef } from '../setting/contract';
import { castOf } from '../people/cast';
import type { Society, SocietySnapshot, SocietyWorld } from '../people/society';
import type { KeptTown } from './peopleSave';
import { Residents, type Fray, type Hero, type ResidentBodies } from './residents';
import type { Companion } from '../sim/allies';

/**
 * Within this of a settlement's ground (m) its day is brought on and its people drawn; past the further one it is let
 * be. At a run (about 6 m/s) the hero takes over a minute and a half from the one to its edge: time enough to catch up
 * a day of the start town's size a few milliseconds a frame.
 */
const WAKE = 600, SLEEP = 900;
/** Within this of one of a settlement's people held at a raiders' camp (m), its day is brought on too (and kept past it, `HELD_SLEEP`); within `HELD_TALK` its people are the ones the hero is among. */
const HELD_WAKE = 220, HELD_SLEEP = 320, HELD_TALK = 60;
/** Real ms a frame spent bringing a settlement's day on; more while the hero is already in its streets. */
const BUDGET = 4, BUDGET_INSIDE = 24;
/** A loading's slice of laying out the near settlements' day (ms), the page let go between slices. */
const SETTLE_SLICE = 40;
/**
 * Real ms a frame spent bringing on, far off, the day of one settlement the travellers tie to those near, and how far
 * behind the clock it may fall first (game minutes): word they carry is asked for hours after they set out.
 */
const AFAR = 2, AFAR_BEHIND = 120;
/** The hero fallen comes to this long after (game minutes): carried in by one out with them, or found by someone passing. */
const CARRIED_IN = 90, FOUND_AFTER = 360, BRING_IN = 30;
/** Settlements asked in turn, nearest first, whether anyone there would take the fallen hero in. */
const NURSE_TRIES = 4;
/** Within this much past a settlement's edge (m) the hero is among its people, before anyone come along with them. */
const AMONG = 25;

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
  /** Each settlement's people (castOf), by its id. */
  private readonly casts = new Map<string, readonly InhabitantDef[]>();
  /** The world their days are worked out in: the land's, and the roads with who travels them. */
  private readonly world: SocietyWorld;
  /** Whose day far off was brought on last (they take turns). */
  private afar = 0;

  constructor(
    private readonly seed: number,
    towns: readonly Town[],
    setting: { readonly inhabitants?: readonly InhabitantDef[]; readonly cast?: CastDef },
    world: SocietyWorld,
    private readonly bodies: ResidentBodies | null,
    /** Real time in ms (performance.now in the game), for the frame's budget. */
    private readonly msNow: () => number,
    /** Each settlement's people as saved (app/peopleSave.ts), by its id: they go on from there. */
    private readonly saved: Readonly<Record<string, SocietySnapshot>> | null = null,
    /** The land's layout, for its roads (none: nobody travels). */
    layout: Layout | null = null,
  ) {
    this.all = towns.map((town) => ({ town, residents: null, awake: false, ready: false }));
    for (const t of towns) this.casts.set(t.decision.id, castOf(seed, { id: t.decision.id, plan: t.plan }, setting));
    if (!layout) { this.world = world; return; }
    const net = travelNet(layout, towns.map((t) => ({ id: t.decision.id, near: (x: number, z: number, r: number) => t.near(x, z, r) })));
    const journeys = new Journeys(seed, net, this.casts);
    this.world = {
      ...world,
      travel: travelWorld(journeys, (id, at) => {
        const s = this.all.find((x) => x.town.decision.id === id);
        if (!s) return null;
        const r = this.residentsOf(s), now = r.now;
        // (Never laid out again from the day's start for the past: what it has is read as it stands.)
        return now !== null && now >= at && r.societyNow ? r.societyNow : r.at(Math.max(at, now ?? at));
      }),
    };
  }

  /** Settlement `town`'s people (made when first asked). */
  private residentsOf(s: Settlement): Residents {
    if (!s.residents) {
      s.residents = new Residents(this.seed, s.town, this.casts.get(s.town.decision.id)!, this.world, this.bodies, this.saved?.[s.town.decision.id] ?? null);
      s.residents.fray = this.frayOf;
    }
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
   * `settle`, in slices of `slice` ms with the page let go between them (a start's loading: laying out a town's day at
   * once held the page 1 to 3 s, so a click and the page's frames went unanswered). Their day comes out the same:
   * it is brought on as each frame's catching up brings it, on the same grid of minutes.
   */
  async settleSoon(x: number, z: number, t: number, slice = SETTLE_SLICE): Promise<void> {
    for (const s of this.all) {
      if (!s.town.near(x, z, WAKE)) continue;
      const r = this.residentsOf(s);
      while (!r.catchUp(t, slice, this.msNow)) await new Promise<void>((done) => setTimeout(done, 0));
      s.awake = s.ready = true;
      await new Promise<void>((done) => setTimeout(done, 0));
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
      // (Near one of its people held out at a raiders' camp too: they are drawn there.)
      if (!s.awake && (s.town.near(eye.x, eye.z, WAKE) || heldNear(s, eye, HELD_WAKE))) s.awake = true;
      // (Not while some of its people are out with the hero, however far: they go where the hero goes.)
      else if (s.awake && !s.town.near(eye.x, eye.z, SLEEP) && !s.residents?.societyNow?.followers.length && !heldNear(s, eye, HELD_SLEEP)) { s.awake = s.ready = false; s.residents?.hide(); }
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
    // Far off, those the travellers tie to the rest kept near the clock, one a frame, a little at a time.
    if (this.world.travel) {
      const far = this.all.filter((s) => !s.awake && s.residents);
      if (far.length) {
        const s = far[this.afar++ % far.length], now = s.residents!.now;
        if (now !== null && now < t - AFAR_BEHIND) s.residents!.catchUp(t - AFAR_BEHIND / 2, AFAR, this.msNow);
      }
    }
    this.focus = this.nearestReady(eye.x, eye.z);
  }

  private nearestReady(x: number, z: number): Settlement | null {
    // By one of theirs held at a camp: theirs (the one held is talked with, and got out), even with company along.
    // (Two held at one camp, from two places: the one the hero stands nearer.)
    let byHeld: Settlement | null = null, bd = HELD_TALK;
    for (const s of this.all) { const d = s.ready ? heldFrom(s, { x, z }) : Infinity; if (d <= bd) { byHeld = s; bd = d; } }
    if (byHeld) return byHeld;
    // Within a settlement: its people are those the hero is among (who thank them, answer them), company along or not.
    const among = this.all.find((s) => s.ready && fromMiddle(s, { x, z }) < s.town.decision.radius + AMONG);
    if (among) return among;
    // Out on the land with someone come along: theirs is the society the hero is among (they talk, are heard, are let go).
    const withThem = this.all.find((s) => s.ready && s.residents?.societyNow?.followers.length);
    if (withThem) return withThem;
    let best: Settlement | null = null;
    for (const s of this.all) if (s.ready && (!best || fromMiddle(s, { x, z }) < fromMiddle(best, { x, z }))) best = s;
    return best;
  }

  /** The day of settlement `town` as the last frame left it, while near and there (null: far, or still being brought on). */
  /**
   * The hero lies fallen at (x, z) at game minute `t` (Arnd: found and nursed back): one out with them carries them in
   * (to their settlement) after a while, else someone of the nearest settlement finds them later. Their day is brought
   * on to then; returns when and where the hero comes to and who brought them in, or null when nobody could.
   */
  nurseHero(x: number, z: number, t: number): { readonly t: number; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly who: string; readonly town: string } | null {
    const withThem = this.all.find((s) => s.residents?.societyNow?.followers.length);
    // One out with them, else the nearest settlement where someone would take them in (a farm may have no open door).
    const tries = withThem ? [withThem] : [...this.all].sort((a, b) => fromMiddle(a, { x, z }) - fromMiddle(b, { x, z })).slice(0, NURSE_TRIES);
    for (const s of tries) {
      const at = t + (withThem ? CARRIED_IN : FOUND_AFTER);
      // (They set out for home with the hero a while before the hero comes to, so they are there by then.)
      const r = this.residentsOf(s), society = r.at(at - BRING_IN);
      const n = society.nurseHero(`at:${x.toFixed(2)},${z.toFixed(2)}`, at - BRING_IN);
      if (n) return { t: at, x: n.x, y: n.y, z: n.z, yaw: n.yaw, who: society.residents.get(n.who)!.def.name, town: s.town.decision.id };
    }
    return null;
  }

  societyOf(town: Town): Society | null {
    const s = this.all.find((x) => x.town === town);
    return s?.ready ? s.residents?.societyNow ?? null : null;
  }

  /** Everyone held at raiders' camps, of every settlement shown: who, where they kneel, which way they face. */
  get held(): Society['holding'] {
    return this.all.flatMap((s) => (s.ready ? s.residents?.societyNow?.holding ?? [] : []));
  }

  /** The residents of the settlement nearest the hero whose day is there: those the hero meets, hears and talks with. */
  get nearest(): Residents | null { return this.focus?.residents ?? null; }

  /** The society the hero is among now (the nearest settlement's), null when none is near. */
  get societyNow(): Society | null { return this.nearest?.societyNow ?? null; }

  /** Where person `id` of the nearest settlement stands (see Residents.standing). */
  standing(id: string): { x: number; y: number; z: number } | null { return this.nearest?.standing(id) ?? null; }

  /** Where person `id` of the nearest settlement is drawn (see Residents.drawnAt). */
  drawnAt(id: string): { x: number; y: number; z: number; head?: number } | null { return this.nearest?.drawnAt(id) ?? null; }

  /** Those out with the hero now, where their bodies stand (sim/allies.ts takes them into a fight near the hero). */
  companions(): Companion[] {
    const r = this.company(), soc = r?.societyNow;
    if (!r || !soc) return [];
    const out: Companion[] = [];
    for (const id of soc.followers) {
      const at = r.standing(id), p = soc.residents.get(id);
      if (at && p) out.push({ id, name: p.def.name, adventures: soc.calling(id) !== undefined, x: at.x, y: at.y, z: at.z });
    }
    return out;
  }

  /** The residents of the settlement whose people are out with the hero now (none: nobody is). */
  company(): Residents | null {
    return this.all.find((x) => x.ready && x.residents?.societyNow?.followers.length)?.residents ?? null;
  }

  /** Person `id`, out with the hero, was knocked down by a `foe` (a kind) and got up hurt: they go home to mend. */
  wounded(id: string, foe: string, t: number): void { this.withHero(id)?.woundedWithHero(id, foe, t); }

  /** The society whose person `id` is out with the hero now, if any. */
  private withHero(id: string): Society | null {
    for (const s of this.all) {
      const soc = s.residents?.societyNow;
      if (soc?.followers.includes(id)) return soc;
    }
    return null;
  }

  /** Person `id`, out with the hero, stood in a fight beside them that is won: a word from them. */
  won(id: string, t: number): void { this.withHero(id)?.wonWithHero(id, t); }

  /** Where each one out with the hero is in a fight (app/companions.ts): their body goes there. */
  set fray(f: ((id: string) => Fray | null) | null) {
    this.frayOf = f;
    for (const s of this.all) if (s.residents) s.residents.fray = f;
  }
  private frayOf: ((id: string) => Fray | null) | null = null;

  /** Is person `id` lying knocked down in a fight beside the hero now? */
  knockedDown(id: string): boolean { return !!this.frayOf?.(id)?.down; }

  /** Each person drawn within `r` of (x, z), of every settlement shown: their settlement's people with them (see Residents.drawnNear). */
  drawnAround(x: number, z: number, r: number, each: (of: Residents, def: InhabitantDef, adventures: boolean) => void): void {
    for (const s of this.all) if (s.ready && s.residents) { const of = s.residents; of.drawnNear(x, z, r, (def, k) => each(of, def, k)); }
  }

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

/** Is one of settlement `s`'s people held at a camp within `r` of `at`, or freed from one and on their way home? */
function heldNear(s: Settlement, at: { readonly x: number; readonly z: number }, r: number): boolean {
  return heldFrom(s, at) <= r;
}

/** How far from `at` the nearest of settlement `s`'s people held at a camp is (or freed from one and on their way home); Infinity: none. */
function heldFrom(s: Settlement, at: { readonly x: number; readonly z: number }): number {
  const soc = s.residents?.societyNow;
  // (And those freed from there, on their way home: they are not lost from sight as they set off.)
  return soc ? [...soc.holding, ...soc.homewardNow].reduce((m, h) => Math.min(m, Math.hypot(h.x - at.x, h.z - at.z)), Infinity) : Infinity;
}
