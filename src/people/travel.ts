/**
 * People travel (plan 3e, A5): who goes from one settlement to another, when, and how long it takes them on foot
 * along the roads (world/travelNet.ts). The carter drives his round; folk from the villages and farms go to the town's
 * market now and then; a town's dealer goes out to the villages. Each trip is ground truth, laid out once from the seed
 * like everything else (A2): the same trips in every game of one world, whoever watches. Nothing is placed for the
 * player.
 *
 * A traveller is away from home from setting out until back: gone down the road past the edge of the settlement,
 * walking by day and lying up by night; at the other end they stay a while at its inn, and leave again. What they know
 * goes with them in their own memory (@futuremagic/mind's `carried` and `arrive`): word of anything reaches another
 * settlement only with someone who goes there, as late as they come, and as they tell it there. Pure.
 */
import { hashToFloat, deriveSeed } from '@futuremagic/core';
import type { CarriedWord } from '@futuremagic/mind';
import type { InhabitantDef } from '../setting/contract';
import type { TravelNet } from '../world/travelNet';

const DAY = 1440;
/** Metres walked in a game minute (society.ts's WALK_PER_MINUTE: a body's walk, as one sees it). */
const PACE = 1.3 * 2.5;
/** On the road only by day: from five in the morning to eight at night; the night is spent by the road. */
const ROAD_FROM = 5 * 60, ROAD_TO = 20 * 60;
/** Arriving after this hour, one stays the night and goes back next morning. */
const STAY_THE_NIGHT = 15 * 60, SET_OFF_AGAIN = 6 * 60;
/** How many days of trips are kept laid out ahead at most (they are laid out as far as asked). */
const LOOKED_AHEAD = 2;

/** One journey there and back: setting out, arriving, leaving again, home (game minutes). */
export interface Trip {
  readonly id: string;
  readonly who: string;
  /** The settlement they live in, and the one they go to (layout ids). */
  readonly home: string;
  readonly to: string;
  readonly leave: number;
  readonly arrive: number;
  readonly depart: number;
  readonly back: number;
}

/** Why someone takes to the road, and how. */
interface Calling {
  /** The chance, each morning they are home and rested, that they set out. */
  readonly chance: number;
  /** The hour they set out. */
  readonly hour: number;
  /** Whole days at home after coming back before they go again. */
  readonly rest: number;
  /** How long they stay when they arrive by day (minutes). */
  readonly stay: number;
  /** Where they may go, from the settlements joined to home (nearest first). */
  whither(home: string, joined: readonly string[], sizes: ReadonlyMap<string, number>): string[];
}

/** The largest settlement of those given (the market town). */
const largest = (ids: readonly string[], sizes: ReadonlyMap<string, number>) => [...ids].sort((a, b) => (sizes.get(b) ?? 0) - (sizes.get(a) ?? 0) || (a < b ? -1 : 1))[0];

const CALLINGS: Readonly<Record<string, Calling>> = {
  /** The carter's round: most working mornings, to each place the roads reach, the nearer the more often. */
  carter: { chance: 0.75, hour: 5, rest: 0, stay: 120, whither: (_h, joined) => [...joined] },
  /** Village and farm folk to the town's market now and then. */
  market: { chance: 0.12, hour: 5.5, rest: 3, stay: 240, whither: (_h, joined, sizes) => { const t = largest(joined, sizes); return t ? [t] : []; } },
  /** The town's dealer out to the villages, buying and selling. */
  dealer: { chance: 0.1, hour: 6, rest: 4, stay: 300, whither: (home, joined, sizes) => joined.filter((s) => (sizes.get(s) ?? 0) >= 30 && s !== home) },
};

/** Who of a settlement's people take to the road, and why: the carter, the dealer, and some of the outlying folk. */
function callingsOf(seed: number, people: readonly InhabitantDef[], biggest: boolean): [InhabitantDef, string][] {
  const out: [InhabitantDef, string][] = [];
  for (const d of people) {
    if (d.day === 'carter') out.push([d, 'carter']);
    else if (biggest && d.day === 'merchant') out.push([d, 'dealer']);
  }
  if (!biggest) {
    // Two of a village, one of a farm: grown people who work the land or keep a shop, by the seed.
    const fit = people.filter((d) => !d.tags.includes('child') && ['farmer', 'herder', 'craft', 'household', 'alewife'].includes(d.day))
      .map((d) => [hashToFloat(deriveSeed(seed, 'market-goer', d.id)), d] as const).sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1));
    out.push(...fit.slice(0, people.length >= 30 ? 2 : 1).map(([, d]) => [d, 'market'] as [InhabitantDef, string]));
  }
  return out;
}

/** Minutes on foot from `t`, by day only: when the walk ends. */
function onFoot(t: number, minutes: number): number {
  let left = minutes;
  for (;;) {
    const day = Math.floor(t / DAY) * DAY, from = day + ROAD_FROM, to = day + ROAD_TO;
    if (t < from) t = from;
    if (t >= to) { t = day + DAY + ROAD_FROM; continue; }
    const can = to - t;
    if (left <= can) return t + left;
    left -= can;
    t = day + DAY + ROAD_FROM;
  }
}

interface Laid {
  readonly def: InhabitantDef;
  readonly home: string;
  readonly calling: Calling;
  readonly trips: Trip[];
  /** Days laid out so far, and when they are next free to go. */
  days: number;
  free: number;
}

/**
 * Everyone's trips in a land (plan 3e): who travels, and their journeys, laid out from the seed as far as asked.
 * `people`: each settlement's people (castOf), by its layout id.
 */
export class Journeys {
  private readonly laid: Laid[] = [];
  private readonly byWho = new Map<string, Laid>();
  private readonly sizes: Map<string, number>;

  constructor(private readonly seed: number, readonly net: TravelNet, people: ReadonlyMap<string, readonly InhabitantDef[]>) {
    this.sizes = new Map([...people].map(([id, p]) => [id, p.length]));
    const biggest = largest([...people.keys()], this.sizes);
    for (const [town, folk] of [...people].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (!net.settlements.includes(town)) continue;
      for (const [def, why] of callingsOf(seed, folk, town === biggest)) {
        const l: Laid = { def, home: town, calling: CALLINGS[why], trips: [], days: 0, free: 0 };
        this.laid.push(l);
        this.byWho.set(def.id, l);
      }
    }
  }

  /** Everyone who may come to `town` from elsewhere (their own people's defs): they stay at its inn while there. */
  visitors(town: string): InhabitantDef[] {
    return this.laid.filter((l) => l.home !== town && this.whereTo(l).includes(town)).map((l) => l.def);
  }

  /** Does `who` ever take to the road? */
  travels(who: string): boolean { return this.byWho.has(who); }

  /** The trips that touch `town` (its people's, or others' to it) with any of their times in (t0, t1]. */
  tripsAt(town: string, t0: number, t1: number): Trip[] {
    const out: Trip[] = [];
    for (const l of this.laid) {
      if (l.home !== town && !this.whereTo(l).includes(town)) continue;
      this.layOut(l, t1);
      for (const trip of l.trips) {
        if (trip.home !== town && trip.to !== town) continue;
        if (trip.back <= t0 || trip.leave > t1) continue;
        out.push(trip);
      }
    }
    return out;
  }

  /** The trip `who` is on at `t` (setting out at or before it, not yet home), or null. */
  onTrip(who: string, t: number): Trip | null {
    const l = this.byWho.get(who);
    if (!l) return null;
    this.layOut(l, t);
    for (let i = l.trips.length - 1; i >= 0; i--) {
      const trip = l.trips[i];
      if (trip.leave <= t && t < trip.back) return trip;
      if (trip.back <= t) break;
    }
    return null;
  }

  private whereTo(l: Laid): string[] {
    return l.calling.whither(l.home, this.net.joined(l.home), this.sizes);
  }

  /** `l`'s trips laid out to cover game minute `t` (and a little beyond). */
  private layOut(l: Laid, t: number): void {
    const until = Math.floor(t / DAY) + LOOKED_AHEAD;
    const where = this.whereTo(l);
    if (!where.length) { l.days = Math.max(l.days, until); return; }
    for (; l.days <= until; l.days++) {
      const d = l.days, c = l.calling;
      const leave = d * DAY + Math.round(c.hour * 60 + 20 * hashToFloat(deriveSeed(this.seed, 'set-out', l.def.id, d)));
      if (leave < l.free || hashToFloat(deriveSeed(this.seed, 'go', l.def.id, d)) >= c.chance) continue;
      // Where to: the nearer the likelier (a day's walk counts as one more place further).
      const w = where.map((s) => 1 / (1 + this.net.distance(l.home, s) / 3000));
      let r = hashToFloat(deriveSeed(this.seed, 'whither', l.def.id, d)) * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < where.length - 1 && r >= w[i]) r -= w[i++];
      const to = where[i], walk = this.net.distance(l.home, to) / PACE;
      if (!Number.isFinite(walk)) continue;
      const arrive = Math.ceil(onFoot(leave, walk));
      const late = arrive - Math.floor(arrive / DAY) * DAY >= STAY_THE_NIGHT;
      const depart = late ? (Math.floor(arrive / DAY) + 1) * DAY + SET_OFF_AGAIN : arrive + c.stay;
      const back = Math.ceil(onFoot(depart, walk));
      l.trips.push({ id: `trip:${l.def.id}:${d}`, who: l.def.id, home: l.home, to, leave, arrive, depart, back });
      l.free = (Math.floor(back / DAY) + 1 + c.rest) * DAY;
    }
  }
}

/** What the people's day (society.ts) is told of the roads: the trips, who may come, and the word travellers carry. */
export interface TravelWorld {
  tripsAt(town: string, t0: number, t1: number): readonly Trip[];
  onTrip(who: string, t: number): Trip | null;
  visitors(town: string): readonly InhabitantDef[];
  /** Where the road from `town` towards `toward` leaves its ground. */
  exit(town: string, toward: string): { readonly x: number; readonly z: number } | null;
  /**
   * What a traveller took with them, as settlement `town` keeps it (`Society.word(key)`), its day brought on to `at`
   * first if it is behind; null when that settlement's people are not to be had.
   */
  word(town: string, key: string, at: number): CarriedWord | null;
}

/** A trip's word, as kept where it was set down: `out` as they left home, `back` as they left the other place. */
export const wordKey = (trip: Trip, leg: 'out' | 'back') => `${trip.id}:${leg}`;

/**
 * The travel world of `journeys`, each settlement's day had from `societyOf(town, at)`: made and brought on to `at` if
 * need be (null: not to be had). One being brought on already is only read.
 */
export function travelWorld(
  journeys: Journeys,
  societyOf: (town: string, at: number) => { readonly now: number; readonly advancingNow: boolean; advance(t: number): void; word(key: string): CarriedWord | null } | null,
): TravelWorld {
  return {
    tripsAt: (town, t0, t1) => journeys.tripsAt(town, t0, t1),
    onTrip: (who, t) => journeys.onTrip(who, t),
    visitors: (town) => journeys.visitors(town),
    exit: (town, toward) => journeys.net.exit(town, toward),
    word: (town, key, at) => {
      const s = societyOf(town, at);
      if (!s) return null;
      if (s.now < at && !s.advancingNow) s.advance(at);
      return s.word(key);
    },
  };
}
