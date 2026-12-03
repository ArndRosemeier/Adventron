/**
 * The town's people in the running game (plan 2e to 2g): their day (people/society.ts) kept to the sky's clock, and
 * each frame what their bodies should do, handed to whatever draws them. The society is the ground truth; a body only
 * follows it (walks its way, takes up its act at the spot), so watching someone changes nothing about their day.
 *
 * The hero is a stranger here: coming close is a happening the residents may see and answer (a greeting), and a
 * person near looks at whoever stands before them.
 */
import { yawTowards } from '../game/walker';
import type { Town } from '../world/town';
import type { InhabitantDef } from '../setting/contract';
import { alongWay, nearestAlong } from '../world/townWays';
import { Society, WALK_PER_MINUTE, type SocietySnapshot, type SocietyWorld, type Spot, type Whereabouts } from '../people/society';
import { deriveSeed, hashToFloat } from '@futuremagic/core';
import { lookOf, type PersonLook } from '../setting/classic/looks';
import { Controls, along, wishOf } from '../game/controls';

const DAY = 1440;
/** How near the hero must come to be noticed as someone to greet (m), and how often one person greets them (game minutes). */
const GREET_NEAR = 4.5, GREET_AGAIN = 120;
/** How near the hero draws a waking person's eyes (m): a look as they come near, held a moment (s), and another now
 * and then while they stay (every so many s); one who greets, asks or answers them looks at them all along. */
const LOOK_NEAR = 7, LOOK_FOR: readonly [number, number] = [1.2, 3], LOOK_AGAIN: readonly [number, number] = [14, 40];
/** Taken up with the hero: these look at them while at it. */
const WITH_HERO = new Set(['greet', 'ask_hero', 'thank_hero', 'follow', 'nurse', 'won_beside', 'freed_beside']);
/** Out with the hero: following them, or a moment's word beside them on the way (a fight won, one held got free). */
const ALONG = new Set(['follow', 'won_beside', 'freed_beside']);
/** Gone up to the hero of their own accord, to ask for help or to thank them: beside them, as those along are. */
const UP_TO_HERO = new Set(['ask_hero', 'thank_hero']);
/**
 * Leaving the hero of their own accord (a wound, called home, nightfall): they say why where they stand, beside the hero,
 * and walk off homewards from there (their day has them where they joined the hero, never seen to jump back there).
 */
const LEAVING = new Set(['leave_hurt', 'leave_home', 'leave_night']);
/** One leaving walks off at this pace (m/s), looking this far along their way (m). */
const LEAVE_PACE = 1.3, LEAVE_AHEAD = 2;
/** One indoors who owes the hero thanks comes out to them within this far of where they are (m: at the door, or by the house). */
const THANK_FROM_INSIDE = 18;
/** The hero this near one indoors is at their door (m). */
const AT_DOOR = 10;
/**
 * A greeting needs a reason: someone who knows the hero and likes them greets them often enough; a stranger to them
 * seldom, the outgoing more often, and most only look (chances each time the hero comes close).
 */
const GREET_KNOWN = 0.5, GREET_LIKED = 0.5, GREET_STRANGER = 0.12;
/** Someone this familiar with the hero (0..1) knows them, and they each other's names. */
const KNOWN = 0.05;
/** One out with the hero keeps about this far from them (m). */
const BESIDE = 2.2;
/** Following the hero: no slower than this share of the gap a second (1/s), up to FOLLOW_TOP (m/s, about the hero's
 * run, a little over it so they keep up); within FOLLOW_SLACK (m) of their place beside the hero they only stand; beyond FOLLOW_LOST (m) they are lost and
 * put beside the hero where they cannot be seen. */
const FOLLOW_GAIN = 1.6, FOLLOW_TOP = 6.5, FOLLOW_SLACK = 0.6, FOLLOW_LOST = 30;
/** In a fight the body keeps closer to where they fight (m). */
const FRAY_SLACK = 0.25;
/** Someone in trouble within this of the hero may come up to ask them for help (m). */
const ASK_NEAR = 12;
/** The last of a walk to a spot the body takes on its own, stepping onto it (m); before it, it walks the day's way (round the furniture). */
const ONTO_SPOT = 0.8;
/** Within this of the hero a body counts as seen (m). */
const SEEN = 150;
/** A place this near a way's end is at it (m). */
const WAY_END = 0.5;
/** A body this far off the way it is to follow (the furniture or a wall between) is given its own from where it stands (m). */
const OFF_WAY = 1;
/** Their day is brought on in steps this long when caught up a little each frame (game minutes). */
const CATCH_STEP = 5;
const NO_BEARING: Readonly<Record<string, number>> = {};

/** What a body is told each frame (the walker's yaw convention: 0 faces −z). */
export interface ResidentBody {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  /** While walking: the velocity (m/s) and facing. */
  readonly want: { readonly vx: number; readonly vz: number; readonly yaw: number } | null;
  /** While walking, and after (the place on its spot at the way's end): the way walked (x, z pairs), for a body left
   * behind to follow. */
  readonly way: readonly number[] | null;
  /** The activity at a spot: what the body does there, how it is held, where it stands and faces, and the top of
   * what it sits or lies on (world y). */
  readonly act: { readonly id: string; readonly posture: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly surface?: number; readonly work?: { readonly x: number; readonly y: number; readonly z: number } } | null;
  readonly look: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly bearing: Readonly<Record<string, number>>;
  /** In view: the body then catches up by walking, never by a jump. */
  readonly seen: boolean;
  readonly hold: 'hammer' | null;
  /** In the right hand whatever the body does (a hatchet, fighting beside the hero). */
  readonly carry?: string | null;
}

/** Whatever draws the people (render/people's PeopleBodies). */
export interface ResidentBodies {
  add(id: string, look: PersonLook): void;
  frame(dt: number, id: string, state: ResidentBody): void;
  remove(id: string): void;
  /** Where person `id`'s body stands now (world x, z, and its feet's y when known), if drawn. */
  where?(id: string): { readonly x: number; readonly y?: number; readonly z: number; readonly head?: number } | null;
  /**
   * Whether person `id` is drawn whole (or being made so): only then is all of what their body does worked out each
   * frame (their bearing, the pace of their walk); anyone else is told only where they stand (review P11).
   */
  whole?(id: string): boolean;
  /** Person `id` struck: pushed along (dx, dz), `k` how hard; they reel and catch themselves. */
  blowTo?(id: string, dx: number, dz: number, k?: number): void;
  /** Person `id` falls where they stand (knocked down, guarding the head; `dead`: limp). */
  fell?(id: string, dead: boolean): void;
  /** Person `id` gets up from where they fell. */
  rose?(id: string, secs?: number): void;
  /** The smith's tools laid on an anvil, standing at `spot` and working at `work`, before anyone takes them up. */
  anvil?(spot: { readonly x: number; readonly z: number }, work: { readonly x: number; readonly y: number; readonly z: number }): void;
  /** The smith's tongs laid on a forge's hearth's edge, standing at `spot` and working at `work`. */
  forge?(spot: { readonly x: number; readonly z: number }, work: { readonly x: number; readonly y: number; readonly z: number }): void;
}

/**
 * One out with the hero in a fight (sim/allies.ts): where their body is (world), which way it faces (the walker's yaw), at close
 * quarters with its foe (it stands and strikes), knocked down (it lies where it fell), and the foe it fights.
 */
export interface Fray {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly close: boolean;
  readonly down: boolean;
  readonly foe: { readonly x: number; readonly y: number; readonly z: number } | null;
}

export interface Hero {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export class Residents {
  private society: Society | null = null;
  private readonly shown = new Set<string>();
  private readonly greeted = new Map<string, number>();
  /** When (s of `clock`) the hero came within LOOK_NEAR of each person, while they stay there. */
  private readonly noticed = new Map<string, number>();
  /** Real seconds of play, for looks held a moment. */
  private clock = 0;
  /** Those taken up with the hero this frame (asking them, out with them): each given their own place round them. */
  private nearHero: string[] = [];
  /** The game minute each person near last weighed going up to the hero. */
  private readonly thought = new Map<string, number>();
  /** Each person's last way walked (residents' bodies follow it on after the walk is over, while behind). */
  private readonly walked = new Map<string, readonly number[]>();
  /** Where the day last had each person (a place's name: walking, where they walk to). */
  private readonly lastPlace = new Map<string, string>();

  /** Where each one out with the hero is in a fight (none: in none): their body goes there rather than beside the hero. */
  fray: ((id: string) => Fray | null) | null = null;

  constructor(
    private readonly seed: number,
    private readonly town: Town,
    private readonly inhabitants: readonly InhabitantDef[],
    private readonly world: SocietyWorld,
    private readonly bodies: ResidentBodies | null = null,
    /** Their society as saved (app/peopleSave.ts): they go on from there, not from a new day. */
    private saved: SocietySnapshot | null = null,
  ) {}

  /** The society at game minute `t` (laid out again when the clock went back). */
  at(t: number): Society {
    const s = this.dayLaidOut(t);
    s.advance(t);
    return s;
  }

  /** The society: as saved, or laid out from the day's start when there is none yet or the clock moved back. */
  private dayLaidOut(t: number): Society {
    const s = this.society;
    if (!s && this.saved) {
      // As saved: they go on from there (catchUp and at bring their day on to the clock).
      this.society = new Society(this.seed, this.town, this.inhabitants, this.world, this.saved.t, this.saved);
      this.saved = null;
      this.layTools(this.society);
      return this.society;
    }
    // (However far the clock went on, their day is brought on to it: what they know and feel is never thrown away.)
    if (s && t >= s.now - 1) return s;
    // From the day's start, when everyone is abed: what they do from there on is theirs alone.
    this.society = new Society(this.seed, this.town, this.inhabitants, this.world, Math.floor(t / DAY) * DAY);
    this.greeted.clear();
    this.layTools(this.society);
    return this.society;
  }

  /**
   * Their day brought on towards game minute `t` a few game minutes at a time, for no longer than `budget` ms of
   * `msNow` (the same day as `at(t)`: it happens at event times, however it is cut). True once it is there.
   */
  catchUp(t: number, budget: number, msNow: () => number): boolean {
    const s = this.dayLaidOut(t), end = msNow() + budget;
    while (s.now < t - 1 && msNow() < end) s.advance(Math.min(t, s.now + CATCH_STEP));
    return s.now >= t - 1;
  }

  /** Every body let go (the hero gone far off): their day stays as it was, to be brought on when they come near again. */
  hide(): void {
    if (this.bodies) for (const id of this.shown) this.bodies.remove(id);
    this.shown.clear();
    this.walked.clear();
    this.lastPlace.clear();
  }

  /**
   * Their society as plain data, to save: as it stands, or as it was saved if it was not taken up since. It shares the
   * living minds' records: pack it before the game goes on.
   */
  snapshot(): SocietySnapshot | null {
    return this.society?.snapshot({ share: true }) ?? this.saved;
  }

  /** The game minute their day stands at (null: not laid out yet). */
  get now(): number | null {
    return this.society?.now ?? this.saved?.t ?? null;
  }

  /**
   * One frame: the day kept to game minute `t`; the hero's coming noticed; each body told what to do. `rate` is game
   * minutes per real second (the sky's), for the pace of a walk as the body shows it.
   */
  update(dt: number, t: number, rate: number, hero: Hero): void {
    const s = this.at(t);
    this.clock += dt;
    // (Who is about the hero as of the last frame: gathered as the bodies are told what to do.)
    const about: string[] = [];
    // (Those with a home here, and those come from elsewhere: a town planned without a smithy has no smith.)
    for (const { def } of s.residents.values()) {
      const w = s.whereabouts(def.id, t);
      // (At the hero's side whatever walk their day still has them on: one asked along mid-stride across the square was
      // left walking it out, and then stood there, never coming after the hero.)
      if (ALONG.has(w.activity) || UP_TO_HERO.has(w.activity)) about.push(def.id);
      this.meet(s, def, w, t, hero);
      if (!this.bodies) continue;
      if (w.hidden) {
        if (this.shown.delete(def.id)) this.bodies.remove(def.id);
        continue;
      }
      if (!this.shown.has(def.id)) { this.shown.add(def.id); this.bodies.add(def.id, lookOf(def, deriveSeed(this.seed, 'person', def.id))); }
      // (One with the hero, or gone up to them, is where the hero is, drawn whole or not: never back at the spot their day left them.)
      const withHero = ALONG.has(w.activity) || UP_TO_HERO.has(w.activity) || (LEAVING.has(w.activity) && !w.walking);
      const b = !withHero && this.bodies.whole?.(def.id) === false ? this.standsNow(s, w, hero, def.id) : this.bodyNow(s, w, t, rate, hero, def.id);
      if (withHero) this.toldBody.set(def.id, { x: Math.round(b.x), z: Math.round(b.z), seen: b.seen, activity: w.activity, place: w.view.place, drawn: !!this.bodies.where?.(def.id) });
      this.bodies.frame(dt, def.id, b);
    }
    this.nearHero = about.sort();
  }

  /** Each person's controls (plan 2a): their mind steers here, as the hero's keys do theirs; the body takes only these. */
  private readonly controls = new Map<string, Controls>();

  /** The controls of person `id` (made on first use). */
  controlsOf(id: string): Controls {
    let c = this.controls.get(id);
    if (!c) this.controls.set(id, c = new Controls());
    return c;
  }

  /**
   * One out with the hero (plan 4c): their body keeps a couple of paces from them, on the side it is already on (each
   * follower a little round from the last), walking after them as they go and facing them when they stop.
   */
  private alongWithHero(s: Society, w: Whereabouts, t: number, hero: Hero, id: string): ResidentBody {
    // (Each of those about the hero has a place of their own round them: followers and those come to ask alike.)
    const at = this.bodies?.where?.(id) ?? w, i = Math.max(0, this.nearHero.indexOf(id));
    const away = yawTowards(hero.x - at.x, hero.z - at.z) + (i > 0 ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.7 : 0);
    const x = hero.x + Math.sin(away) * BESIDE, z = hero.z + Math.cos(away) * BESIDE;
    // Behind: walking or running after the hero (a body's own pull back onto its place is no quicker than a brisk
    // walk, and the hero runs), the further the quicker; caught up, standing facing them.
    const dx = x - at.x, dz = z - at.z, gap = Math.hypot(dx, dz), pace = Math.min(FOLLOW_TOP, gap * FOLLOW_GAIN);
    const want = gap > FOLLOW_SLACK ? { vx: (dx / gap) * pace, vz: (dz / gap) * pace, yaw: yawTowards(dx, dz) } : null;
    return { x, z, y: this.world.height(x, z), yaw: yawTowards(hero.x - x, hero.z - z), want, way: null, act: null, look: { x: hero.x, y: hero.y + 1.6, z: hero.z },
      // (Left far behind, round a house or held up: unseen, it is brought up beside the hero, not run after for ever.)
      seen: gap < FOLLOW_LOST, hold: null,
      bearing: s.community.expression(id, t).bearing as unknown as Record<string, number> };
  }

  /**
   * One out with the hero in a fight: the body runs after where they fight (the den's body), stands to it striking at close
   * quarters (the act 'fight': an axe in hand, blows over a stance), and lies where they were knocked down.
   */
  private inFray(s: Society, t: number, id: string, f: Fray): ResidentBody {
    const at = this.bodies?.where?.(id) ?? f;
    const dx = f.x - at.x, dz = f.z - at.z, gap = Math.hypot(dx, dz), pace = Math.min(FOLLOW_TOP, gap * FOLLOW_GAIN * 2);
    const want = !f.down && gap > FRAY_SLACK ? { vx: (dx / gap) * pace, vz: (dz / gap) * pace, yaw: yawTowards(dx, dz) } : null;
    const act = f.close && !f.down ? { id: 'fight', posture: 'stand', x: f.x, y: f.y, z: f.z, yaw: f.yaw } : null;
    return { x: f.x, y: f.y, z: f.z, yaw: f.yaw, want, way: null, act, look: f.foe ? { x: f.foe.x, y: f.foe.y + 1.5, z: f.foe.z } : null,
      seen: gap < FOLLOW_LOST, hold: null, carry: 'axe', bearing: s.community.expression(id, t).bearing as unknown as Record<string, number> };
  }

  /** The way home of each one leaving the hero, from where their body stood when they left. */
  private readonly goneFrom = new Map<string, readonly number[]>();

  /** One leaving the hero: from where their body is, walking off on their way home (none: no body to start from). */
  private leaving(s: Society, t: number, id: string): ResidentBody | null {
    const at = this.bodies?.where?.(id);
    if (!at) return null;
    let way = this.goneFrom.get(id);
    if (!way) { way = s.wayFrom(at.x, at.z, s.homePlaceOf(id)); this.goneFrom.set(id, way); }
    const p = alongWay(way, nearestAlong(way, at.x, at.z) + LEAVE_AHEAD), dx = p.x - at.x, dz = p.z - at.z, gap = Math.hypot(dx, dz);
    const want = gap > 0.3 ? { vx: (dx / gap) * LEAVE_PACE, vz: (dz / gap) * LEAVE_PACE, yaw: yawTowards(dx, dz) } : null;
    return { x: at.x, y: this.world.height(at.x, at.z), z: at.z, yaw: want?.yaw ?? 0, want, way: null, act: null, look: null, seen: true, hold: null,
      bearing: s.community.expression(id, t).bearing as unknown as Record<string, number> };
  }

  /** Where `id` stands now, and no more (one not drawn whole: a far figure, or nobody): their way kept up all the same. */
  private standsNow(s: Society, w: Whereabouts, hero: Hero, id: string): ResidentBody {
    const seen = Math.hypot(hero.x - w.x, hero.z - w.z) < SEEN;
    return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, want: null, way: this.wayFor(s, id, w), act: null, look: null, bearing: NO_BEARING, seen, hold: null };
  }

  /** What `id`'s body should do now. */
  bodyNow(s: Society, w: Whereabouts, t: number, rate: number, hero: Hero, id: string): ResidentBody {
    if (ALONG.has(w.activity)) {
      const f = this.fray?.(id);
      if (f) return this.inFray(s, t, id, f);
    }
    if (ALONG.has(w.activity) || UP_TO_HERO.has(w.activity)) return this.alongWithHero(s, w, t, hero, id);
    if (LEAVING.has(w.activity) && !w.walking) { const b = this.leaving(s, t, id); if (b) return b; }
    this.goneFrom.delete(id);
    const bearing = s.community.expression(id, t).bearing as unknown as Record<string, number>;
    const awake = w.activity !== 'sleep';
    const look = awake && this.looksAtHero(id, w, hero) ? { x: hero.x, y: hero.y + 1.6, z: hero.z } : null;
    let act: ResidentBody['act'] = null;
    const spot = /^spot:|^home:|^inn$/.test(w.view.place) ? s.placeOf(w.view.place) : null;
    // Their mind steers: along the way the day walks (at its pace: slower up and down steps), else stand.
    const c = this.controlsOf(id), stride = WALK_PER_MINUTE * rate;
    if (w.walking && w.way && w.along !== undefined) {
      const p = alongWay(w.way, w.along);
      c.steer(along(p.dx, p.dz, s.paceAt(w.way, w.along)));
    } else c.halt(w.yaw);
    // The body takes its controls, and nothing else, for where it goes.
    const go = c.move.forward !== 0 || c.move.strafe !== 0 ? wishOf(c.move, stride) : null;
    const want: ResidentBody['want'] = go && { ...go, yaw: w.yaw };
    if (w.walking && w.way && w.along !== undefined) {
      const left = Math.hypot(w.way[w.way.length - 2] - w.x, w.way[w.way.length - 1] - w.z);
      if (spot && left < ONTO_SPOT) act = actAt(w.act, spot);
    } else if (spot) {
      act = actAt(w.act, spot);
    } else if (w.activity === 'held') {
      // (Held by raiders: on their knees where they are kept, bound; src/render/captives.ts the stake and the fire.)
      act = { id: w.act, posture: w.posture, x: w.x, y: w.y, z: w.z, yaw: w.yaw };
    }
    // Seen: near enough the hero to be in view (a body this far off is never moved in one step while seen).
    const seen = Math.hypot(hero.x - w.x, hero.z - w.z) < SEEN;
    return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, want, way: this.wayFor(s, id, w), act, look, bearing, seen, hold: w.act === 'hammer' && !w.walking ? 'hammer' : null };
  }

  /**
   * The way for `id`'s body to follow: the one walked now, or once the walk is over the last one, to its end where the
   * place now is. The day may have put them somewhere else without a walk the body saw (a walk cut short, at its
   * start's end or its goal's; the clock put on): then the way from where they were to there. A body still behind
   * goes it (round the house to its door), not straight at the place through a wall. A body standing off that way
   * (the walk began where it was not, across the room behind a table) is given a way from where it stands.
   */
  private wayFor(s: Society, id: string, w: Whereabouts): readonly number[] | null {
    const last = this.lastPlace.get(id), place = w.view.place;
    this.lastPlace.set(id, place);
    if (w.walking) {
      if (w.way) this.walked.set(id, w.way);
      return w.way ?? null;
    }
    if (last !== undefined && last !== place) this.walked.set(id, s.wayBetween(last, place));
    let way = this.walked.get(id);
    if (!way || Math.hypot(way[way.length - 2] - w.x, way[way.length - 1] - w.z) >= WAY_END) { this.walked.delete(id); return null; }
    const at = this.bodies?.where?.(id);
    if (at && Math.hypot(at.x - w.x, at.z - w.z) > OFF_WAY) {
      const p = alongWay(way, nearestAlong(way, at.x, at.z));
      if (Math.hypot(p.x - at.x, p.z - at.z) > OFF_WAY) { way = s.wayFrom(at.x, at.z, place); this.walked.set(id, way); }
    }
    return way;
  }

  /**
   * Hammer and tongs lie on every anvil from the start, and tongs on every forge's edge (the body takes them up and
   * lays them down with its hands).
   */
  private layTools(s: Society): void {
    const b = this.bodies;
    if (!b) return;
    for (const t of s.things.find({})) {
      const offers = s.things.kindOf(t).offers;
      const lay = (activity: string, at?: (spot: { x: number; z: number }, work: { x: number; y: number; z: number }) => void) => {
        const i = offers.findIndex((o) => o.activity === activity);
        if (i < 0 || !at) return;
        const spot = s.placeOf(`spot:${t.id}|${i}|0`);
        if (spot.work) at({ x: spot.x, z: spot.z }, spot.work);
      };
      lay('hammer at the anvil', b.anvil?.bind(b));
      lay('work the bellows', b.forge?.bind(b));
    }
  }

  /**
   * Whether `id` looks at the hero now: one taken up with them all along; anyone else a look as the hero comes near,
   * held a moment, and now and then another while they stay near (seeded by who; not a stare at everyone passing).
   */
  private looksAtHero(id: string, w: Whereabouts, hero: Hero): boolean {
    if (Math.hypot(hero.x - w.x, hero.z - w.z) >= LOOK_NEAR) { this.noticed.delete(id); return false; }
    if (WITH_HERO.has(w.activity)) return true;
    let from = this.noticed.get(id);
    if (from === undefined) this.noticed.set(id, from = this.clock);
    const r = (k: string) => hashToFloat(deriveSeed(this.seed, 'look at the hero', id, k));
    const hold = LOOK_FOR[0] + (LOOK_FOR[1] - LOOK_FOR[0]) * r('hold'), every = LOOK_AGAIN[0] + (LOOK_AGAIN[1] - LOOK_AGAIN[0]) * r('again');
    return (this.clock - from) % every < hold;
  }

  /** The hero close by and seen: a stranger come by, which a person may answer with a greeting. */
  private meet(s: Society, def: InhabitantDef, w: Whereabouts, t: number, hero: Hero): void {
    const id = def.id, place = this.town.decision.id;
    if (w.activity === 'sleep') return;
    const far = Math.hypot(hero.x - w.x, hero.z - w.z);
    // Indoors, they hear the hero at the door: one who owes them thanks comes out to them, and one whose own is held comes out
    // to ask their help (and so may be asked along); nobody else is met.
    if (w.hidden) {
      if (far < THANK_FROM_INSIDE && Math.floor(t) !== this.thought.get(id)) {
        this.thought.set(id, Math.floor(t));
        const ask = far < AT_DOOR ? s.wouldComeOut(id, t) : null;
        if (ask) s.askHero(id, ask.who, ask.by, t);
        else if (s.wouldThankHero(id, t)) s.thankHero(id, t);
      }
      return;
    }
    // Someone in trouble who sees the hero near may come up and ask them for help (looked at once a game minute each).
    if (far < ASK_NEAR && Math.floor(t) !== this.thought.get(id)) {
      this.thought.set(id, Math.floor(t));
      const ask = s.wouldAskHero(id, t);
      if (ask) s.askHero(id, ask.who, ask.by, t);
      // One of the house of someone the hero freed: up to them, to thank them.
      else if (s.wouldThankHero(id, t)) s.thankHero(id, t);
    }
    if (far > GREET_NEAR) return;
    const last = this.greeted.get(id);
    if (last !== undefined && t - last < GREET_AGAIN) return;
    this.greeted.set(id, t);
    // Seen by whoever is about (they know a stranger came by), but answered only by the one come near, and by them
    // only with a reason: known and liked, or now and then a stranger to them (the outgoing sooner); else a look is all.
    const hid = `stranger:${id}:${Math.floor(t)}`;
    s.happen({ id: hid, atoms: [{ predicate: 'stranger_at', args: { who: 'hero', place } }], place }, { x: hero.x, y: hero.y, z: hero.z, loud: 6 }, t);
    const rel = s.community.relation(id, 'hero', t), known = !!rel && rel.familiarity > KNOWN;
    if (known && rel.liking < 0) return;
    const chance = known ? GREET_KNOWN + GREET_LIKED * Math.max(0, rel.liking) : GREET_STRANGER * (0.5 + s.community.traits(id).extraversion);
    if (hashToFloat(deriveSeed(this.seed, 'greet the hero', id, Math.floor(t))) < chance) s.answerSeen(id, hid, 'greeting', place, t);
  }

  /** The society as the last frame left it (null before the first). */
  get societyNow(): Society | null { return this.society; }

  /** Where person `id` stands as drawn (their feet), else where their day has them; null when out of sight. */
  /** For checks: what the body of one at the hero's side was last told (where, seen), their day's activity and place, and whether it is drawn whole. */
  readonly toldBody = new Map<string, { x: number; z: number; seen: boolean; activity: string; place: string; drawn: boolean }>();

  standing(id: string): { x: number; y: number; z: number; head?: number } | null {
    const s = this.society;
    if (!s || !s.residents.has(id)) return null;
    const w = s.whereabouts(id);
    if (w.hidden) return null;
    const b = this.bodies?.where?.(id);
    return b ? { x: b.x, y: b.y ?? w.y, z: b.z, ...(b.head !== undefined ? { head: b.head } : {}) } : { x: w.x, y: w.y, z: w.z };
  }

  /** Where person `id` is drawn (their feet), or null when their body is not drawn (out of sight, past the draw cap). */
  drawnAt(id: string): { x: number; y: number; z: number; head?: number } | null {
    if (!this.bodies) return this.standing(id);
    return this.bodies.where?.(id) ? this.standing(id) : null;
  }

  /** Each person drawn within `r` of (x, z) (their body's place), with whether they adventure. */
  drawnNear(x: number, z: number, r: number, each: (def: InhabitantDef, adventures: boolean) => void): void {
    const s = this.society, where = this.bodies?.where;
    if (!s || !where) return;
    for (const id of this.shown) {
      const b = where.call(this.bodies, id), p = s.residents.get(id);
      if (!b || !p || Math.hypot(b.x - x, b.z - z) > r) continue;
      each(p.def, s.calling(id) !== undefined);
    }
  }

  /** For the hud, the `near` people nearest `at`: what they do, where (as the last frame's update left their day: it is not moved on here). */
  doings(at: { x: number; z: number }, near = 6): string {
    const s = this.society;
    if (!s) return '';
    const far = (id: string) => { const w = s.whereabouts(id); return Math.hypot(w.x - at.x, w.z - at.z); };
    return [...s.residents.values()].map((r) => r.def).sort((a, b) => far(a.id) - far(b.id)).slice(0, near).map((d) => { const w = s.whereabouts(d.id); return `${d.name}: ${w.activity}${w.walking ? ' (walking)' : ''} · ${w.act}`; }).join(' · ');
  }
}

/** The body's act at a spot. */
function actAt(id: string, spot: Spot): NonNullable<ResidentBody['act']> {
  return { id, posture: spot.posture, x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, ...(spot.surface !== undefined ? { surface: spot.surface } : {}), ...(spot.work ? { work: spot.work } : {}) };
}
