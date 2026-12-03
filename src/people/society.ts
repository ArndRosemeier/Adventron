/**
 * The land's people as one simulation (plan phase 2): their minds (@futuremagic/mind: what they saw, heard and were
 * told, whom they know and how they feel), their days (@futuremagic/aims: needs weighed against what the things they
 * know of offer, habits, reactions), the things they use (@futuremagic/things), and their walks along the streets.
 *
 * This is the ground truth of where each person is and what they do, in game minutes, whether anyone watches or not:
 * the body near the hero (app/residents.ts) only shows it. Everything happens at event times, never at call times,
 * so advancing every frame, once an hour or across a save ends the same (plan 2g, the follow test). Pure.
 */
import { People, Person, type Beliefs, type Concern, type DoStep, type Doing, type Opportunity, type View, type World } from '@futuremagic/aims';
import { Community, type CarriedWord, type CommunitySnapshot, type Happening, type Telling } from '@futuremagic/mind';
import { Things, begin, chances, finish, offerSpots, sightOf, spotIndex, tagsMatch, tagsNamed, type Chance, type Thing, type ThingsSnapshot, type User } from '@futuremagic/things';
import { deriveSeed, hashString, hashToFloat } from '@futuremagic/core';
import { buildingEntrance, roomPath, type InteriorPlan, type TownBuilding } from '@futuremagic/settlement';
import type { InhabitantDef, WareDef } from '../setting/contract';
import type { Town } from '../world/town';
import type { Furnished } from '../world/furnish';
import { householdOf, squareOf, stallsOf, toLocalOf, toWorldOf } from '../world/furnish';
import { dayOf, dealStalls, wareOf, waresOut } from './stalls';
import { homeBuilding } from '../world/places';
import { TownWays, alongWay, crosses, pointToSeg, wayLength } from '../world/townWays';
import { ACTIVITIES, DAYS, NEEDS, OFFERED, REACTIONS, kept, type Act } from './day';
import { FOE_THREAT, MISTAKEN_FOR, PEOPLE_SCHEMA, TRAVELS } from './schema';
import { GOALS, GOAL_DOMAIN, KEY, careFor, concernsOf, type Troubled } from './goals';
import { perceivers, type SenseWorld, type Source } from './senses';
import { Troubles, type TroubleWorld, type TroublesSnapshot } from './troubles';
import { wordKey, type TravelWorld, type Trip } from './travel';
import { campsTalkedOf, knowsCamp } from './lore';
import { RAID_PAST, RAID_REACH, raidsBetween, takenBy, type Raid } from './raids';
import { CALLING_AT, MENDING, REACH, chooseOuting, givesItUp, outing, roomFor, settled, takesItUp, type Calling, type CallingSnapshot, type Nature, type Outing, type Retired } from './calling';
import type { Wild } from '../world/wilds';
import { PARTY_MOST, fallOut, throwsIn, type Leaving, type Party } from './party';

/** Real seconds in a game minute: the game's day is an hour long (settings' day length), so 2.5 s. */
export const SECONDS_PER_GAME_MINUTE = 2.5;
/**
 * An ordinary walk (1.3 m/s, as the body walks it), metres a game minute. Someone followed through the streets walks
 * at the pace one sees, so a walk across town takes its share of the day; a person's bearing makes it brisker or slower.
 */
export const WALK_PER_MINUTE = 1.3 * SECONDS_PER_GAME_MINUTE;
/**
 * Up or down steps one goes no faster than this (m/s of rise): a stair's pace, the walk slowed to it there (so a
 * flight to a door takes its time, a step to a stride). Ways are measured for it every PACE_STEP metres.
 */
const STAIR_RISE = 0.5, PACE_STEP = 0.25;
/** Where someone walks, the land's height is taken between the corners of a grid of this (m; `gridHeight`). */
const GROUND_CELL = 1;
/** A walk to or from a yard nearer than this (m) is reckoned by its way (`walk`). */
const YARD_NEAR = 30;
/** A walker's pace is taken over this far either side (m): about a stride. */
const PACE_STRIDE = 0.5;
/** Ways' paces worked out (`Society.paceOf`), by world and way. */
const PACES = new WeakMap<SocietyWorld, Map<string, Float64Array>>();
/** How much of a bench one sitter takes (m). */
const SITTER = 0.6;
/** Two people's places indoors at least this far apart (m): nearer is one seat, one spot. */
const APART = 0.45;
/** Where one sits or lies on a thing: its lowest surface (a settle's seat, not the top of its high back), else its top. */
const seatTop = (k: { readonly size: { readonly h: number } | null; readonly surfaces: readonly { readonly height: number }[] }): number =>
  k.surfaces.length ? Math.min(...k.surfaces.map((x) => x.height)) : k.size?.h ?? 0;
/** Rain is looked at on this grid of game minutes, and counts from this much. */
const RAIN_STEP = 10, RAINING = 0.25;
/**
 * Game minutes someone spoken to by the hero keeps answering after the last word, and the most a talk holds them if
 * nothing ends it (a game saved mid-talk is loaded without it).
 */
const TALK_STAYS = 3, TALK_MOST = 60;
/** How far ahead a shower's end is looked for (minutes). */
const RAIN_AHEAD = 8 * 60;

/** A place on the land a person can be at: where they stand and face (the walker's yaw), and in which building. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Facing, as the walker's yaw (0 faces −z). */
  readonly yaw: number;
  readonly posture: 'stand' | 'sit' | 'lie' | 'kneel';
  /** Sitting or lying on a thing: the height of its top (world y; the seat, the bed), where `y` is the floor. */
  readonly surface?: number;
  /** Standing at a thing: the middle of its top (world), where the hands work (an anvil's face, a bench). */
  readonly work?: { readonly x: number; readonly y: number; readonly z: number };
  /** Inside this open building (its id), or inside a closed one (out of sight: `hidden`). */
  readonly inside?: number;
  /** In the yard of this open building (its id): ways to it go round the house. */
  readonly yard?: number;
  /** At the door of this shut building (its id): ways to it come up to its front, from before it, never at its back. */
  readonly door?: number;
  readonly hidden?: boolean;
}

/** A talk two people had (`Community.meet`): when, where, and what was told (each piece as its hearer took it). */
export interface Exchange {
  readonly a: string;
  readonly b: string;
  readonly t: number;
  readonly place: string;
  readonly told: readonly Telling[];
}

/** Where a person is at a time, and what their body is doing. */
export interface Whereabouts {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly walking: boolean;
  /** The way they walk (flat x, z pairs) and how far along it (m), while walking. */
  readonly way?: readonly number[];
  readonly along?: number;
  /** What the body does once there (and there it is, unless walking). */
  readonly act: Act;
  readonly posture: Spot['posture'];
  /** Inside a building one cannot see into. */
  readonly hidden: boolean;
  readonly activity: string;
  readonly view: View;
}

/** What the world tells the people's simulation, all pure functions of place and time. */
export interface SocietyWorld {
  /** Rain over (x, z) at game minute `t`, 0..1. */
  rain(x: number, z: number, t: number): number;
  /** Daylight 0..1 at game minute `t`. */
  light(t: number): number;
  /** The ground's height (yards, streets). */
  height(x: number, z: number): number;
  /**
   * Where one goes oneself for something a house runs short of (`woods`, `village`), nearest (x, z): world x, z, or
   * null if nowhere. Missing: nowhere.
   */
  whereFrom?(from: string, x: number, z: number): { x: number; z: number } | null;
  /** The roads to the other settlements and who travels them (plan 3e, people/travel.ts). Missing: nobody comes or goes. */
  travel?: TravelWorld;
  /** The camps within `reach` m of (x, z), nearest first (plan 4b, world/wilds.ts). Missing: none, nobody adventures. */
  camps?(x: number, z: number, reach: number): Wild[];
}

export interface SocietySnapshot {
  readonly t: number;
  readonly community: CommunitySnapshot;
  readonly people: Record<string, unknown>;
  readonly things: ThingsSnapshot;
  /** Who took on work they were not born to (plan 3b: hands wanted), and the calls for hands not yet pinned up. */
  readonly hires?: Record<string, readonly string[]>;
  readonly troubles?: TroublesSnapshot;
  /** Who is held where by whom (ground truth), and whether anyone was ever taken (src/people/goals.ts). */
  readonly goals?: { readonly held: Readonly<Record<string, Captive>>; readonly troubled: boolean; readonly minded?: readonly string[]; readonly repaid?: readonly string[] };
  /** What travellers took with them from here, by trip and leg (`wordKey`), for the settlement they go to (plan 3e). */
  readonly word?: Readonly<Record<string, CarriedWord>>;
  /** Who adventures, who gave it up, and where they go out to (plan 4b). */
  readonly calling?: CallingSnapshot;
  /** They know the land about them (src/people/lore.ts); missing in a game saved before they did. */
  readonly lore?: boolean;
}

/** Someone taken and held: by what kind of foe, where (a place: `at:x,z`), since when. */
export interface Captive {
  readonly by: string;
  readonly place: string;
  readonly since: number;
  /** When they would get away by themselves, if nobody frees them first (src/people/raids.ts); none: held till freed. */
  readonly free?: number;
  /** The middle of where they are held (a camp's), when it is not just behind them as seen from the town. */
  readonly midst?: { readonly x: number; readonly z: number };
}

/**
 * A house that stays shut (plan 3c: everyone's home but the open smithy and inn): its household goes in at its door and
 * is out of sight there (asleep, at table, at work in a shut workshop); its room and yard are names only.
 */
interface ShutHome {
  readonly building: TownBuilding;
  readonly room: string;
  readonly yard: string;
  readonly household: string;
  readonly shut: true;
}

/**
 * Where someone from another settlement is when not here (plan 3e): down the road towards home, out of sight. They
 * come in along it to stay at the inn a while, and go back out along it.
 */
interface Away {
  /** Their road (`road:<their settlement>`), as a place. */
  readonly road: string;
  readonly room: string;
  readonly yard: string;
  readonly household: string;
  readonly shut: true;
}

interface Resident {
  readonly def: InhabitantDef;
  readonly home: Furnished | ShutHome | Away;
  readonly user: Omit<User, 'x' | 'z' | 'needs'>;
}

/** How many strips of the fields a farming house holds at most (`dealStrips`). */
const STRIPS = 3;

/** How many chances of each kind in each room one weighs (`few`). */
const CHANCES_EACH = 4;

/** How many of the last talks are kept for the game to show (`exchangesSince`). */
const EXCHANGES_KEPT = 64;
/** How many of those nearest one talks with over a meal, a rest or a mug (`meetAt`). */
const TALK_WITH = 3;

/** Half sizes of what stands in the market's way (m, along and across its frame; @futuremagic/settlement's solid boxes). */
const ROUNDED: Readonly<Record<string, readonly [number, number]>> = { well: [0.85, 0.85], stall: [0.5, 1.25], fishstall: [0.5, 1.25] };

/** How often those staying at the inn from elsewhere fall to talking with whoever sits near (game minutes). */
const VISIT_TALK = 30;
/** How long what a traveller carried is kept for the settlement they go to (game minutes): longer than any trip. */
const WORD_KEPT = 20 * 1440;
const DAY = 1440;
/** Those out with the hero go home at this minute of the day (21:30). */
const HOME_AT = 21 * 60 + 30;
/** The fallen hero comes to this far inside the doorway of the house that took them in (m). */
const NURSED_IN = 2.2;
/** Those taken are held this far short of their takers' camp's middle (m), on the side they came from. */
const HELD_SHORT = 4;
/** Past the houses, the fields round a town its ways are searched over (m); further out, ways go straight. */
const TOWN_FIELDS = 150;
/** How far round the camp's middle from straight towards the town one held may kneel (rad, all told). */
const HELD_ROUND = 1.6;
/** Searching a place, one held within this of it (m) is found. */
const SEARCHED = 30;
/** One freed is looked for on their way home this long at most (game minutes). */
const HOMEWARD = 4 * 60;
/** One got free is news to whoever sees them about for this long after (game minutes). */
const SEEN_FREE = 2 * DAY;
/** Once someone asked the hero for help with one taken, nobody else asks about them for this long (game minutes). */
const ASKED_LATELY = 3 * 60;
/** Activities at the hero's side (or just leaving it): never hidden indoors, whatever room they began in. */
const OUT_WITH_HERO: ReadonlySet<string> = new Set(['thank_hero', 'ask_hero', 'follow', 'won_beside', 'freed_beside', 'leave_hurt', 'leave_home', 'leave_night']);
/** Of a settlement's people neither of the house nor close to them, the share who heard of a raid of the days before. */
const WORD_GOT_ROUND = 0.4;
/** A house repays the hero who freed one of theirs with this many coins, and up to `REWARD_MORE` more. */
const REWARD_FROM = 20, REWARD_MORE = 25;
/** Whoever brought the hero in is home with them this long (game minutes; the hero comes to half an hour in). */
const NURSE_FOR = 75;

const SPOT = /^spot:(.+)\|(\d+)\|(\d+)$/;
const AT = /^at:(-?[\d.]+),(-?[\d.]+)$/;
const placeOfChance = (c: { thing: string; offer: number; spot: number }) => `spot:${c.thing}|${c.offer}|${c.spot}`;

export class Society implements World {
  readonly community: Community;
  readonly people: People;
  readonly things: Things;
  readonly residents: ReadonlyMap<string, Resident>;
  readonly ways: TownWays;
  private readonly places = new Map<string, Spot>();
  /** The town's own places, things everyone in it knows (the market, the well): by id. */
  private readonly square: readonly string[];
  /** The stall each keeps (the thing's id), by keeper (people/stalls.ts). */
  private readonly stalls = new Map<string, string>();
  /** Things lost and found, and the notices on the inn's board (none: the setting has no notices). */
  private readonly troubles: Troubles | null;
  /** The tags and households each has taken on (hired as one of a house's hands), by person. */
  private readonly hires = new Map<string, string[]>();
  private readonly walks = new Map<string, number[]>();
  /** Rain spans told to everyone, by their start (minutes). */
  private told = new Set<number>();
  /** Happenings of the sky already recorded. */
  private seen = new Set<string>();
  private time: number;
  /** How the people's goals are carried out (aims' World). */
  readonly domain = GOAL_DOMAIN;
  /** Who is held where (ground truth: their takers keep them there until freed). */
  private readonly captives = new Map<string, Captive>();
  /** Was anyone ever taken here? Until then nobody's troubles of that kind are read (the day costs nothing more). */
  private troubled = false;
  /** Who has something on their mind besides (a wrong done them, a store running short, an order to bring). */
  private readonly minded = new Set<string>();
  /** Who adventures (plan 4b), who gave it up, and where each means to go out today. */
  private readonly adventurers = new Map<string, Calling>();
  private readonly retired = new Map<string, Retired>();
  private readonly outings = new Map<string, Outing>();
  /** Who goes out together (plan 4c), by party id. */
  private readonly parties = new Map<string, Party>();
  /** Who has gone along with the hero (plan 4c): with them until they part. */
  private readonly withHero = new Set<string>();
  /** When each was last hurt out with the hero (game minute): they will not come along again till mended (MENDING). Not saved: a day's caution. */
  private readonly hurtWithHero = new Map<string, number>();
  /** Who asked the hero for help about whom (`id/who`: once each), and whom each is asking about now. */
  private readonly askedHero = new Set<string>();
  private readonly askingHero = new Map<string, { readonly who: string; readonly by: string }>();
  /** Who went up to the hero to thank them for one freed (once each; not saved: what is owed is, `repaid`). */
  private readonly thankedHero = new Set<string>();
  /** Those freed lately (game minute), on their way home from where they were held (not saved: a few hours' walk). */
  private readonly homeward = new Map<string, number>();
  /**
   * Those lately got free (from their takers, by the hero or by themselves): the happening of it, and until when being
   * seen about again tells whoever sees them (`seenFree`). (Not saved: after a load, the word goes round by talk alone.)
   */
  /** When the hero was last asked for help with each one taken (by anyone of here). */
  private readonly heroAskedAbout = new Map<string, number>();
  private readonly freedLately = new Map<string, { readonly hid: string; readonly until: number }>();
  /** The houses that have thanked the hero with coin for freeing one of theirs (`household/whom`). */
  private readonly repaid = new Set<string>();
  /** Who is by the hero they brought in, where, and until when (not saved: an hour's care). */
  private readonly nursing = new Map<string, { readonly place: string; readonly until: number }>();

  constructor(
    readonly seed: number, readonly town: Town, readonly inhabitants: readonly InhabitantDef[], readonly world: SocietyWorld,
    start: number, saved?: SocietySnapshot,
  ) {
    const f = town.furnished();
    // Its own copy of the town's things: what people do changes them (a spot held, the forge lit).
    this.things = new Things(f.things.catalogue, saved?.things ?? f.things.snapshot());
    // (A game saved before the town's own places were things: they are laid as the town has them.)
    // (Or before shut houses' yards were: theirs are laid too, and their households know them from then on.)
    const fresh = new Set<string>();
    if (saved) {
      const had = this.things.areas();
      for (const a of f.things.areas()) if (!had.some((x) => x.id === a.id)) { this.things.addArea(structuredClone(a)); fresh.add(a.id); }
      for (const t of [...f.things.find({ tags: 'ground' }), ...[...fresh].flatMap((a) => f.things.find({ area: a }))]) if (!this.things.has(t.id)) this.things.add(structuredClone(t));
      // (Or before a room was laid out anew, its tables moved for a way behind the benches: the furniture stands where
      // the town lays it now, which is what one walks round, with what stands on it.)
      for (const h of f.open.values()) {
        for (const t of this.things.find({ area: h.room })) {
          const k = this.things.kindOf(t);
          if (t.on !== undefined || !k.size || k.solid === false || k.place?.stand === 'hang' || !f.things.has(t.id)) continue;
          const now = f.things.get(t.id);
          if (now.x !== t.x || now.z !== t.z || now.yaw !== t.yaw) this.things.move(t.id, { x: now.x, z: now.z, yaw: now.yaw });
        }
      }
    }
    this.square = this.things.find({ area: squareOf(town.decision.id) }).map((t) => t.id);
    this.ways = new TownWays(town.plan, { wading: town.ground.wading.bind(town.ground), ways: town.crossingWays() });
    const residents = new Map<string, Resident>();
    for (const d of inhabitants) {
      const b = d.home.town === town.decision.id ? homeBuilding(town.plan, d.home) : undefined;
      if (!b) continue;
      const room = `${b.kind}:${town.decision.id}#${b.id}`;
      const home: Furnished | ShutHome = f.open.get(b.id) ?? { building: b, room, yard: `${room}:yard`, household: householdOf(town.decision.id, b), shut: true };
      residents.set(d.id, { def: d, home, user: { id: d.id, tags: d.tags, groups: [home.household] } });
    }
    // Those from other settlements who come here now and then (the carter, folk to market): down their road when not.
    for (const d of world.travel?.visitors(town.decision.id) ?? []) {
      const road = `road:${d.home.town}`;
      residents.set(d.id, { def: d, home: { road, room: road, yard: `${road}:yard`, household: `visitor:${d.id}`, shut: true }, user: { id: d.id, tags: d.tags, groups: [`visitor:${d.id}`] } });
      this.visitors.add(d.id);
    }
    this.residents = residents;
    this.community = new Community({ seed: deriveSeed(seed, 'minds'), schema: PEOPLE_SCHEMA, confusables: MISTAKEN_FOR as Record<string, string[]> }, saved?.community);
    this.time = saved?.t ?? start;
    const known = new Set(residents.keys());
    // (A visitor new since the game was saved: their mind here begins now.)
    if (saved) for (const id of this.visitors) if (!this.community.has(id)) this.community.addPerson({ id, traits: residents.get(id)!.def.traits }, saved.t);
    if (!saved) {
      for (const r of residents.values()) {
        this.community.addPerson({ id: r.def.id, traits: r.def.traits, haunts: [r.home.room, r.home.yard], acquaintances: r.def.knows.filter((k) => known.has(k.other)).map((k) => ({ ...k, ties: [...k.ties] })) }, start);
      }
      // Each has their own bed: the first the household's big one, the next the narrow one, and so on.
      for (const h of new Set([...residents.values()].map((r) => r.home))) {
        const beds = this.things.find({ area: h.room }).filter((t) => this.things.is(t, 'bed')).sort((a, b) => this.things.kindOf(b).size!.w - this.things.kindOf(a).size!.w || (a.id < b.id ? -1 : 1));
        [...residents.values()].filter((r) => r.home === h).forEach((r, i) => { if (beds[i]) beds[i].owner = r.def.id; });
      }
      // Everyone in town knows the taproom of its inn and what stands in it, from going there.
      for (const h of this.town.furnished().open.values()) {
        if (h.building.kind !== 'inn') continue;
        // (Its furniture and fittings, not every mug and pipe on its tables: a big taproom's clutter crowded out all else they knew.)
        const id = `inn:${h.room}`, atoms = this.things.find({ area: h.room }).filter((t) => t.on === undefined).flatMap((t) => sightOf(this.things, t.id));
        this.community.record({ id, time: start, atoms, kind: 'home', place: h.room, salience: 0.05 });
        for (const r of residents.values()) this.community.witness(r.def.id, id, { sense: 'sight', time: start });
      }
      // Each knows their own house and what stands in it, from living there (a shut house: its yard).
      this.dealStrips();
      this.knowHomes(start);
    } else if (fresh.size) { this.dealStrips(); this.knowHomes(this.time, true); }
    this.keepStalls();
    // What they know of the land about them: where foes keep (a game saved before they knew it learns it now).
    if (!saved?.lore) this.knowTheLand(this.time);
    this.people = new People([...residents.values()].map((r) => new Person({
      id: r.def.id, home: this.homePlace(r), needs: NEEDS, activities: ACTIVITIES, habits: kept(DAYS[r.def.day] ?? {}, r.def.keeps ?? 0), reactions: REACTIONS, goals: GOALS,
    }, this, { seed: deriveSeed(seed, 'day', r.def.id), start, state: saved?.people[r.def.id] as never })));
    if (saved) for (let t = Math.floor((saved.t - RAIN_AHEAD) / RAIN_STEP) * RAIN_STEP; t <= saved.t; t += RAIN_STEP) this.told.add(t);
    if (saved?.goals) {
      for (const id in saved.goals.held) this.captives.set(id, { ...saved.goals.held[id] });
      this.troubled = saved.goals.troubled;
      for (const id of saved.goals.minded ?? []) this.minded.add(id);
      for (const k of saved.goals.repaid ?? []) this.repaid.add(k);
    }
    if (saved?.hires) for (const id in saved.hires) this.hires.set(id, [...saved.hires[id]]);
    if (saved?.word) for (const k in saved.word) this.outbox.set(k, saved.word[k]);
    if (saved?.calling) {
      for (const id in saved.calling.adventurers) this.adventurers.set(id, { ...saved.calling.adventurers[id] });
      for (const id in saved.calling.retired) this.retired.set(id, { ...saved.calling.retired[id] });
      for (const id in saved.calling.outings ?? {}) this.outings.set(id, { ...saved.calling.outings![id] });
      for (const id of saved.calling.withHero ?? []) this.withHero.add(id);
      for (const id in saved.calling.parties ?? {}) { const p = saved.calling.parties![id]; this.parties.set(id, { ...p, members: [...p.members] }); }
    }
    // A day laid out anew finds those already on the road on their way (what they carried is not known).
    if (!saved) for (const trip of world.travel?.tripsAt(town.decision.id, start - 1, start) ?? []) if (trip.home === town.decision.id ? trip.leave < start : trip.arrive < start) this.onTheRoad(trip, start);
    const notices = town.inn?.notices;
    this.troubles = notices ? new Troubles(this.troubleWorld(), notices.lose, notices.notice, notices.chance, saved?.troubles) : null;
    // The raids of the days before (plan 5a): those taken then and not yet got away are held still, and it is known.
    if (!saved) for (const raid of this.raidsBetween(start - RAID_PAST * DAY, start)) if (raid.free > start) this.raidAt(raid, start, raid.t);
  }

  /**
   * The town's stalls to their wares and keepers (people/stalls.ts), once from the seed (then kept with the things; a
   * game saved before there were stalls gets them dealt now). Everyone knows the market's stalls as they know its well:
   * they stand in the town's own square (`opportunities`), not in each one's memory, where a dozen stalls would crowd
   * out the things of their own house.
   */
  private keepStalls(): void {
    const market = this.town.market, area = stallsOf(this.town.decision.id);
    const all = this.things.find({ area });
    if (!market || !all.length) return;
    if (all.every((x) => x.state.ware === undefined)) {
      const people = [...this.residents.values()].filter((r) => !('road' in r.home)).map((r) => ({ id: r.def.id, household: r.home.household, tags: r.def.tags }));
      for (const d of dealStalls(all, people, market, this.seed)) {
        this.things.setOwner(d.stall, d.keeper);
        this.things.setState(d.stall, { ware: d.ware });
      }
    }
    for (const x of all) if (x.owner !== undefined && this.residents.has(x.owner) && x.state.ware !== undefined) this.stalls.set(x.owner, x.id);
  }

  /** Is stall `thing` kept now (its keeper at it, or on the way there to keep it)? */
  private stallKept(thing: string, t: number): boolean {
    const keeper = this.things.get(thing).owner;
    return keeper !== undefined && this.stalls.get(keeper) === thing && this.people.get(keeper).now(t).activity === 'sell';
  }

  /** The kind of wares `id` sells at game minute `t`: their stall's, while they stand at it keeping it (else null). */
  dealsIn(id: string, t: number = this.time): WareDef | null {
    const stall = this.stalls.get(id), market = this.town.market;
    if (!stall || !market || !this.residents.has(id)) return null;
    const v = this.people.get(id).now(t), x = this.things.get(stall);
    if (v.walking) return null;
    // At it keeping it, or turned from it a moment to greet or answer someone (the hero come to the counter).
    const there = v.activity === 'sell' || (waresOut(t) && v.place.startsWith(`spot:${stall}|`)) || (waresOut(t) && this.nearStall(id, x, t));
    return there ? wareOf(market, x) ?? null : null;
  }

  /** Is `id` standing at stall `x` (within a few steps of where its keeper stands) at `t`? */
  private nearStall(id: string, x: Thing, t: number): boolean {
    const w = this.whereabouts(id, t), s = this.placeOf(`spot:${x.id}|0|0`);
    return Math.hypot(w.x - s.x, w.z - s.z) < 2.5;
  }

  /** The stall `id` keeps (its thing), if they keep one. */
  stallOf(id: string): Thing | null {
    const s = this.stalls.get(id);
    return s && this.things.has(s) ? this.things.get(s) : null;
  }

  /** Who keeps a stall of wares `ware` here (the first, by id), and whether they are at it at `t`: for directions. */
  dealerFor(ware: string, t: number = this.time): { readonly id: string; readonly there: boolean } | null {
    for (const [id, stall] of [...this.stalls].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (this.things.has(stall) && this.things.get(stall).state.ware === ware) return { id, there: this.dealsIn(id, t) !== null };
    }
    return null;
  }

  /** The camp at `place` (`at:x,z`, as `camp_at` names it), if it is one of the land's camps near (world/wilds.ts). */
  campAt(place: string): Wild | null {
    const p = /^at:(-?[\d.]+),(-?[\d.]+)$/.exec(place);
    if (!p || !this.world.camps) return null;
    return this.world.camps(Number(p[1]), Number(p[2]), 1).find((c) => c.place === place) ?? null;
  }

  /** The land's camps within `r` m of (x, z), nearest first (world/wilds.ts). */
  campsNear(x: number, z: number, r: number): Wild[] { return this.world.camps?.(x, z, r) ?? []; }

  /** The game day (for a stall's stock: people/stalls.ts). */
  get day(): number { return dayOf(this.time); }

  /**
   * What each knows of the land about them, from before the game began (src/people/lore.ts): the camps near the
   * settlement, as one long known (`camp_at`), by those who would know them.
   */
  private knowTheLand(t: number): void {
    if (!this.world.camps) return;
    const [cx, cz] = this.town.plan.centre;
    const readers = [...this.residents.values()].filter((r) => !this.visitors.has(r.def.id)).map((r) => {
      const at = this.placeOf(this.homePlace(r));
      return { id: r.def.id, x: at.x, z: at.z, tags: r.def.tags, extraversion: this.community.traits(r.def.id).extraversion };
    });
    for (const c of campsTalkedOf(this.world.camps, cx, cz)) {
      const hid = `camp:${c.place}`;
      const knowers = readers.filter((p) => knowsCamp(this.seed, p, c)).map((p) => p.id).sort();
      if (!knowers.length) continue;
      this.community.record({ id: hid, time: t, atoms: [{ predicate: 'camp_at', args: { foe: c.foe, place: c.place } }], kind: 'camp_at', place: c.place, salience: 0.3 });
      for (const id of knowers) this.community.witness(id, hid, { sense: 'hearing', time: t });
    }
  }

  /**
   * The fields' strips to the houses that live by them (open fields: a household holds a few strips, not one field).
   * Each farming house in turn takes the nearest strip not yet held, up to STRIPS each; a strip nobody takes stays its
   * farmhouse's. Once, from the seed: then saved with the things.
   */
  private dealStrips(): void {
    const strips = this.things.find({ tags: 'field' }).filter((x) => this.things.kindOf(x).offers.some((o) => OFFERED[o.activity]?.activity === 'work'));
    if (!strips.length) return;
    const doors = new Map<string, Spot>();
    for (const r of [...this.residents.values()].sort((a, b) => (a.def.id < b.def.id ? -1 : 1))) {
      // (A farmer come from elsewhere works their own fields there, not this town's.)
      if (r.def.tags.includes('farmer') && !('road' in r.home) && !doors.has(r.home.household)) doors.set(r.home.household, this.placeOf(this.homePlace(r)));
    }
    const free = [...strips];
    for (let round = 0; round < STRIPS && free.length; round++) {
      for (const [household, d] of doors) {
        let best = -1;
        free.forEach((x, i) => { if (best < 0 || Math.hypot(x.x - d.x, x.z - d.z) < Math.hypot(free[best].x - d.x, free[best].z - d.z)) best = i; });
        if (best < 0) break;
        free[best].owner = household;
        free.splice(best, 1);
      }
    }
  }

  /**
   * Each household knows its house and what stands in it and in its yard, from living there (a shut house: its yard
   * only, what is seen of it, and its strips in the fields; nothing when it has none). `shutOnly`: shut houses only.
   */
  private knowHomes(t: number, shutOnly = false): void {
    const houses = new Map<string, Resident[]>(), owned = new Map<string, Thing[]>();
    for (const r of this.residents.values()) houses.set(r.home.household, [...(houses.get(r.home.household) ?? []), r]);
    for (const x of this.things.find({})) if (x.owner !== undefined && houses.has(x.owner)) owned.set(x.owner, [...(owned.get(x.owner) ?? []), x]);
    for (const [household, rs] of houses) {
      const h = rs[0].home, shut = 'shut' in h;
      // (A visitor lives elsewhere: they know their own house there, not here. Two from one place share its road.)
      if ('road' in h) continue;
      if (shutOnly && !shut) continue;
      const own = (shut ? [h.yard] : [h.room, h.yard]).flatMap((a) => this.things.find({ area: a }));
      for (const x of owned.get(household) ?? []) if (!own.includes(x)) own.push(x);
      const atoms = own.flatMap((x) => sightOf(this.things, x.id));
      if (shut && !atoms.length) continue;
      // (Known again on a game taken up whose houses gained things since: a happening of its own, at that time.)
      const id = shutOnly ? `home:${h.room}:${Math.round(t * 60)}` : `home:${h.room}`;
      if (this.community.chronicle.byId.has(id)) continue;
      this.community.record({ id, time: t, atoms, kind: 'home', place: h.room, salience: 0.05 });
      for (const r of rs) this.community.witness(r.def.id, id, { sense: 'sight', time: t });
    }
  }

  /** Is the town's inn open, its taproom laid out (else its door is a place one goes in at and is not seen)? */
  private get innOpen(): boolean {
    return [...this.town.furnished().open.values()].some((h) => h.building.kind === 'inn');
  }

  /** What lies dropped in the streets, not yet picked up (plan 3b). */
  get lying(): Thing[] {
    return this.troubles?.lying() ?? [];
  }

  /** The game minute the society has been advanced to. */
  get now(): number { return this.time; }

  // ---- the world as the people's days see it (aims' World)

  /**
   * How long the walk from one place to another takes (game minutes). Weighed for every place someone might go each
   * time they choose (a crowd at the market choosing in one minute asked hundreds of new ways at once, a stall of a
   * quarter second), so it is reckoned without finding the way: the walk out of the house (its steps at their pace),
   * the shortest along the streets, the walk in at the other (from a yard, round the house). Within one room or yard, the way itself. The way is found only
   * when walked (`wayBetween`), a few metres longer where it goes round a well or a house's corner.
   */
  walk(from: string, to: string): number {
    const key = `${from}>${to}`, had = this.walkTimes.get(key);
    if (had !== undefined) return had;
    const a = this.placeOf(from), b = this.placeOf(to);
    let paced: number;
    // (Within a room, or to or from a yard close by (its own house's door, the neighbours'), the way itself: there are
    // few of them, and the way round the house is much of such a walk.)
    if ((a.inside !== undefined && a.inside === b.inside) || ((a.yard !== undefined || b.yard !== undefined) && Math.hypot(a.x - b.x, a.z - b.z) < YARD_NEAR)) {
      const pace = this.paceOf(this.wayBetween(from, to));
      paced = pace[pace.length - 1];
    } else {
      const out = this.endOf(from, a, true), into = this.endOf(to, b, false), po = this.paceOf(out), pi = this.paceOf(into);
      paced = po[po.length - 1] + this.ways.routeLength(out[out.length - 2], out[out.length - 1], into[0], into[1]) + pi[pi.length - 1] + this.roundYard(from, a, true) + this.roundYard(to, b, false);
    }
    const minutes = paced / WALK_PER_MINUTE;
    this.walkTimes.set(key, minutes);
    return minutes;
  }

  /** Walks reckoned (`walk`), by `from>to`. */
  private readonly walkTimes = new Map<string, number>();
  /** Each place's way out to the street, or in from it (`endOf`), by place and which. */
  private readonly ends = new Map<string, number[]>();

  /** The way out of place `name` (at `p`) to where it meets the street (`out`), or in from there to it, as wayOf takes it. */
  private endOf(name: string, p: Spot, out: boolean): number[] {
    const key = `${out ? '>' : '<'}${name}`, had = this.ends.get(key);
    if (had) return had;
    const inn = name === 'inn';
    const way = p.inside !== undefined ? this.toDoor(p.inside, p, out) : inn ? this.innSteps(out) : p.door !== undefined ? this.atDoor(p.door, out) : [p.x, p.z];
    this.ends.set(key, way);
    return way;
  }

  /** How much further than straight to the street the way from yard place `name` (at `p`) goes round the house, or to it (paced m; 0 off a yard). */
  private roundYard(name: string, p: Spot, out: boolean): number {
    if (p.yard === undefined || p.inside !== undefined) return 0;
    return once(this.yardRounds, `${out ? '>' : '<'}${name}`, () => {
      const st = this.ways.streetPoint(p.x, p.z);
      if (!st) return 0;
      const there: Spot = { x: st.x, y: p.y, z: st.z, yaw: 0, posture: 'stand' };
      const pace = this.paceOf(out ? this.wayOf(p, there, false, false) : this.wayOf(there, p, false, false));
      return Math.max(0, pace[pace.length - 1] - Math.hypot(st.x - p.x, st.z - p.z));
    });
  }

  /** Yards' ways round their house (`roundYard`), by place and which way. */
  private readonly yardRounds = new Map<string, number>();

  /** Each way's pace (`paceOf`), by the way. */
  private readonly paces = new WeakMap<readonly number[], Float64Array>();

  /**
   * How long walking `way` takes, as the flat metres that would take as long, at every PACE_STEP along it (the last
   * entry: all of it): a stretch up or down steps counts as long as it takes at STAIR_RISE.
   */
  private paceOf(way: readonly number[]): Float64Array {
    const had = this.paces.get(way);
    if (had) return had;
    // (The same way in the same world paces the same in every society: worked out once.)
    let known = PACES.get(this.world);
    if (!known) PACES.set(this.world, known = new Map());
    const key = way.join(','), once = known.get(key);
    if (once) { this.paces.set(way, once); return once; }
    const L = wayLength(way), n = Math.ceil(L / PACE_STEP), out = new Float64Array(n + 1), stair = WALK_PER_MINUTE / SECONDS_PER_GAME_MINUTE / STAIR_RISE;
    // (Only the town's steps and floors slow a walk: the land's height is looked up only where one steps onto them or
    // off them, the dearest part of this otherwise.)
    // (Stepped along its legs as it goes, not each sample sought from the way's start.)
    let was = 0, wasX = 0, wasZ = 0, wasOn: number | null = null, leg = 2, legStart = 0;
    for (let i = 0; i <= n; i++) {
      const at = Math.min(L, i * PACE_STEP);
      while (leg < way.length - 2 && at > legStart + Math.hypot(way[leg] - way[leg - 2], way[leg + 1] - way[leg - 1])) {
        legStart += Math.hypot(way[leg] - way[leg - 2], way[leg + 1] - way[leg - 1]); leg += 2;
      }
      // (Along the leg as alongWay would put it, without a copy of the leg per sample.)
      const sx = way[leg] - way[leg - 2], sz = way[leg + 1] - way[leg - 1], legL = Math.hypot(sx, sz);
      const k = legL > 0 ? Math.min(1, Math.max(0, (at - legStart) / legL)) : 1;
      const p = { x: way[leg - 2] + sx * k, z: way[leg - 1] + sz * k }, on = this.town.stand(p.x, p.z);
      if (i > 0) {
        const dy = on === null && wasOn === null ? 0 : (on ?? this.world.height(p.x, p.z)) - (wasOn ?? this.world.height(wasX, wasZ));
        out[i] = out[i - 1] + Math.max(at - was, Math.abs(dy) * stair);
      }
      was = at; wasX = p.x; wasZ = p.z; wasOn = on;
    }
    this.paces.set(way, out);
    known.set(key, out);
    return out;
  }

  /**
   * How fast one walks at `along` metres into `way`, as a share of a flat walk's pace (1 on the level, less up and down
   * steps: `paceOf`). The body is given this pace, so it goes up the steps no faster than its place along the way does.
   */
  paceAt(way: readonly number[], along: number): number {
    // (Over a stride either side, not a single step's tread and riser: an even pace up the flight.)
    const pace = this.paceOf(way), last = pace.length - 1;
    const i0 = Math.max(0, Math.floor((along - PACE_STRIDE) / PACE_STEP)), i1 = Math.min(last, Math.ceil((along + PACE_STRIDE) / PACE_STEP));
    const run = Math.min(i1 * PACE_STEP, wayLength(way)) - i0 * PACE_STEP, cost = pace[i1] - pace[i0];
    return cost > 0 && run > 0 ? Math.min(1, run / cost) : 1;
  }

  /** How far along `way` one is who has gone `share` of its walk (0..1; slower up and down steps, `paceOf`). */
  private alongPaced(way: number[], share: number): number {
    const pace = this.paceOf(way), goal = share * pace[pace.length - 1], L = wayLength(way);
    let lo = 0, hi = pace.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pace[mid] < goal) lo = mid; else hi = mid; }
    const span = pace[hi] - pace[lo], f = span > 0 ? Math.min(1, Math.max(0, (goal - pace[lo]) / span)) : 0;
    return Math.min(L, (lo + f) * PACE_STEP);
  }

  opportunities(id: string, t: number): readonly Opportunity[] {
    const r = this.residents.get(id)!;
    if ('road' in r.home) return this.visitorsChances(id, r, t);
    const out: Opportunity[] = [];
    // On a journey (plan 3e): down the road towards where they go, and gone.
    const trip = this.world.travel?.onTrip(id, t);
    if (trip && trip.home === this.town.decision.id) out.push({ activity: 'away', place: `road:${trip.to}`, minutes: 60, outdoors: true, data: { act: 'idle' } });
    // By the hero they brought in, at the house they brought them to.
    const nursing = this.nursing.get(id);
    if (nursing && nursing.until > t) out.push({ activity: 'nurse', place: nursing.place, minutes: 30, data: { act: 'idle' } });
    // What the things they know of offer them (their beliefs, not the world: a thing they never saw is not there for them).
    // (The town's own places are weighed below, each at its first free spot.)
    const among = [...this.community.beliefs(id, { predicate: 'thing_kind' }, t).map((b) => String(b.atom.args.thing)).filter((x) => !this.square.includes(x)), ...this.stalls.values()];
    const user = this.userOf(id), hired = this.hires.get(id);
    // Of the house's strips in the fields, the one they work today (a strip is worked for a day, not a spot at a time).
    const strips = among.filter((x) => this.things.has(x) && this.things.is(x, 'field')).sort();
    const strip = strips.length ? strips[Math.floor(hashToFloat(hashString(`${id}|strip|${Math.floor(t / 1440)}`)) * strips.length) % strips.length] : undefined;
    // (A stall is kept by its own keeper only: one nobody keeps is nobody's to stand behind; it is bought at only while kept.)
    const mine = (c: Chance) => c.activity === 'keep the stall' ? this.stalls.get(id) === c.thing : c.activity !== 'buy at the stall' || this.stallKept(c.thing, t);
    for (const c of few(id, chances(this.things, { ...user, x: 0, z: 0 }, { t, among, trespass: false }).filter(mine), (c) => `${c.activity}|${this.things.get(c.thing).area}`)) {
      const o = OFFERED[c.activity];
      if (!o || (strip !== undefined && c.thing !== strip && this.things.is(c.thing, 'field'))) continue;

      // (Not where another already is or is going: a table's places for a meal and for a drink are its seats alike,
      // a bench's own seat one of them, and who serves stands where a guest's place is.)
      if (this.heldByOther(id, placeOfChance(c), t)) continue;
      const area = this.things.get(c.thing).area, by = this.things.kindOf(c.thing).offers[c.offer]?.by;
      // Work taken on (hands hired at the inn) is done in the hours one gave it, not as one's own trade.
      const help = o.activity === 'work' && !!hired && by !== undefined && !tagsMatch(new Set(r.user.tags), by);
      out.push({
        activity: help ? 'help' : o.activity, place: placeOfChance(c), minutes: o.minutes, relieves: o.relieves, costs: o.costs, lawful: c.lawful,
        outdoors: area === r.home.yard || this.things.is(c.thing, 'outdoors'), thing: c.thing, data: { offer: c.offer, spot: c.spot, act: o.act },
      });
    }
    // The town's own places (the market, the well), known to all. For each thing a person may do there, one spot:
    // the one they hold already; else, of the first of its offers with room (at the well before waiting one's turn),
    // or of the circles alike the fullest with room (one joins a group talking before one stands alone), the first free
    // spot (a pair across from each other first). Never one in a wall or a stall. Two never stand in one: a spot is
    // held from setting off to leaving it.
    const own = this.people.get(id).now(t).place;
    for (const thing of this.square) {
      const offers = this.things.kindOf(thing).offers;
      // (One of many circles alike with room for only one, the rest of it in a stall or a wall, is no circle: never offered.)
      // (Each counted once a call, not once per spot weighed: a crowd choosing at once asked them thousands of times.)
      const kind = this.things.kindOf(thing), rooms = new Map<number, number>(), held = new Map<number, number>(), alike = new Map<string, number>(), firstOf = new Map<string, number>();
      const room = (offer: number) => once(rooms, offer, () => offerSpots(kind, offers[offer]).filter((_, i) => this.standable(thing, offer, i)).length);
      const many = (activity: string) => once(alike, activity, () => offers.filter((o) => o.activity === activity).length);
      const firstAt = (activity: string) => once(firstOf, activity, () => offers.findIndex((o) => o.activity === activity));
      const free = chances(this.things, { ...user, x: 0, z: 0 }, { t, among: [thing] }).filter((c) => this.standable(c.thing, c.offer, c.spot) && (many(c.activity) < 2 || room(c.offer) >= 2));
      for (const doing of new Set(free.map((c) => OFFERED[c.activity]?.activity).filter((x) => x !== undefined))) {
        const can = free.filter((c) => OFFERED[c.activity]?.activity === doing);
        const others = (offer: number) => once(held, offer, () => offerSpots(kind, offers[offer]).filter((_, i) => { const r = this.things.reservation(thing, spotIndex(offer, i), t); return !!r && r.by !== id; }).length);
        const first = can.reduce((m, c) => Math.min(m, firstAt(c.activity)), Infinity);
        const best = can.filter((c) => firstAt(c.activity) === first)
          .sort((a, b) => others(b.offer) - others(a.offer) || a.offer - b.offer || a.spot - b.spot)[0];
        const c = can.find((x) => placeOfChance(x) === own) ?? can.find((x) => this.things.reservation(thing, spotIndex(x.offer, x.spot), t)?.by === id) ?? best;
        const o = OFFERED[c.activity]!;
        out.push({ activity: o.activity, place: placeOfChance(c), minutes: o.minutes, relieves: o.relieves, costs: o.costs, outdoors: true, thing, data: { offer: c.offer, spot: c.spot, act: o.act } });
      }
    }
    const home = this.homePlace(r);
    // A shut house: what one does at home is done indoors, out of sight (sleep, meals, the household's work, a rest).
    // Where their yard has that work out of doors (the bench before the door, the nets, the hens), that is done there
    // while the weather holds, and in the house when it does not (`inside`: weighed less, so one is seen at it).
    if ('shut' in r.home) {
      const alsoOut = (a: string) => (out.some((o) => o.activity === a && o.outdoors && o.thing !== undefined && !this.square.includes(o.thing)) ? { inside: 1 } : { inside: 0 });
      out.push(
        { activity: 'sleep', place: home, minutes: 60, relieves: { rest: 0.15 }, data: { act: 'sleep' } },
        { activity: 'eat', place: home, minutes: 30, relieves: { hunger: 0.6, company: 0.08 }, data: { act: 'eat' } },
        { activity: 'work', place: home, minutes: 45, relieves: { work: 0.11 }, costs: { rest: 0.02, hunger: 0.03 }, data: { act: 'idle', ...alsoOut('work') } },
        { activity: 'chores', place: home, minutes: 40, relieves: { work: 0.1 }, data: { act: 'idle', ...alsoOut('chores') } },
        { activity: 'rest', place: home, minutes: 30, relieves: { rest: 0.05 }, data: { act: 'sit' } },
      );
    }
    // Out in the town: the inn (where its taproom is laid out, its tables and bar are among what they know of), the
    // well, the market.
    // (A shut inn: in at its door and out of sight, so nobody stands on anybody there.)
    if (!this.innOpen) out.push({ activity: 'inn', place: 'inn', minutes: 60, relieves: { company: 0.3, rest: 0.03 }, data: { act: 'idle' } });
    // A chore just done needs less doing again: one wants water once a morning, not all morning.
    const done = this.lately(id, t);
    for (let i = 0; i < out.length; i++) {
      const o = out[i], n = o.activity === 'chores' || o.activity === 'market' || o.activity === 'work' || o.activity === 'eat' ? done.get(this.placeKind(o.place)) ?? 0 : 0;
      if (n) out[i] = { ...o, data: { ...o.data, done: n } };
    }
    // Their own troubles to see to.
    if (this.troubles) out.push(...this.troubles.errands(id));
    // Taken: held where their takers keep them.
    const held = this.captives.get(id);
    if (held) out.push({ activity: 'held', place: held.place, minutes: 60, outdoors: true, data: { act: 'idle' } });
    // Responses: under the roof, home (an open house's doorway, looking out, each at a spot of their own there).
    out.push({ activity: 'shelter', place: home, minutes: 30, data: { act: 'idle' } });
    if (!out.some((o) => o.activity === 'flee')) out.push({ activity: 'flee', place: home, minutes: 40, data: { act: 'idle' } });
    return out;
  }

  /**
   * What `id` believes, as a world-state for their plans (aims' World): where someone taken is held, where their kind
   * of foe was seen, whom to ask, whether they have something to fight with. From their mind only, never the ground
   * truth; empty while nobody was ever taken.
   */
  beliefs(id: string, t: number): Beliefs {
    if (!this.onMind(id) && !this.adventurers.has(id)) return {};
    const r = this.residents.get(id)!, out: Record<string, Beliefs[string]> = {
      home: this.homePlace(r), able: !r.def.tags.includes('child'), asking: this.askingPlace(), board: this.troubleWorld().board()?.place ?? null,
      armed: this.believes(id, { predicate: 'armed', args: { who: id } }, t),
      party: (this.partyOf(id)?.length ?? 0) > 1,
    };
    // The ways they walked the day before they missed a thing (their own memory of their day), the last three.
    for (const l of this.troubles?.lostOf(id) ?? []) out[KEY.walked(l.thing)] = this.walkedBefore(id, l.known).join('\n') || null;
    // Whom to ask for what their house runs short of, and where they would fetch it themselves.
    for (const st of this.town.inn?.stocks ?? []) {
      const dealer = [...this.residents.values()].filter((o) => o.home.household !== r.home.household && st.dealers.some((d) => o.def.tags.includes(d)))
        .sort((a, b) => (a.def.id < b.def.id ? -1 : 1))[0];
      out[KEY.dealer(st.what)] = dealer ? this.homePlace(dealer) : null;
      const home = this.placeOf(this.homePlace(r)), at = this.world.whereFrom?.(st.from, home.x, home.z) ?? null;
      out[KEY.source(st.what)] = at ? `at:${at.x.toFixed(2)},${at.z.toFixed(2)}` : null;
    }
    const m = this.troubledOf(id, t);
    const about = new Map<string, string>();
    for (const k of m.taken) about.set(k.who, k.by);
    for (const a of m.asked) if (!about.has(a.who)) about.set(a.who, a.by);
    for (const [who, by] of about) {
      const held = this.community.belief(id, { predicate: 'held_at', args: { who } }, t);
      out[KEY.heldAt(who)] = held && held.atom.polarity !== false && held.confidence >= 0.5 ? String(held.atom.args.place) : null;
      const seen = this.community.beliefs(id, { predicate: 'foes_at', args: { foe: by } }, t)
        .filter((b) => b.atom.polarity !== false && b.confidence >= 0.4).sort((a, b) => b.aboutTime - a.aboutTime || (a.key < b.key ? -1 : 1));
      out[KEY.seen(by)] = seen.length ? String(seen[0].atom.args.place) : null;
      out[KEY.askedRound(who)] = this.believes(id, { predicate: 'asked_round', args: { who: id, about: who } }, t);
      out[KEY.friend(who)] = this.friendFor(id, who, t);
    }
    return out;
  }

  /** aims' World: what troubles `id` now (someone dear taken, a friend asking for help), from their beliefs. */
  concerns(id: string, t: number): readonly Concern[] {
    if (this.captives.has(id)) return [];
    const out = this.onMind(id) ? concernsOf(id, this.troubledOf(id, t), t) : [];
    // An adventurer's day out (plan 4b): theirs to go on until they are back.
    const o = this.outings.get(id);
    if (o && o.day === Math.floor(t / DAY) && this.adventurers.has(id)) {
      out.push({ kind: 'venture', key: 'venture', args: { place: o.place, foe: o.foe, level: o.level }, stake: 0.7, data: { done: !!o.done } });
    }
    return out;
  }

  /** May `id` have anything on their mind (cheap: who could have no trouble is never asked about it)? */
  private onMind(id: string): boolean {
    return this.troubled || this.minded.has(id) || !!this.troubles?.mindful(id);
  }

  /** The legs walked (`from\tto`) in the day before minute `known`, from their own day's log: the last three. */
  private walkedBefore(id: string, known: number): string[] {
    const places = this.people.get(id).snapshot().log.filter((e) => (e.what === 'do' || e.what === 'resume') && e.place && e.t <= known && e.t >= known - 1440).map((e) => e.place!);
    const legs: string[] = [];
    for (let i = 1; i < places.length; i++) if (places[i] !== places[i - 1]) legs.push(`${places[i - 1]}\t${places[i]}`);
    return legs.slice(-3);
  }

  weather(id: string, t: number): Readonly<Record<string, number>> {
    const s = this.placeOf(this.homePlace(this.residents.get(id)!));
    return { rain: this.rainOn(s.x, s.z, t) };
  }

  leanings(id: string, t: number): Readonly<Record<string, number>> {
    return { ...this.community.expression(id, t).leanings };
  }

  /** A step of a plan is done (aims' World): what came of it, in the ground truth and in their mind. */
  perform(id: string, step: DoStep, t: number): boolean {
    const who = String(step.args.who ?? ''), by = String(step.args.by ?? '');
    const tag = `${id}:${who}:${Math.round(t * 60)}`;
    // (Asking for help is said aloud, to those about: heard across a room.)
    const here = this.placeOf(step.place), src: Source = { x: here.x, y: here.y + 1.5, z: here.z, loud: 8, seen: false };
    switch (step.task) {
      case 'arm':
        this.note(`armed:${tag}`, [{ predicate: 'armed', args: { who: id } }], step.place, t, [id]);
        return true;
      case 'ask_round': {
        this.note(`asked_round:${tag}`, [{ predicate: 'asked_round', args: { who: id, about: who } }], step.place, t, [id]);
        // They ask whoever is there: what those know passes over (and word of the trouble with it).
        for (const other of this.nearby(id, step.place, t, 8)) this.community.meet({ a: id, b: other, time: t, minutes: 10, place: step.place });
        return true;
      }
      case 'plead':
      case 'plead_friend': {
        const hid = `asked_help:${tag}`;
        this.community.record({ id: hid, time: t, atoms: [{ predicate: 'asked_help', args: { asker: id, who, by } }, { predicate: 'taken', args: { who, by } }], kind: 'asked_help', place: step.place, salience: 0.7 });
        const heard = new Set(perceivers(this.sensors(t), src, this.senseAt(t)).map((p) => p.holder));
        // Said to them, or to their household at the door.
        heard.add(id);
        if (step.task === 'plead_friend') for (const r of this.residents.values()) if (this.homePlace(r) === step.place && !this.captives.has(r.def.id)) heard.add(r.def.id);
        for (const h of [...heard].sort()) this.community.witness(h, hid, { sense: 'hearing', time: t });
        for (const h of [...heard].sort()) if (h !== id) this.people.get(h).notice({ id: `${hid}:${h}`, kind: 'news', t, data: { about: who } });
        return true;
      }
      case 'tell': {
        // Those of the house who are in hear it from them.
        const there = [...this.residents.values()].filter((r) => this.homePlace(r) === step.place && r.def.id !== id && !this.captives.has(r.def.id))
          .map((r) => r.def.id).filter((o) => { const v = this.people.get(o).now(t); return !v.walking && v.place.length > 0 && this.placeOf(v.place).inside === here.inside && Math.hypot(this.placeOf(v.place).x - here.x, this.placeOf(v.place).z - here.z) < 25; });
        if (!there.length) return false;
        this.note(`brought_word:${tag}`, [{ predicate: 'brought_word', args: { who: id, about: who } }, { predicate: 'taken', args: { who, by } }], step.place, t, [id, ...there]);
        for (const o of there.sort()) this.people.get(o).notice({ id: `word:${tag}:${o}`, kind: 'news', t, data: { about: who } });
        return true;
      }
      case 'look': {
        // Along the way walked: a thing of theirs lying by it is seen, and picked up.
        const thing = String(step.args.thing ?? '');
        this.note(`looked:${tag}`, [{ predicate: 'looked', args: { who: id, about: thing } }], step.place, t, [id]);
        const x = this.troubles?.lyingBy(thing, this.wayBetween(String(step.args.from), String(step.args.to)), 5);
        if (x) this.troubles!.recover(thing, this.residents.get(id)!.def, t);
        return true;
      }
      case 'post':
        return this.troubles?.postFor(id, String(step.args.thing ?? ''), t) ?? false;
      case 'ask_back_at': {
        const thing = String(step.args.thing ?? ''), who2 = String(step.args.who ?? '');
        if (!this.isAt(who2, step.place, t)) return false;
        this.note(`asked_back:${tag}`, [{ predicate: 'asked_back', args: { who: id, thing } }], step.place, t, [id, who2]);
        const x = this.things.has(thing) ? this.things.get(thing) : null;
        if (!x || x.state.holder !== who2) return true;
        // Theirs to give or keep: shame, a kindly nature and liking for the one asking against wanting it.
        const tr = this.community.traits(who2), liking = this.community.relation(who2, id, t)?.liking ?? 0;
        const gives = 0.15 + 0.35 * tr.agreeableness + 0.25 * tr.conscientiousness + 0.3 * liking;
        if (hashToFloat(deriveSeed(this.seed, 'give back', who2, thing, Math.round(t * 60))) < gives) { this.troubles!.giveBack(thing, t); return true; }
        this.wronged(who2, id, thing, step.place, t);
        return true;
      }
      case 'quarrel': {
        const who2 = String(step.args.who ?? ''), thing = String(step.args.thing ?? '');
        if (!this.isAt(who2, step.place, t)) return false;
        const hid = `quarrel:${tag}`;
        this.community.record({ id: hid, time: t, atoms: [{ predicate: 'quarrel', args: { a: id, b: who2 } }], kind: 'quarrel', place: step.place, salience: 0.5 });
        const p = this.placeOf(step.place);
        // (Raised voices at a door: heard down the lane.)
        const heard = new Set(perceivers(this.sensors(t), { x: p.x, y: p.y + 1.5, z: p.z, loud: 25 }, this.senseAt(t)).map((q) => q.holder));
        for (const h of [...new Set([id, who2, ...heard])].sort()) this.community.witness(h, hid, { sense: 'hearing', time: t });
        this.community.impress(id, who2, { liking: -0.15 }, t);
        this.community.impress(who2, id, { liking: -0.2 }, t);
        // Shamed before the lane, some give it up after all.
        const tr = this.community.traits(who2);
        if (this.things.has(thing) && this.things.get(thing).state.holder === who2 && hashToFloat(deriveSeed(this.seed, 'yield', who2, thing, Math.round(t * 60))) < 0.1 + 0.3 * tr.agreeableness + 0.2 * tr.neuroticism) this.troubles!.giveBack(thing, t);
        return true;
      }
      case 'speak': {
        // What they did, told to whoever is about: it gets round, and those who side with the teller think less of them.
        const who2 = String(step.args.who ?? ''), thing = String(step.args.thing ?? '');
        const hid = `spoke_of:${tag}`;
        this.community.record({ id: hid, time: t, atoms: [{ predicate: 'refused', args: { who: who2, owner: id, thing } }, { predicate: 'spoke_of', args: { who: id, about: who2 } }], kind: 'spoke_of', place: step.place, salience: 0.5 });
        const heard = new Set(perceivers(this.sensors(t), src, this.senseAt(t)).map((q) => q.holder));
        heard.add(id);
        for (const h of [...heard].sort()) {
          this.community.witness(h, hid, { sense: 'hearing', time: t });
          if (h !== id && h !== who2 && (this.community.relation(h, id, t)?.liking ?? 0) > (this.community.relation(h, who2, t)?.liking ?? 0)) this.community.impress(h, who2, { liking: -0.1, trust: -0.15 }, t);
        }
        return true;
      }
      case 'order': {
        // The dealer, at home, takes the order: it is theirs to bring now.
        const st = this.stockByWhat(String(step.args.what)), store = String(step.args.store);
        const dealer = [...this.residents.values()].find((r) => this.homePlace(r) === step.place && st?.dealers.some((d) => r.def.tags.includes(d)));
        if (!dealer || !this.isAt(dealer.def.id, step.place, t)) return false;
        this.note(`order:${tag}`, [{ predicate: 'order', args: { dealer: dealer.def.id, what: String(step.args.what), store } }, { predicate: 'seen_to', args: { store } }], step.place, t, [id, dealer.def.id]);
        this.houseKnows(id, store, t);
        this.minded.add(dealer.def.id);
        this.people.get(dealer.def.id).notice({ id: `order:${tag}`, kind: 'news', t, data: { about: store } });
        return true;
      }
      case 'gather': {
        // Seeing to it themselves: their house knows not to go too.
        const store = String(step.args.store);
        if (this.storeHouse(store) === this.residents.get(id)!.home.household) {
          this.note(`seen_to:${tag}`, [{ predicate: 'seen_to', args: { store } }], step.place, t, [id]);
          this.houseKnows(id, store, t);
        }
        return true;
      }
      case 'stack': {
        const store = String(step.args.store), st = this.things.has(store) ? this.stockOfThing(store) : null;
        if (!st) return false;
        this.things.setState(store, { [st.state]: st.full });
        const there = [...this.residents.values()].filter((r) => r.home.household === this.storeHouse(store) && this.isAt(r.def.id, step.place, t)).map((r) => r.def.id);
        const atoms: Happening['atoms'] = [{ predicate: 'short', args: { store, what: st.what }, polarity: false }];
        if (this.believes(id, { predicate: 'order', args: { dealer: id, store } }, t)) atoms.push({ predicate: 'order', args: { dealer: id, what: st.what, store }, polarity: false });
        this.note(`stocked:${tag}`, atoms, step.place, t, [id, ...there]);
        return true;
      }
      case 'offer': {
        const asker = String(step.args.asker ?? '');
        this.note(`going_after:${tag}`, [{ predicate: 'going_after', args: { who: id, about: who } }], step.place, t, [id, ...(asker && this.residents.has(asker) ? [asker] : [])]);
        return true;
      }
      case 'search': {
        const c = this.captives.get(who), a = c && this.placeOf(c.place), b = this.placeOf(step.place);
        if (c && a && Math.hypot(a.x - b.x, a.z - b.z) <= SEARCHED) {
          this.note(`found_held:${tag}`, [{ predicate: 'held_at', args: { who, place: c.place } }], step.place, t, [id]);
          return true;
        }
        // Not here: their takers are not where they were seen.
        this.note(`not_here:${tag}`, [{ predicate: 'foes_at', args: { foe: by, place: step.place }, polarity: false }, { predicate: 'held_at', args: { who, place: step.place }, polarity: false }], step.place, t, [id]);
        return false;
      }
      case 'delve': {
        const c = this.adventurers.get(id), o = this.outings.get(id);
        if (!c || !o || o.place !== step.place) return true;
        this.ventured(id, c, o, step.place, t);
        return true;
      }
      case 'free': {
        const c = this.captives.get(who);
        if (!c || c.place !== step.place) {
          this.note(`not_held:${tag}`, [{ predicate: 'held_at', args: { who, place: step.place }, polarity: false }], step.place, t, [id]);
          return false;
        }
        // Those at it together (who stood by them), and how it goes: an outcome, not yet a fight anyone sees (plan 4a).
        const with_ = [id, ...this.nearby(id, step.place, t, 30).filter((o) => this.people.get(o).now(t).activity === 'free')];
        const r = this.residents.get(id)!, lean = this.community.expression(id, t).leanings;
        const chance = Math.max(0.05, Math.min(0.9,
          0.35 + (this.believes(id, { predicate: 'armed', args: { who: id } }, t) ? 0.2 : 0) + 0.15 * (with_.length - 1) + (r.def.tags.includes('strong') ? 0.15 : 0)
          + 0.15 * ((lean.boldness ?? 1) - 1) - 0.5 * (FOE_THREAT[c.by] ?? 0.4)));
        if (hashToFloat(deriveSeed(this.seed, 'free', id, who, Math.round(t * 60))) >= chance) {
          this.note(`fought:${tag}`, [{ predicate: 'fight_at', args: { who: id, foe: c.by, place: step.place } }], step.place, t, with_);
          return false;
        }
        this.freeCaptive(who, with_, t);
        return true;
      }
    }
    return true;
  }

  start(id: string, d: Doing, t: number): boolean {
    if (this.troubled && d.activity === 'sleep') this.missedAt(id, d, t);
    // Setting out after someone taken: those who see them go know it.
    if (d.source === 'aim' && (d.activity === 'free' || d.activity === 'search') && d.aim) {
      const about = this.aboutOf(id, d.aim);
      if (about) {
        const hid = `going_after:${id}:${about}:${Math.round(t * 60)}:${d.activity}`;
        this.community.record({ id: hid, time: t, atoms: [{ predicate: 'going_after', args: { who: id, about } }], kind: 'going_after', place: d.from, salience: 0.6 });
        const from = this.placeOf(d.from), src: Source = { x: from.x, y: from.y + 1.5, z: from.z };
        const saw = new Set(perceivers(this.sensors(t), src, this.senseAt(t)).map((p) => p.holder));
        saw.add(id);
        for (const h of [...saw].sort()) this.community.witness(h, hid, { sense: 'sight', time: t });
      }
    }
    this.troubles?.started(id, d, t);
    this.held = null;
    const c = this.chanceOf(d, t);
    return !c || begin(this.things, this.userAt(id, c), c, t);
  }

  end(id: string, d: Doing, t: number, how: 'done' | 'stopped'): void {
    const c = this.chanceOf(d, t);
    if (c) {
      if (how === 'done') {
        const offered = this.things.kindOf(c.thing).offers[c.offer]?.activity;
        if (offered === 'read the notices') this.troubles?.read(id, t);
        if (offered) this.useStock(offered, this.things.get(c.thing).area, t);
        finish(this.things, this.userAt(id, c), c, t, deriveSeed(this.seed, 'use', id, Math.round(t)));
      }
      else this.things.release(c.thing, spotIndex(c.offer, c.spot), id);
    }
    if (how === 'done' && d.activity === 'errand') this.troubles?.done(id, d, t);
    // A meal or a rest at home with the others there: they talk (and pass on what they know).
    if (how === 'done' && (d.activity === 'eat' || d.activity === 'rest' || d.activity === 'inn' || d.activity === 'market')) this.meetAt(id, d, t);
  }

  // ---- running

  /** Advance everyone to game minute `to`: their days, the rain they notice, their troubles, who meets whom. */
  advance(to: number): void {
    if (to <= this.time) return;
    // The rain's spans start on a fixed grid of minutes, so everyone notices a shower at the same time however
    // often this is called; things lost and found are looked at on their own grid.
    const times = new Set<number>();
    for (let t = Math.ceil(this.time / RAIN_STEP) * RAIN_STEP; t <= to; t += RAIN_STEP) if (!this.told.has(t)) times.add(t);
    const trouble = new Set(this.troubles?.times(this.time, to) ?? []);
    for (const t of trouble) times.add(t);
    // Travellers setting out, coming, talking at the inn, leaving, home again (plan 3e).
    const trips = this.world.travel?.tripsAt(this.town.decision.id, this.time, to) ?? [];
    for (const trip of trips) for (const t of this.tripTimes(trip)) if (t > this.time && t <= to) times.add(t);
    // Each morning, who takes up adventuring, who gives it up, who goes out today (plan 4b).
    const callings = new Set<number>();
    if (this.world.camps) for (let d = Math.floor((this.time - CALLING_AT) / DAY) + 1, t = d * DAY + CALLING_AT; t <= to; t += DAY) if (t > this.time) { callings.add(t); times.add(t); }
    // Those out with the hero go home at nightfall.
    const nights = new Set<number>();
    if (this.withHero.size) for (let t = Math.floor((this.time - HOME_AT) / DAY + 1) * DAY + HOME_AT; t <= to; t += DAY) if (t > this.time) { nights.add(t); times.add(t); }
    // A talk with the hero over: no word for a few minutes.
    for (const v of this.talking.values()) if (v.until > this.time && v.until <= to) times.add(v.until);
    // Raiders by night (plan 5a), and those they hold getting away by themselves.
    const raids = new Map(this.raidsBetween(this.time, to).map((r) => [r.t, r]));
    for (const t of raids.keys()) if (t > this.time) times.add(t);
    const gets = new Map<number, string[]>();
    for (const [who, c] of [...this.captives].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (c.free !== undefined && c.free > this.time && c.free <= to) { gets.set(c.free, [...(gets.get(c.free) ?? []), who]); times.add(c.free); }
    this.advancing = true;
    try {
      for (const t of [...times].sort((a, b) => a - b)) {
        for (const [id, v] of this.talking) if (v.until <= t) { this.talking.delete(id); this.people.get(id).settle(v.reaction, t); }
        this.people.advance(t);
        if (t % RAIN_STEP === 0 && !this.told.has(t)) this.rainAt(t);
        if (t % RAIN_STEP === 0) this.seenFree(t);
        if (trouble.has(t)) this.troubles!.at(t);
        for (const trip of trips) this.tripAt(trip, t);
        if (callings.has(t)) this.callingAt(t);
        if (nights.has(t)) for (const id of [...this.withHero].sort()) this.leaveHero(id, 'night', t);
        const raid = raids.get(t);
        if (raid) this.raidAt(raid, t);
        for (const who of gets.get(t) ?? []) if (this.captives.get(who)?.free === t) this.freeCaptive(who, [who], t);
        // (Done up to here: another settlement asking for what a traveller took from here finds it.)
        this.time = t;
      }
      this.people.advance(to);
      this.time = to;
    } finally {
      this.advancing = false;
    }
  }

  // ---- adventuring (plan 4b, src/people/calling.ts)

  /** `id`'s adventuring, if they adventure. */
  calling(id: string): Readonly<Calling> | undefined {
    return this.adventurers.get(id);
  }

  /** Those who adventure now, by id. */
  get adventuring(): readonly string[] {
    return [...this.adventurers.keys()].sort();
  }

  /** `id` takes up adventuring at `t`, for reason `why` (calling.ts `urge`), and says so at home. (Tests call it too.) */
  takeUpAdventuring(id: string, why: string, t: number): void {
    const r = this.residents.get(id);
    if (!r || this.adventurers.has(id)) return;
    this.adventurers.set(id, { since: t, why, ventures: 0, won: 0, hurt: 0 });
    this.retired.delete(id);
    this.sayAtHome(`took_up:${id}:${Math.floor(t / DAY)}`, { predicate: 'took_up', args: { who: id, why: `why:${why}` } }, r, t);
  }

  /** Each morning: who gives it up, who takes it up (as long as the settlement has room), and who goes out today. */
  private callingAt(t: number): void {
    const d = Math.floor(t / DAY);
    const locals = [...this.residents.values()].filter((r) => !this.visitors.has(r.def.id) && !this.captives.has(r.def.id) && !this.absent(r.def.id, t));
    for (const [id, c] of [...this.adventurers].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const r = this.residents.get(id);
      if (!r || this.captives.has(id)) continue;
      const why = givesItUp(this.seed, this.natureOf(r, t), c, d);
      if (!why) continue;
      this.adventurers.delete(id);
      this.outings.delete(id);
      this.retired.set(id, { at: t, why });
      this.sayAtHome(`gave_up:${id}:${d}`, { predicate: 'gave_up', args: { who: id, why: `why:${why}` } }, r, t);
    }
    let room = roomFor(locals.length) - this.adventurers.size;
    for (const r of locals) {
      if (room <= 0) break;
      const id = r.def.id;
      if (this.adventurers.has(id) || settled(this.retired.get(id), t) || r.def.tags.includes('child')) continue;
      const why = takesItUp(this.seed, this.natureOf(r, t), d);
      if (!why) continue;
      this.takeUpAdventuring(id, why, t);
      room--;
    }
    for (const id of [...this.withHero].sort()) {
      const c = this.adventurers.get(id);
      if (this.troubleAtHome(id, t)) this.leaveHero(id, 'home', t);
      else if (c?.mending !== undefined && c.mending > t) this.leaveHero(id, 'hurt', t);
    }
    this.partiesAt(t);
    // Where each goes today: a party where its leader (the first of them fit to go) chooses, the rest alone.
    this.outings.clear();
    const choose = (id: string) => {
      const home = this.placeOf(this.homePlace(this.residents.get(id)!));
      return chooseOuting(this.seed, id, this.adventurers.get(id)!, d, t, this.community.expression(id, t).leanings.boldness ?? 1, this.world.camps!(home.x, home.z, REACH), (f) => FOE_THREAT[f] ?? 0.4);
    };
    for (const p of [...this.parties.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const going = p.members.filter((id) => this.fitToGo(id, t)), o = going.length ? choose(going[0]) : null;
      if (o) for (const id of going) this.outings.set(id, { ...o });
    }
    for (const id of [...this.adventurers.keys()].sort()) {
      if (this.partyOf(id) || !this.fitToGo(id, t)) continue;
      const o = choose(id);
      if (o) this.outings.set(id, o);
    }
  }

  /** Those gone along with the hero now. */
  get followers(): readonly string[] {
    return [...this.withHero].sort();
  }

  /**
   * Would `id` come along with the hero, asked now? Theirs to say: an adventurer not hurt and not needed at home, or one
   * set on going after someone taken, by how they like and trust the hero and how outgoing and willing they are.
   */
  mayAskAlong(id: string, t: number): boolean {
    const r = this.residents.get(id);
    if (!r || this.withHero.has(id) || this.visitors.has(id) || this.captives.has(id) || r.def.tags.includes('child')) return false;
    const aim = this.people.get(id).now(t).aim ?? '';
    // (Someone dear to them held is on their mind all day, not only while their day is set on it: one sent to them
    // to ask along is still asked along when the hero finds them at their supper.)
    return this.adventurers.has(id) || aim.startsWith('go_after:') || aim.startsWith('stand_by:') || aim.startsWith('seek_help:') || this.askingAbout(id, t) !== null || this.kinHeld(id, t) !== null
      || this.concerns(id, t).some((c) => c.kind === 'taken');
  }

  /** Does `id` go out adventuring (plan 4b)? */
  isAdventurer(id: string): boolean { return this.adventurers.has(id); }

  /** Whether `id` knows that `who` was taken. */
  knowsTaken(id: string, who: string, t: number): boolean { return this.believes(id, { predicate: 'taken', args: { who } }, t); }

  /** Someone of `id`'s own house held by raiders now, whom `id` knows was taken (they would go to get them back). */
  kinHeld(id: string, t: number): string | null {
    const r = this.residents.get(id);
    if (!r || r.def.tags.includes('child')) return null;
    for (const [who] of [...this.captives].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const o = this.residents.get(who);
      if (who !== id && o && o.home.household === r.home.household && this.knowsTaken(id, who, t)) return who;
    }
    return null;
  }

  /** The hero asks `id` to come along (plan 4c): yes, and they go with them, or no. Seeded by who and when. */
  askAlong(id: string, t: number): boolean {
    t = Math.max(t, this.time);
    this.advance(t);
    if (!this.mayAskAlong(id, t)) return false;
    const c = this.adventurers.get(id), aim = this.people.get(id).now(t).aim ?? '';
    const kin = this.kinHeld(id, t);
    // (Trouble at home keeps one at home, unless the trouble is the one the hero would go and get.)
    if ((c?.mending !== undefined && c.mending > t) || (this.hurtWithHero.get(id) ?? -Infinity) > t - MENDING || (!kin && this.troubleAtHome(id, t))) return false;
    const rel = this.community.relation(id, 'hero', t), tr = this.community.traits(id);
    const going = aim.startsWith('go_after:') || aim.startsWith('stand_by:') || aim.startsWith('seek_help:') || this.askingAbout(id, t) !== null || kin !== null;
    const yes = 0.15 + 0.35 * (rel?.liking ?? 0) + 0.25 * (rel?.trust ?? 0) + 0.15 * tr.extraversion + 0.1 * tr.agreeableness + (going ? 0.35 : 0) + (c ? 0.15 : 0) - (this.partyOf(id) ? 0.25 : 0);
    if (hashToFloat(deriveSeed(this.seed, 'come along', id, Math.round(t * 60))) >= Math.max(0.05, Math.min(0.9, yes))) return false;
    if (this.partyOf(id)) this.leaveParty(id, null, t);
    this.withHero.add(id);
    this.outings.delete(id);
    const hid = `joined:${id}:hero:${Math.round(t * 60)}`;
    this.community.record({ id: hid, time: t, atoms: [{ predicate: 'joined', args: { who: id, with: 'hero' } }], kind: 'joined', place: this.town.decision.id, salience: 0.5 });
    const w = this.whereabouts(id, t), src: Source = { x: w.x, y: w.y + 1.5, z: w.z };
    for (const h of [...new Set([id, ...perceivers(this.sensors(t), src, this.senseAt(t)).map((p) => p.holder)])].sort()) this.community.witness(h, hid, { sense: 'sight', time: t });
    this.community.impress(id, 'hero', { liking: 0.05, trust: 0.05 }, t);
    const p = this.people.get(id);
    // (Come up to ask the hero's help, and now going with them: the asking is over. Left on, it outranked following, and
    // they stood on by the well when the hero set out, the asking done, and went back to their day.)
    if (this.askingHero.delete(id) || ['ask_hero', 'thank_hero'].includes(p.now(t).activity)) p.reconsider(t);
    p.notice({ id: `follow:${id}:${Math.round(t * 60)}`, kind: 'follow', t, lasting: true, place: this.town.decision.id });
    p.advance(t);
    return true;
  }

  /** The hero tells `id` to go their own way: they go back to their day. */
  partFromHero(id: string, t: number): void {
    t = Math.max(t, this.time);
    this.advance(t);
    this.leaveHero(id, null, t);
  }

  /** `id`, out with the hero, saw a fight they stood in won beside them: a word, then on with the hero. */
  wonWithHero(id: string, t: number): void {
    t = Math.max(t, this.time);
    this.advance(t);
    this.besideHero(id, 'won_beside', t);
  }

  /** `id`, out with the hero, has a word for a moment (`kind`: a day reaction of a couple of minutes) and goes on with them. */
  private besideHero(id: string, kind: 'won_beside' | 'freed_beside', t: number): void {
    if (!this.withHero.has(id)) return;
    const p = this.people.get(id);
    p.notice({ id: `${kind}:${id}:${Math.round(t * 60)}`, kind, t, place: this.town.decision.id });
    p.advance(t);
  }

  /**
   * `id`, out with the hero, was knocked down fighting beside them by a `foe` (a kind: 'bandit') and has got up: hurt, they go
   * home to mend, as one leaves a party for a wound (party.ts); an adventurer mends as after a day out gone wrong. Seen by them
   * and talked of.
   */
  woundedWithHero(id: string, foe: string, t: number): void {
    t = Math.max(t, this.time);
    this.advance(t);
    if (!this.withHero.has(id)) return;
    const c = this.adventurers.get(id);
    if (c) { c.hurt++; c.mending = t + MENDING; }
    this.hurtWithHero.set(id, t);
    this.note(`wounded:${id}:hero:${Math.round(t * 60)}`, [{ predicate: 'wounded', args: { who: id, by: foe } }], this.town.decision.id, t, [id]);
    this.leaveHero(id, 'hurt', t);
  }

  /** `id` leaves the hero: told to (null), or of their own accord, for `why`, which they say as they go. */
  private leaveHero(id: string, why: Leaving | 'night' | null, t: number): void {
    if (!this.withHero.delete(id)) return;
    const p = this.people.get(id);
    for (const r of p.snapshot().live ?? []) if (r.kind === 'follow') p.settle(r.id, t);
    if (why) {
      this.note(`left:${id}:hero:${Math.round(t * 60)}`, [{ predicate: 'left', args: { who: id, with: 'hero', why: `why:${why === 'home' ? 'called_home' : why}` } }], this.town.decision.id, t, [id]);
      if (why !== 'quarrel') p.notice({ id: `leave:${id}:${Math.round(t * 60)}`, kind: `leave_${why}`, t });
    }
    p.advance(t);
  }

  /**
   * The hero lies fallen at `at` (`at:x,z`) and someone of here finds them (plan 4c, Arnd: found and nursed back): one
   * out with them, else whoever of a house with an open door would go out of their way for a stranger (the kindly, an
   * adventurer), seeded. They bring the hero in to their house (or the inn, theirs shut) by game minute `t` and stay
   * by them a while; it is talked of. Returns who, and where the hero wakes (just inside, facing the door), or null
   * when nobody here could.
   */
  nurseHero(at: string, t: number): { readonly who: string; readonly place: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null {
    t = Math.max(t, this.time);
    this.advance(t);
    const open = (r: Resident) => !('road' in r.home) && !('shut' in r.home);
    const able = [...this.residents.values()].filter((r) => !r.def.tags.includes('child') && !this.captives.has(r.def.id) && !this.visitors.has(r.def.id) && !this.absent(r.def.id, t));
    let finder = able.find((r) => this.withHero.has(r.def.id)) ?? null;
    if (!finder) {
      const weigh = (r: Resident) => (open(r) ? 1 : 0.3) * (0.2 + this.community.traits(r.def.id).agreeableness + (this.adventurers.has(r.def.id) ? 0.6 : 0));
      const all = able.sort((a, b) => (a.def.id < b.def.id ? -1 : 1)), total = all.reduce((n, r) => n + weigh(r), 0);
      let u = hashToFloat(deriveSeed(this.seed, 'finds the hero', Math.round(t))) * total;
      finder = all.find((r) => (u -= weigh(r)) < 0) ?? all[all.length - 1] ?? null;
    }
    if (!finder) return null;
    const id = finder.def.id;
    // Their own house if its door is open to the hero, else the inn's (laid out), else none.
    const inn = [...this.town.furnished().open.values()].find((h) => h.building.kind === 'inn');
    const place = open(finder) ? this.homePlace(finder) : inn ? `home:${inn.building.id}` : null;
    if (!place) return null;
    this.leaveHero(id, null, t);
    const hid = `found_hero:${id}:${Math.round(t * 60)}`;
    this.community.record({ id: hid, time: t, atoms: [{ predicate: 'brought_in', args: { who: id, whom: 'hero', place: at } }], kind: 'brought_in', place: at, salience: 0.6 });
    const house = [...this.residents.values()].filter((r) => r.home.household === finder!.home.household).map((r) => r.def.id);
    for (const h of [...new Set([id, ...house])].sort()) this.community.witness(h, hid, { sense: h === id ? 'sight' : 'hearing', time: t });
    this.community.impress(id, 'hero', { liking: 0.1, trust: 0.05 }, t);
    this.nursing.set(id, { place, until: t + NURSE_FOR });
    const p = this.people.get(id);
    p.notice({ id: `nurse:${id}:${Math.round(t * 60)}`, kind: 'nurse', t, until: t + NURSE_FOR, place });
    p.advance(t);
    // Inside, a couple of strides in from the doorway (a door's place looks out of the house), facing into the room.
    const d = this.placeOf(place), x = d.x + Math.sin(d.yaw) * NURSED_IN, z = d.z + Math.cos(d.yaw) * NURSED_IN;
    return { who: id, place, x, y: d.y, z, yaw: d.yaw };
  }

  /**
   * Would `id` go up to the hero, near them now, and ask them for help (plan 4d)? Someone dear to them taken (or a friend
   * who asked them), not talked out of it, and not asked the hero yet: the desperate ask anyone; others the hero they
   * know and do not dislike, the outgoing sooner. Seeded by who and the hour. What they would ask about, or null.
   */
  wouldAskHero(id: string, t: number): { readonly who: string; readonly by: string } | null {
    if (!this.onMind(id) || this.withHero.has(id) || this.captives.has(id) || this.visitors.has(id)) return null;
    const v = this.people.get(id).now(t);
    if (v.activity === 'sleep' || v.activity === 'ask_hero' || v.walking && !v.aim) return null;
    // (One of theirs already asked the hero about them lately: the hero has heard it; four in a row is a crowd, not a plea.)
    const lately = (who: string) => t - (this.heroAskedAbout.get(who) ?? -Infinity) < ASKED_LATELY;
    const c = this.concerns(id, t).filter((x) => (x.kind === 'taken' || x.kind === 'asked') && !x.data?.persuaded && !this.askedHero.has(`${id}/${x.args?.who}`) && !lately(String(x.args?.who)))
      .sort((a, b) => b.stake - a.stake)[0];
    if (!c) return null;
    const rel = this.community.relation(id, 'hero', t), tr = this.community.traits(id), known = !!rel && rel.familiarity > 0.05;
    if ((rel?.liking ?? 0) < -0.1) return null;
    const chance = c.stake >= 0.8 ? 0.6 + 0.3 * tr.extraversion : known ? 0.25 + 0.4 * tr.extraversion + 0.3 * (rel?.liking ?? 0) : 0.1 * tr.extraversion;
    if (hashToFloat(deriveSeed(this.seed, 'ask the hero', id, Math.floor(t / 60))) >= chance) return null;
    return { who: String(c.args!.who), by: String(c.args!.by) };
  }

  /**
   * The hero at the door of `id`'s house, `id` in it and awake: one of their own house held, they come out to ask the hero's
   * help (whoever else asked already: the hero is at their door). Who and by whom, or null.
   */
  wouldComeOut(id: string, t: number): { readonly who: string; readonly by: string } | null {
    if (!this.onMind(id) || this.withHero.has(id) || this.captives.has(id) || this.visitors.has(id)) return null;
    const v = this.people.get(id).now(t);
    if (v.activity === 'sleep' || v.activity === 'ask_hero') return null;
    const who = this.kinHeld(id, t), held = who ? this.captives.get(who) : undefined;
    return who && held && !this.askedHero.has(`${id}/${who}`) ? { who, by: held.by } : null;
  }

  /** `id` goes up to the hero and asks them for help with `who`, taken by `by` (said aloud: those near hear it). */
  askHero(id: string, who: string, by: string, t: number): void {
    t = Math.max(t, this.time);
    this.advance(t);
    this.askedHero.add(`${id}/${who}`);
    this.heroAskedAbout.set(who, t);
    this.askingHero.set(id, { who, by });
    const hid = `asked_help:${id}:${who}:hero:${Math.round(t * 60)}`;
    this.community.record({ id: hid, time: t, atoms: [{ predicate: 'asked_help', args: { asker: id, who, by } }, { predicate: 'taken', args: { who, by } }], kind: 'asked_help', place: this.town.decision.id, salience: 0.7 });
    const w = this.whereabouts(id, t), src: Source = { x: w.x, y: w.y + 1.5, z: w.z, loud: 8, seen: false };
    for (const h of [...new Set([id, ...perceivers(this.sensors(t), src, this.senseAt(t)).map((p) => p.holder)])].sort()) this.community.witness(h, hid, { sense: 'hearing', time: t });
    const p = this.people.get(id);
    p.notice({ id: `ask_hero:${id}:${Math.round(t * 60)}`, kind: 'ask_hero', t });
    p.advance(t);
  }

  /**
   * Would `id`, seeing the hero near, go up to them to thank them for one of their house the hero freed (and give what
   * they can)? Anyone of that house who owes it, awake and about, once. Whom they owe it for, or null.
   */
  wouldThankHero(id: string, t: number): string | null {
    if (this.thankedHero.has(id) || this.homeward.has(id) || this.withHero.has(id) || this.captives.has(id) || this.visitors.has(id)) return null;
    const v = this.people.get(id).now(t);
    if (v.activity === 'sleep' || v.activity === 'thank_hero' || v.activity === 'ask_hero') return null;
    return this.owesHero(id, t)?.whom ?? null;
  }

  /** `id` goes up to the hero to thank them (the thanks, and what is given, are said when they are there: HeroTalk.open). */
  thankHero(id: string, t: number): void {
    t = Math.max(t, this.time);
    this.advance(t);
    this.thankedHero.add(id);
    const p = this.people.get(id);
    p.notice({ id: `thank_hero:${id}:${Math.round(t * 60)}`, kind: 'thank_hero', t });
    p.advance(t);
  }

  /** Whom `id` is asking the hero about now (going up to them), and taken by what, if anyone. */
  askingAbout(id: string, t: number): { readonly who: string; readonly by: string } | null {
    return this.people.get(id).now(t).activity === 'ask_hero' ? this.askingHero.get(id) ?? null : null;
  }

  /** An adventurer not laid up with a wound, not held, not away, not needed at home: fit to go out today. */
  private fitToGo(id: string, t: number): boolean {
    const c = this.adventurers.get(id);
    return !!c && !(c.mending !== undefined && c.mending > t) && !this.captives.has(id) && !this.absent(id, t) && !this.withHero.has(id) && !this.troubleAtHome(id, t);
  }

  /** Those `id` goes out with (themselves among them), or null. */
  partyOf(id: string): readonly string[] | null {
    for (const p of this.parties.values()) if (p.members.includes(id)) return p.members;
    return null;
  }

  /** Each morning: who leaves their party (a wound, word from home) and who throws in with whom. */
  private partiesAt(t: number): void {
    const d = Math.floor(t / DAY);
    for (const p of [...this.parties.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      // (Word from home first: it calls them whether or not they are hurt too.)
      for (const id of [...p.members]) if (!this.adventurers.has(id)) this.leaveParty(id, null, t);
      for (const id of [...p.members]) if (this.troubleAtHome(id, t)) this.leaveParty(id, 'home', t);
      for (const id of [...p.members]) {
        const c = this.adventurers.get(id)!;
        if (c.mending !== undefined && c.mending > t) this.leaveParty(id, 'hurt', t);
      }
    }
    for (const a of [...this.adventurers.keys()].sort()) {
      if (this.partyOf(a) || !this.fitToGo(a, t)) continue;
      // The one they like best of those who would have them (and have room).
      let best: { b: string; liking: number } | null = null;
      for (const b of [...this.adventurers.keys()].sort()) {
        if (b === a || !this.fitToGo(b, t) || (this.partyOf(b)?.length ?? 0) >= PARTY_MOST) continue;
        const liking = this.community.relation(a, b, t)?.liking ?? 0;
        if (!best || liking > best.liking) best = { b, liking };
      }
      if (!best) continue;
      const b = best.b, ra = this.community.relation(a, b, t), rb = this.community.relation(b, a, t), tr = this.community.traits(a);
      if (!throwsIn(this.seed, a, b, { liking: [ra?.liking ?? 0, rb?.liking ?? 0], familiarity: Math.min(ra?.familiarity ?? 0, rb?.familiarity ?? 0), extraversion: tr.extraversion, agreeableness: tr.agreeableness }, d)) continue;
      const theirs = [...this.parties.values()].find((p) => p.members.includes(b));
      if (theirs) theirs.members.push(a);
      else this.parties.set(`party:${b}:${d}`, { id: `party:${b}:${d}`, members: [b, a], since: t });
      const r = this.residents.get(a)!;
      this.sayAtHome(`joined:${a}:${d}`, { predicate: 'joined', args: { who: a, with: b } }, r, t);
      this.community.witness(b, `joined:${a}:${d}`, { sense: 'hearing', time: t });
    }
  }

  /** `id` leaves their party (`why`: said at home; null: they gave up adventuring, said already). A party of one is none. */
  private leaveParty(id: string, why: Leaving | null, t: number): void {
    const p = [...this.parties.values()].find((x) => x.members.includes(id));
    if (!p) return;
    p.members.splice(p.members.indexOf(id), 1);
    if (why) {
      const hid = `left:${id}:${Math.round(t * 60)}`, other = p.members[0];
      this.sayAtHome(hid, { predicate: 'left', args: { who: id, with: other, why: `why:${why === 'home' ? 'called_home' : why}` } }, this.residents.get(id)!, t);
      for (const m of p.members) this.community.witness(m, hid, { sense: 'hearing', time: t });
    }
    if (p.members.length < 2) this.parties.delete(p.id);
  }

  /** Whom `id` is set on going after (their aim, or what they asked the hero about), if anyone: that is no trouble calling them home. */
  private goingFor(id: string, t: number): string | null {
    const aim = this.people.get(id).now(t).aim ?? '', m = /^(?:go_after|seek_help):(.+)$/.exec(aim);
    return m?.[1] ?? this.askingHero.get(id)?.who ?? null;
  }

  /** Do they believe someone of their own house taken or gone missing (lately)? */
  private troubleAtHome(id: string, t: number): boolean {
    const house = this.residents.get(id)!.home.household;
    for (const p of ['taken', 'missing']) {
      for (const b of this.community.beliefs(id, { predicate: p }, t)) {
        const r = this.residents.get(String(b.atom.args.who));
        if (r && r.def.id !== id && r.def.id !== this.goingFor(id, t) && r.home.household === house && b.atom.polarity !== false && b.confidence >= 0.5 && t - b.aboutTime < 3 * DAY) return true;
      }
    }
    return false;
  }

  /** What the calling rules read of `r` (calling.ts `Nature`): their nature, their leanings, the trouble they believe near, their ties at home. */
  private natureOf(r: Resident, t: number): Nature {
    const id = r.def.id, fresh = (b: { atom: { polarity?: boolean }; confidence: number; aboutTime: number }) => b.atom.polarity !== false && b.confidence >= 0.5 && t - b.aboutTime < 5 * DAY;
    const trouble = ['foes_at', 'fight_at', 'taken'].reduce((n, p) => n + this.community.beliefs(id, { predicate: p }, t).filter(fresh).length, 0);
    let tie = 0;
    for (const o of this.residents.values()) if (o !== r && o.home.household === r.home.household) tie = Math.max(tie, careFor(this.community.relation(id, o.def.id, t)));
    return { id, day: r.def.day, tags: r.def.tags, traits: r.def.traits, boldness: this.community.expression(id, t).leanings.boldness ?? 1, trouble, tie };
  }

  /** Said at home, to whoever of the house is in (and so it gets round). */
  private sayAtHome(hid: string, atom: Happening['atoms'][number], r: Resident, t: number): void {
    const there = [...this.residents.values()].filter((o) => o.home.household === r.home.household && !this.absent(o.def.id, t) && !this.captives.has(o.def.id)).map((o) => o.def.id);
    this.note(hid, [atom], this.homePlace(r), t, [r.def.id, ...there]);
  }

  /** Back from a day out at a camp: how it went (calling.ts `outing`), in the ground truth and in their mind. */
  private ventured(id: string, c: Calling, o: Outing, place: string, t: number): void {
    const r = this.residents.get(id)!;
    // Those out with them: their party at the same camp today, and anyone else there at it now.
    const mates = (this.partyOf(id) ?? []).filter((x) => x !== id && this.outings.get(x)?.place === o.place && this.outings.get(x)?.day === o.day);
    const with_ = [...new Set([id, ...mates, ...this.nearby(id, place, t, 30).filter((x) => this.people.get(x).now(t).activity === 'delve')])];
    const how = outing(this.seed, id, t, c, {
      level: o.level, threat: FOE_THREAT[o.foe] ?? 0.4, armed: this.believes(id, { predicate: 'armed', args: { who: id } }, t),
      strong: r.def.tags.includes('strong'), boldness: this.community.expression(id, t).leanings.boldness ?? 1, with: with_.length,
    });
    c.ventures++;
    c.lastDay = o.day;
    o.done = true;
    const tag = `${id}:${Math.round(t * 60)}`;
    if (how === 'won') {
      c.won++;
      this.note(`beat:${tag}`, [{ predicate: 'beat', args: { who: id, foe: o.foe, place } }], place, t, with_);
      for (const x of with_) if (x !== id) this.community.impress(x, id, { liking: 0.05, trust: 0.05 }, t);
      // Back with the takings: those already back and they may fall out over them, and then they go their own way.
      for (const x of mates) {
        if (!this.outings.get(x)?.done || !this.partyOf(id)) continue;
        const ta = this.community.traits(id), tb = this.community.traits(x);
        if (!fallOut(this.seed, id, x, t, { agreeableness: [ta.agreeableness, tb.agreeableness], liking: [this.community.relation(id, x, t)?.liking ?? 0, this.community.relation(x, id, t)?.liking ?? 0] })) continue;
        this.note(`quarrel:${tag}:${x}`, [{ predicate: 'quarrel', args: { a: id, b: x } }], this.homePlace(r), t, [id, x]);
        this.community.impress(id, x, { liking: -0.2 }, t);
        this.community.impress(x, id, { liking: -0.2 }, t);
        this.leaveParty(id, 'quarrel', t);
        break;
      }
    } else if (how === 'off') {
      // Driven off, unhurt: they were seen fighting there, and nothing more.
      this.note(`driven_off:${tag}`, [{ predicate: 'fight_at', args: { who: id, foe: o.foe, place } }], place, t, with_);
    } else {
      c.hurt++;
      c.mending = t + MENDING;
      this.note(`wounded:${tag}`, [{ predicate: 'wounded', args: { who: id, by: o.foe } }, { predicate: 'fight_at', args: { who: id, foe: o.foe, place } }], place, t, with_);
    }
  }

  /** Being advanced now (another settlement asking it for word must not advance it again from inside). */
  private advancing = false;
  get advancingNow(): boolean { return this.advancing; }

  // ---- troubles that grow into deeds (src/people/goals.ts)

  /** `owner`'s `kind` of thing falls at (x, z), unseen (a scuffle, a torn pocket): lost from now, as a dropped one is. */
  lose(id: string, kind: string, owner: string, x: number, z: number, t: number): void {
    if (!this.troubles) throw new Error('no troubles here: this town loses nothing');
    this.troubles.drop(id, kind, owner, { x, y: this.world.height(x, z), z }, 0, t);
  }

  /** The raids on this settlement from game minute `from` to `to` (src/people/raids.ts). */
  private raidsBetween(from: number, to: number): Raid[] {
    if (!this.world.camps || to <= from) return [];
    const [cx, cz] = this.town.plan.centre;
    return raidsBetween(this.seed, this.town.decision.id, this.world.camps(cx, cz, RAID_REACH), from, to);
  }

  /**
   * Raiders come by night (plan 5a): they carry off someone of the houses nearest their camp and take them back there.
   * `past`: a raid of the days before the settlement was first laid out, applied at `t` as long known.
   */
  private raidAt(raid: Raid, t: number, past?: number): void {
    const locals = [...this.residents.values()].filter((r) => !this.visitors.has(r.def.id) && !this.captives.has(r.def.id) && !this.withHero.has(r.def.id) && (past !== undefined || !this.absent(r.def.id, t)));
    const who = takenBy(this.seed, this.town.decision.id, raid, locals.map((r) => {
      const at = this.placeOf(this.homePlace(r));
      return { id: r.def.id, household: r.home.household, x: at.x, z: at.z };
    }));
    if (!who) return;
    const by = raid.camp.foe;
    // Held a few steps short of the camp's middle, on the side they were brought in from (each raid's a little
    // round from the last, so two held there do not kneel in one place).
    const [cx, cz] = this.town.plan.centre;
    const a = Math.atan2(cx - raid.camp.x, cz - raid.camp.z) + (hashToFloat(deriveSeed(this.seed, 'held round', raid.t)) - 0.5) * HELD_ROUND;
    const hx = raid.camp.x + Math.sin(a) * HELD_SHORT, hz = raid.camp.z + Math.cos(a) * HELD_SHORT;
    if (past === undefined) this.take(who, by, hx, hz, t);
    else this.takenLongAgo(who, by, hx, hz, past, raid.free, t);
    const c = this.captives.get(who);
    if (c) this.captives.set(who, { ...c, free: raid.free, midst: { x: raid.camp.x, z: raid.camp.z } });
    // (Which camp they were taken to nobody saw in the dark: only the one held knows, until someone finds them.)
  }

  /**
   * `who` was taken by `by` at game minute `since`, before the settlement was first laid out (`t`), and is held at
   * (x, z) still: their house knows it, and the word has got round as it would have in the days since.
   */
  private takenLongAgo(who: string, by: string, x: number, z: number, since: number, free: number, t: number): void {
    const place = `at:${x.toFixed(2)},${z.toFixed(2)}`, r = this.residents.get(who)!;
    this.troubled = true;
    this.captives.set(who, { by, place, since, free });
    const hid = `taken:${who}:${Math.round(since * 60)}`;
    this.community.record({ id: hid, time: since, atoms: [{ predicate: 'taken', args: { who, by } }], kind: 'taken', place: r.def.home.town, salience: 0.9 });
    for (const o of [...this.residents.values()].sort((a, b) => (a.def.id < b.def.id ? -1 : 1))) {
      const id = o.def.id;
      if (id === who || this.visitors.has(id)) continue;
      const home = o.home.household === r.home.household, close = (this.community.relation(id, who, t)?.familiarity ?? 0) >= 0.3;
      const heard = home || close || o.def.tags.some((x) => ['innkeeper', 'reeve', 'elder', 'guard'].includes(x)) || hashToFloat(deriveSeed(this.seed, 'heard of it', id, hid)) < WORD_GOT_ROUND;
      if (heard) this.community.witness(id, hid, { sense: home ? 'sight' : 'hearing', time: t });
    }
    this.note(`held:${who}:${Math.round(since * 60)}`, [{ predicate: 'held_at', args: { who, place } }], place, t, [who]);
    this.people.get(who).notice({ id: `held:${who}`, kind: 'held', t, lasting: true, place });
    this.people.get(who).advance(t);
  }

  /** Which way one held faces (towards the settlement they were taken from: they are held at the camp's edge on that side), if held. */
  private heldYaw(id: string): number | null {
    const c = this.captives.get(id);
    if (!c) return null;
    // (Facing out from the middle of where they are held, else towards the town. A body's yaw looks along
    // (-sin, -cos): facing a way is turning from it.)
    const p = this.placeOf(c.place);
    if (c.midst) return Math.atan2(c.midst.x - p.x, c.midst.z - p.z);
    const [cx, cz] = this.town.plan.centre;
    return Math.atan2(p.x - cx, p.z - cz);
  }

  /** Who is held where by raiders (ground truth), as world positions: for drawing them there. */
  get holding(): readonly { readonly who: string; readonly x: number; readonly z: number; readonly yaw: number; readonly midst: { readonly x: number; readonly z: number } }[] {
    // (`midst`: the middle of the takers' camp, HELD_SHORT behind them, where its fire burns.)
    const [cx, cz] = this.town.plan.centre;
    return [...this.captives].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([who, c]) => {
      const p = this.placeOf(c.place), d = Math.hypot(cx - p.x, cz - p.z) || 1;
      return { who, x: p.x, z: p.z, yaw: this.heldYaw(who)!, midst: c.midst ?? { x: p.x - ((cx - p.x) / d) * HELD_SHORT, z: p.z - ((cz - p.z) / d) * HELD_SHORT } };
    });
  }

  /** Those freed lately and still out on their way home, where they are now (for drawing them on the way). */
  get homewardNow(): readonly { readonly who: string; readonly x: number; readonly z: number }[] {
    const out: { who: string; x: number; z: number }[] = [];
    for (const [who, since] of [...this.homeward].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (this.time - since > HOMEWARD || this.captives.has(who)) { this.homeward.delete(who); continue; }
      const w = this.whereabouts(who);
      if (!w.walking && !w.view.place.startsWith('at:')) { this.homeward.delete(who); continue; }
      out.push({ who, x: w.x, z: w.z });
    }
    return out;
  }

  /**
   * The hero gets `who` out of where they are held at game minute `t` (they stood by them there, the takers dealt with):
   * free, and they know who freed them; they go home and the word goes with them.
   */
  freedByHero(who: string, t: number): boolean {
    if (!this.captives.has(who)) return false;
    t = Math.max(t, this.time);
    this.advance(t);
    const c = this.captives.get(who)!;
    this.freeCaptive(who, [who], t);
    this.note(`freed:hero:${who}:${Math.round(t * 60)}`, [{ predicate: 'freed', args: { who: 'hero', whom: who } }], c.place, t, [who]);
    this.community.impress(who, 'hero', { liking: 0.5, trust: 0.4, respect: 0.4 }, t);
    this.sawHeroFree(t);
    return true;
  }

  /**
   * Those out with the hero saw them get someone free at game minute `t` (one of here, or of another place held at the
   * same camp): a word from them, and they think the better of the hero for it.
   */
  sawHeroFree(t: number): void {
    t = Math.max(t, this.time);
    this.advance(t);
    for (const id of [...this.withHero].sort()) {
      this.community.impress(id, 'hero', { liking: 0.1, respect: 0.15 }, t);
      this.besideHero(id, 'freed_beside', t);
    }
  }

  /**
   * The hero tells `id`, who thinks `who` still taken, that `who` is free (got out, on their way home) at game minute `t`:
   * they believe it (the hero's word), the trouble is off their mind, and they know who did it. False if `who` is still held.
   */
  toldFreed(id: string, who: string, t: number): boolean {
    if (this.captives.has(who) || !this.residents.has(id)) return false;
    t = Math.max(t, this.time);
    this.advance(t);
    const by = this.community.belief(id, { predicate: 'taken', args: { who } }, t)?.atom.args.by;
    const hid = `told_freed:${id}:${who}:${Math.round(t * 60)}`;
    this.community.record({ id: hid, time: t, atoms: [...(by !== undefined ? [{ predicate: 'taken', args: { who, by: String(by) }, polarity: false }] : []), { predicate: 'missing', args: { who }, polarity: false }, { predicate: 'freed', args: { who: 'hero', whom: who } }], kind: 'freed', place: this.town.decision.id, salience: 0.8 });
    this.community.witness(id, hid, { sense: 'sight', time: t }); // (The hero's word, from one who was there: as sure as seen.)
    this.community.impress(id, 'hero', { liking: 0.3, trust: 0.2 }, t);
    this.askingHero.delete(id);
    const p = this.people.get(id);
    p.reconsider(t);
    p.advance(t);
    return true;
  }

  /**
   * What `id` owes the hero for freeing one of their house, if they have not repaid it yet (coins), else 0. Once
   * asked (`pay`), it is paid.
   */
  owesHero(id: string, t: number, pay = false): { readonly whom: string; readonly coins: number } | null {
    const r = this.residents.get(id);
    if (!r || this.visitors.has(id)) return null;
    for (const b of this.community.beliefs(id, { predicate: 'freed', args: { who: 'hero' } }, t)) {
      if (b.atom.polarity === false || b.confidence < 0.5) continue;
      const whom = String(b.atom.args.whom), o = this.residents.get(whom);
      if (!o || o.home.household !== r.home.household || this.repaid.has(`${r.home.household}/${whom}`)) continue;
      const coins = REWARD_FROM + Math.floor(hashToFloat(deriveSeed(this.seed, 'reward', id, whom)) * REWARD_MORE);
      if (pay) {
        this.repaid.add(`${r.home.household}/${whom}`);
        this.community.impress(id, 'hero', { liking: 0.3, trust: 0.3 }, t);
        const p = this.people.get(id), v = p.now(t);
        if (v.activity === 'thank_hero') { p.reconsider(t); p.advance(t); }
      }
      return { whom, coins };
    }
    return null;
  }

  /**
   * Foes of kind `by` take `who` at game minute `t` and hold them at (x, z) (plan 5a's raids and captives call this;
   * tests seed it). Ground truth: they are held there until someone frees them. Whoever sees or hears it (where `who`
   * was then) knows they were taken; where they are held, only `who` knows, until someone finds it out.
   */
  take(who: string, by: string, x: number, z: number, t: number): void {
    if (!this.residents.has(who) || this.captives.has(who)) return;
    this.advance(t);
    const place = `at:${x.toFixed(2)},${z.toFixed(2)}`, w = this.whereabouts(who, t);
    this.troubled = true;
    this.captives.set(who, { by, place, since: t });
    const hid = `taken:${who}:${Math.round(t * 60)}`;
    this.community.record({ id: hid, time: t, atoms: [{ predicate: 'taken', args: { who, by } }], kind: 'taken', place: this.residents.get(who)!.def.home.town, salience: 0.9 });
    // (A struggle and cries for help: heard up and down the street, seen from as far as one sees.)
    const src: Source = { x: w.x, y: w.y + 1.5, z: w.z, loud: 60, size: 2 };
    const saw = new Set(perceivers(this.sensors(t), src, this.senseAt(t)).map((p) => p.holder));
    saw.add(who);
    for (const h of [...saw].sort()) {
      this.community.witness(h, hid, { sense: 'sight', time: t });
      if (h !== who) this.people.get(h).notice({ id: `${hid}:${h}`, kind: 'news', t, data: { about: who } });
    }
    this.note(`held:${who}:${Math.round(t * 60)}`, [{ predicate: 'held_at', args: { who, place } }], place, t, [who]);
    this.people.get(who).notice({ id: `held:${who}`, kind: 'held', t, lasting: true, place });
    this.people.get(who).advance(t);
  }

  /** Is `who` held, and where (ground truth)? */
  captive(who: string): Captive | null {
    return this.captives.get(who) ?? null;
  }

  /**
   * `by` (the hero, or anyone) tries to talk `id` out of going after `about` (one taken, one who wronged them) at game minute `t`. Whether it holds is
   * who they are and whom they hear it from: trust in the speaker and a yielding nature against how dear `about` is
   * and how bold they feel. If it holds they think again and leave it, for a while (goals.ts `TALKED_OUT_FOR`).
   */
  dissuade(id: string, about: string, by: string, t: number): boolean {
    if (!this.residents.has(id)) return false;
    t = Math.max(t, this.time);
    this.advance(t);
    const rel = this.community.relation(id, by, t), tr = this.community.traits(id), lean = this.community.expression(id, t).leanings;
    // How much it means to them: the trouble's own weight (a grudge, a loved one taken), else how dear `about` is.
    let stake = careFor(this.community.relation(id, about, t));
    for (const c of this.concerns(id, t)) if (c.key === about || c.args?.who === about) stake = Math.max(stake, c.stake);
    const yields = 0.35 + 0.35 * (rel?.trust ?? 0) + 0.3 * (tr.agreeableness - 0.5) - 0.35 * stake - 0.2 * ((lean.boldness ?? 1) - 1);
    if (hashToFloat(deriveSeed(this.seed, 'dissuade', id, about, by, Math.round(t * 60))) >= Math.max(0.05, Math.min(0.95, yields))) return false;
    this.note(`talked_out:${id}:${about}:${Math.round(t * 60)}`, [{ predicate: 'talked_out', args: { who: id, about, by } }], this.residents.get(id)!.def.home.town, t, [id]);
    this.people.get(id).reconsider(t);
    this.people.get(id).advance(t);
    return true;
  }

  /**
   * `by` (the hero, or anyone) tells `id` at game minute `t` that they will go after `about` (one taken, or missing):
   * `id` believes it, as they would of a neighbour who said so, and waits on them the more for it (goals.ts `helped`).
   */
  offerHelp(id: string, about: string, by: string, t: number): void {
    if (!this.residents.has(id)) return;
    t = Math.max(t, this.time);
    this.advance(t);
    this.note(`going_after:${by}:${id}:${about}:${Math.round(t * 60)}`, [{ predicate: 'going_after', args: { who: by, about } }], this.residents.get(id)!.def.home.town, t, [id]);
    this.people.get(id).reconsider(t);
    this.people.get(id).advance(t);
  }

  /** Going to bed at home, `id` sees whose bed of their house stays empty: held ones they did not know were taken. */
  private missedAt(id: string, d: Doing, t: number): void {
    const r = this.residents.get(id)!, home = this.homePlace(r);
    if (!d.place.startsWith('spot:') && d.place !== home) return;
    for (const [who] of [...this.captives].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const o = this.residents.get(who)!;
      if (who === id || o.home !== r.home) continue;
      if (this.believes(id, { predicate: 'taken', args: { who } }, t) || this.believes(id, { predicate: 'missing', args: { who } }, t)) continue;
      this.note(`missing:${id}:${who}:${Math.round(t * 60)}`, [{ predicate: 'missing', args: { who } }], home, t, [id]);
      this.people.get(id).notice({ id: `missing:${id}:${who}:${Math.round(t * 60)}`, kind: 'news', t, data: { about: who } });
    }
  }

  /** `who` would not give `owner` back their thing: a wrong, felt and remembered. */
  private wronged(who: string, owner: string, thing: string, place: string, t: number): void {
    this.note(`refused:${owner}:${thing}:${Math.round(t * 60)}`, [{ predicate: 'refused', args: { who, owner, thing } }], place, t, [owner, who]);
    this.community.impress(owner, who, { liking: -0.4, trust: -0.5 }, t);
    this.community.impress(who, owner, { liking: -0.1 }, t);
    this.minded.add(owner);
  }

  /** The stock def a store thing holds. */
  private stockOfThing(store: string) {
    const x = this.things.get(store);
    return this.town.inn?.stocks?.find((st) => st.kind === x.kind && x.state[st.state] !== undefined) ?? null;
  }

  /** The stock def for `what` (the first: they share dealers and where it comes from). */
  private stockByWhat(what: string) {
    return this.town.inn?.stocks?.find((st) => st.what === what) ?? null;
  }

  /** `id`'s house learns a store is seen to (they tell each other at home): whoever of it is in now. */
  private houseKnows(id: string, store: string, t: number): void {
    const house = this.storeHouse(store);
    const others = [...this.residents.values()].filter((r) => r.home.household === house && r.def.id !== id && !this.captives.has(r.def.id)).map((r) => r.def.id).sort();
    if (!others.length) return;
    this.note(`told_seen_to:${id}:${store}:${Math.round(t * 60)}`, [{ predicate: 'seen_to', args: { store } }], this.storeAt(store), t, others);
  }

  /** Free `who` (by those at it, `with_`): they go home, and those there know it. */
  private freeCaptive(who: string, with_: readonly string[], t: number): void {
    const c = this.captives.get(who)!;
    this.captives.delete(who);
    this.homeward.set(who, t);
    this.freedLately.set(who, { hid: `freed:${who}:${Math.round(t * 60)}`, until: t + SEEN_FREE });
    this.note(`freed:${who}:${Math.round(t * 60)}`, [{ predicate: 'taken', args: { who, by: c.by }, polarity: false }, { predicate: 'held_at', args: { who, place: c.place }, polarity: false }, { predicate: 'missing', args: { who }, polarity: false }], c.place, t, [...new Set([who, ...with_])]);
    this.people.get(who).settle(`held:${who}`, t);
  }

  /**
   * One lately got free, seen about again at game minute `t`: whoever sees them, and their house once they are home,
   * know they are no longer held (a mind that thought them taken sees them at the anvil). One rule for every settlement.
   */
  private seenFree(t: number): void {
    for (const [who, f] of [...this.freedLately].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (t > f.until || this.captives.has(who)) { this.freedLately.delete(who); continue; }
      const w = this.whereabouts(who, t), r = this.residents.get(who)!;
      const saw = new Set(w.hidden ? [] : perceivers(this.sensors(t), { x: w.x, y: w.y + 1.5, z: w.z }, this.senseAt(t)).map((p) => p.holder));
      if (w.view.place === this.homePlace(r)) for (const o of this.residents.values()) if (o.home.household === r.home.household) saw.add(o.def.id);
      saw.delete(who);
      for (const h of [...saw].sort()) this.community.witness(h, f.hid, { sense: 'sight', time: t });
    }
  }

  /** A happening (`atoms` at `place`) seen by exactly `who` (said, done, found out where only they were). */
  private note(id: string, atoms: Happening['atoms'], place: string, t: number, who: readonly string[]): void {
    this.community.record({ id, time: t, atoms, kind: atoms[0].predicate, place });
    for (const h of [...new Set(who)].sort()) this.community.witness(h, id, { sense: 'sight', time: t });
  }

  private believes(id: string, q: Parameters<Community['beliefs']>[1] & object, t: number): boolean {
    const b = this.community.belief(id, q, t);
    return !!b && b.atom.polarity !== false && b.confidence >= 0.5;
  }

  /** What `id`'s mind holds that their troubles are read from (goals.ts `concernsOf`). */
  private troubledOf(id: string, t: number): Troubled {
    const fresh = (b: { atom: { polarity?: boolean }; confidence: number }) => b.atom.polarity !== false && b.confidence >= 0.5;
    const taken = this.community.beliefs(id, { predicate: 'taken' }, t).filter(fresh)
      .map((b) => {
        const who = String(b.atom.args.who), r = this.residents.get(who);
        const others = r ? [...this.residents.values()].filter((o) => o.home === r.home && o.def.id !== who && o.def.id !== id).length : 0;
        return { who, by: String(b.atom.args.by), since: b.aboutTime, home: r ? this.homePlace(r) : '', others };
      })
      .filter((k) => k.home);
    const asked = this.community.beliefs(id, { predicate: 'asked_help' }, t).filter(fresh).map((b) => {
      const asker = String(b.atom.args.asker), r = this.residents.get(asker);
      return { asker, who: String(b.atom.args.who), by: String(b.atom.args.by), home: r ? this.homePlace(r) : '' };
    }).filter((a) => a.home);
    const missing = this.community.beliefs(id, { predicate: 'missing' }, t).filter(fresh).map((b) => ({ who: String(b.atom.args.who), since: b.aboutTime }));
    const own = (who: string, q: { predicate: string; args: Record<string, string> }) => this.believes(who, q, t);
    // Their own things lost (they missed them), how dear: a purse more than a pipe.
    const lost = (this.troubles?.lostOf(id) ?? []).filter((l) => !this.community.beliefs(id, { predicate: 'found', args: { thing: l.thing } }, t).some(fresh)).map((l) => ({
      thing: l.thing, dear: this.town.inn?.notices?.dear?.[l.kind] ?? 0.5, gone: t - l.known,
      looked: own(id, { predicate: 'looked', args: { who: id, about: l.thing } }),
      asked: !!this.troubles?.noticed(l.thing) || own(id, { predicate: 'asked_round', args: { who: id, about: l.thing } }),
    }));
    // Found by someone they know of and not brought back after a while: kept.
    const kept = this.community.beliefs(id, { predicate: 'found', args: { owner: id } }, t).filter((b) => fresh(b) && b.atom.args.who !== id && t - b.aboutTime > 360)
      .filter((b) => { const th = String(b.atom.args.thing); return this.things.has(th) && this.things.get(th).state.holder !== id && this.things.get(th).state.given === undefined; })
      .map((b) => {
        const th = String(b.atom.args.thing), who = String(b.atom.args.who), r = this.residents.get(who);
        return { thing: th, who, home: r ? this.whereToFind(r, t) : '', dear: this.town.inn?.notices?.dear?.[this.things.get(th).kind] ?? 0.5, asked: own(id, { predicate: 'asked_back', args: { who: id, thing: th } }) };
      }).filter((k) => k.home && !this.community.beliefs(id, { predicate: 'refused', args: { thing: k.thing } }, t).some(fresh));
    // Refused what was theirs: it rankles the more the less they like them now.
    const grudges = this.community.beliefs(id, { predicate: 'refused', args: { owner: id } }, t).filter((b) => fresh(b) && t - b.aboutTime < 10 * 1440).map((b) => {
      const who = String(b.atom.args.who), r = this.residents.get(who), liking = this.community.relation(id, who, t)?.liking ?? 0;
      return {
        who, home: r ? this.whereToFind(r, t) : '', thing: String(b.atom.args.thing), rankles: Math.max(0.2, Math.min(1, 0.45 - 0.5 * liking)),
        hadOut: own(id, { predicate: 'quarrel', args: { a: id, b: who } }), spoken: own(id, { predicate: 'spoke_of', args: { who: id, about: who } }),
      };
    }).filter((g) => g.home && this.things.has(g.thing) && this.things.get(g.thing).state.holder !== id);
    // Their house's stores they saw run short, not yet seen to.
    const short = this.community.beliefs(id, { predicate: 'short' }, t).filter(fresh).filter((b) => {
      const st = String(b.atom.args.store);
      return this.things.has(st) && this.storeHouse(st) === this.residents.get(id)!.home.household;
    }).map((b) => ({ what: String(b.atom.args.what), store: String(b.atom.args.store), at: this.storeAt(String(b.atom.args.store)), duty: 0.75, ordered: own(id, { predicate: 'seen_to', args: { store: String(b.atom.args.store) } }) }));
    // What they were asked to bring.
    const orders = this.community.beliefs(id, { predicate: 'order', args: { dealer: id } }, t).filter(fresh)
      .filter((b) => this.things.has(String(b.atom.args.store)))
      .map((b) => ({ what: String(b.atom.args.what), store: String(b.atom.args.store), at: this.storeAt(String(b.atom.args.store)), by: '' }));
    return {
      lost, kept, grudges, short, orders,
      taken, asked, missing, askedRound: (who) => this.believes(id, { predicate: 'asked_round', args: { who: id, about: who } }, t), home: this.homePlace(this.residents.get(id)!),
      broughtWord: (who) => this.believes(id, { predicate: 'brought_word', args: { who: id, about: who } }, t),
      care: (other) => careFor(this.community.relation(id, other, t)),
      askedAbout: (who) => {
        const b = this.community.beliefs(id, { predicate: 'asked_help', args: { asker: id, who } }, t).filter(fresh);
        return b.length ? Math.max(...b.map((x) => x.aboutTime)) : null;
      },
      talkedOut: (who) => {
        const b = this.community.belief(id, { predicate: 'talked_out', args: { who: id, about: who } }, t);
        return b && fresh(b) ? b.aboutTime : null;
      },
      goneAfter: (who) => this.community.beliefs(id, { predicate: 'going_after', args: { about: who } }, t).filter((b) => fresh(b) && b.atom.args.who !== id).length,
      dread: (by) => FOE_THREAT[by] ?? 0.4,
    };
  }

  /** Whom `id` would ask for help about `who`: the one they trust and like most, not `who`, not of their own house, not held. */
  private friendFor(id: string, who: string, t: number): string | null {
    const mine = this.residents.get(id)!.home.household;
    let best: { score: number; other: string } | null = null;
    for (const r of this.community.relations(id, t)) {
      const o = this.residents.get(r.other);
      if (!o || r.other === who || this.captives.has(r.other) || o.home.household === mine || o.def.tags.includes('child')) continue;
      const score = Math.max(0, r.trust) * Math.max(0, r.liking);
      if (score > 0.15 && (!best || score > best.score || (score === best.score && r.other < best.other))) best = { score, other: r.other };
    }
    return best ? this.homePlace(this.residents.get(best.other)!) : null;
  }

  /** The household of the open house a thing stands in (its room or yard), else null. */
  /** Where one stands to fill store `thing`: where one takes from it. */
  private storeAt(thing: string): string {
    // (A store one only fills, offering nothing to do at it (a keg): one stands by it.)
    const k = this.things.kindOf(thing);
    if (k.offers.length && offerSpots(k, k.offers[0]).length) return placeOfChance({ thing, offer: 0, spot: 0 });
    const th = this.things.get(thing);
    return `at:${th.x.toFixed(2)},${th.z.toFixed(2)}`;
  }

  private storeHouse(thing: string): string | null {
    const area = this.things.get(thing).area;
    for (const h of this.town.furnished().open.values()) if (h.room === area || h.yard === area) return h.household;
    return null;
  }

  /** An offer done (`activity`) in `area` takes from that house's stock; those of the house there see it run short. */
  private useStock(activity: string, area: string | undefined, t: number): void {
    for (const st of this.town.inn?.stocks ?? []) {
      if (!st.uses.includes(activity) || area === undefined) continue;
      const stores = this.things.find({ area }).filter((x) => x.kind === st.kind && x.state[st.state] !== undefined)
        .sort((a, b) => Number(b.state[st.state]) - Number(a.state[st.state]) || (a.id < b.id ? -1 : 1));
      const store = stores[0];
      if (!store) continue;
      const left = Math.max(0, Number(store.state[st.state]) - st.each);
      this.things.setState(store.id, { [st.state]: Math.round(left * 1000) / 1000 });
      if (left <= st.low) this.seeShort(store, st.what, t);
    }
  }

  /** Those of a store's house in its room see it is low (and know it until it is filled). */
  private seeShort(store: Thing, what: string, t: number): void {
    const house = this.storeHouse(store.id);
    const there = [...this.residents.values()].filter((r) => r.home.household === house && !this.captives.has(r.def.id)).map((r) => r.def.id)
      .filter((o) => { const v = this.people.get(o).now(t); return !v.walking && this.inArea(v.place, store.area); })
      .filter((o) => !this.believes(o, { predicate: 'short', args: { store: store.id } }, t));
    if (!there.length) return;
    this.note(`short:${store.id}:${Math.round(t * 60)}`, [{ predicate: 'short', args: { store: store.id, what } }], store.area ?? 'inn', t, there);
    for (const o of there) this.minded.add(o);
  }

  /** Is place `p` (a spot or a house) in `area` (a room or yard)? */
  private inArea(p: string, area: string | undefined): boolean {
    const m = SPOT.exec(p);
    return !!m && this.things.has(m[1]) && this.things.get(m[1]).area === area;
  }

  /** Is `who` at `place` (or in the same room, near) at `t`, not walking? */
  private isAt(who: string, place: string, t: number): boolean {
    const v = this.people.get(who).now(t);
    if (v.walking || this.captives.has(who)) return false;
    if (v.place === place) return true;
    const a = this.placeOf(place), b = this.placeOf(v.place);
    // (At home: in the house, or out in its yard at the work there, a few steps from the door.)
    const home = place.startsWith('home:') ? Number(place.slice(5)) : null;
    // (At a stall: one stands before it, its keeper behind it.)
    const stall = /^spot:(stall:[^|]+)\|/.exec(place)?.[1];
    if (stall !== undefined && v.place.startsWith(`spot:${stall}|`)) return true;
    return (a.inside ?? -1) === (b.inside ?? -2) || (home !== null && (b.inside === home || (b.yard === home && Math.hypot(a.x - b.x, a.z - b.z) < 25))) || (a.hidden === true && v.place === place);
  }

  /** Where one goes to find `r` at `t`: before their stall in market hours, if they keep one (all know who keeps which); else their house. */
  private whereToFind(r: Resident, t: number): string {
    const stall = this.stalls.get(r.def.id);
    return stall !== undefined && waresOut(t) ? `spot:${stall}|1|0` : this.homePlace(r);
  }

  /** Where one goes to ask around: the inn's notice board, or its door when its taproom is not laid out. */
  private askingPlace(): string {
    return this.troubleWorld().board()?.place ?? 'inn';
  }

  /** Who of a goal's concern it is about (`go_after:wenna` → wenna; `stand_by:asker/wenna` → wenna). */
  private aboutOf(_id: string, aim: string): string | null {
    const key = aim.slice(aim.indexOf(':') + 1);
    return key.includes('/') ? key.slice(key.indexOf('/') + 1) : key || null;
  }

  /** Others standing (not walking) within `r` metres of `place` at `t`, by id. */
  private nearby(id: string, place: string, t: number, r: number): string[] {
    const a = this.placeOf(place), out: string[] = [];
    for (const other of [...this.residents.keys()].sort()) {
      if (other === id || this.captives.has(other)) continue;
      const v = this.people.get(other).now(t);
      if (v.walking) continue;
      const b = this.placeOf(v.place);
      if (Math.hypot(a.x - b.x, a.z - b.z) <= r) out.push(other);
    }
    return out;
  }

  private sensors(t: number) {
    return [...this.residents.keys()].filter((id) => !this.absent(id, t)).map((id) => {
      const w = this.whereabouts(id, t);
      return { id, x: w.x, y: w.y, z: w.z, asleep: w.activity === 'sleep' };
    });
  }

  private senseAt(t: number): SenseWorld {
    return { light: this.world.light(t), clear: (ax, az, bx, bz) => this.town.sightClear(ax, az, bx, bz) };
  }

  /** At grid minute `t`: if a shower starts, those out in it notice. */
  private rainAt(t: number): void {
    this.told.add(t);
    const start = this.rainStart(t);
    if (start === null) return;
    for (const r of this.residents.values()) {
      const p = this.people.get(r.def.id), s = this.whereabouts(r.def.id, t);
      if (s.hidden) continue;
      p.notice({ id: `rain:${t}`, kind: 'rain', t, until: start });
      this.witnessWeather(r.def.id, s, t);
    }
  }

  /** Something happened at `src` at game minute `t` that people may see or hear (a fight, a stranger passing). */
  happen(h: Omit<Happening, 'time'>, src: Source, t: number, react?: { kind: string; until?: number; data?: Record<string, number | string> }): string[] {
    this.advance(t);
    return this.perceive(h, src, t, react);
  }

  /** Happening `h` recorded at `t` (the society already there), and witnessed by whoever sees or hears it at `src`. */
  private perceive(h: Omit<Happening, 'time'>, src: Source, t: number, react?: { kind: string; until?: number; data?: Record<string, number | string> }): string[] {
    this.community.record({ ...h, time: t });
    const got = perceivers(this.sensors(t), src, this.senseAt(t));
    for (const p of got) {
      this.community.witness(p.holder, h.id, { sense: p.sense, clarity: p.clarity, time: t });
      if (react) this.people.get(p.holder).notice({ id: `${h.id}:${p.holder}`, kind: react.kind, t, until: react.until, place: h.place, data: react.data });
    }
    return got.map((p) => p.holder);
  }

  /** Person `id` answers happening `hid` at `place` with `kind` (people/day.ts's reactions), as a witness of it would. */
  answerSeen(id: string, hid: string, kind: string, place: string, t: number): void {
    if (!this.residents.has(id)) return;
    this.advance(t);
    this.people.get(id).notice({ id: `${hid}:${id}`, kind, t, place });
  }

  /**
   * The hero speaks to person `id` at game minute `t`: they stop where they are to answer, and stay so until no word
   * has come for TALK_STAYS minutes (people/day.ts's `talk` reaction, one happening the whole talk long), then go back
   * to their day.
   */
  addressed(id: string, t: number, from?: { readonly x: number; readonly z: number }): void {
    if (!this.residents.has(id)) return;
    t = Math.max(t, this.time);
    this.advance(t);
    if (from) this.spokenFrom.set(id, { x: from.x, z: from.z });
    const person = this.people.get(id), on = this.talking.get(id);
    // Already answering: each word keeps them a few minutes more. (A second happening of the same weight would be
    // let go by their mind, and the first, run out, would send them back to their day between two words.)
    if (on && person.now(t).reaction === on.reaction) { on.until = t + TALK_STAYS; return; }
    const reaction = `talk:${id}:${Math.round(t * 60)}`;
    person.notice({ id: reaction, kind: 'talk', t, until: t + TALK_MOST, place: this.residents.get(id)!.def.home.town });
    // Heard at once: they answer now, not at the next step of the day.
    person.advance(t);
    if (person.now(t).reaction === reaction) this.talking.set(id, { reaction, until: t + TALK_STAYS });
    else this.talking.delete(id);
  }

  /** Those answering the hero: their talk happening, and when it is over unless the hero says more. */
  private readonly talking = new Map<string, { reaction: string; until: number }>();

  /** Where whoever spoke to each person last stood (world x, z): answering, they face them. */
  private readonly spokenFrom = new Map<string, { x: number; z: number }>();

  /** aims' World: where someone walking stands at `t` (`at:x,z`), so that a walk cut short stops there. */
  stopAt(_id: string, d: Doing, t: number): string {
    const way = this.wayBetween(d.from, d.place), span = d.arrive - d.began;
    const p = alongWay(way, this.alongPaced(way, span > 0 ? Math.min(1, Math.max(0, (t - d.began) / span)) : 1));
    return `at:${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  }

  /** Where person `id` is at game minute `t` (at or after the society's time; the body shows this). */
  whereabouts(id: string, t: number = this.time): Whereabouts {
    const view = this.people.get(id).now(t);
    const act = this.actAt(view);
    const to = this.placeOf(view.place);
    if (view.walking) {
      const way = this.wayBetween(view.from, view.place), along = this.alongPaced(way, view.progress);
      const p = alongWay(way, along), y = this.groundAt(p.x, p.z, to);
      return { x: p.x, y, z: p.z, yaw: Math.atan2(-p.dx, -p.dz), walking: true, way, along, act, posture: 'stand', hidden: false, activity: view.activity, view };
    }
    const by = view.reaction?.startsWith('talk:') ? this.spokenFrom.get(id) : undefined;
    const yaw = by && Math.hypot(by.x - to.x, by.z - to.z) > 0.3 ? Math.atan2(to.x - by.x, to.z - by.z) : to.yaw;
    // (Held by raiders: on their knees, bound, facing out from the camp's middle; src/render/captives.ts draws the stake and the fire.)
    if (view.activity === 'held') { const h = this.heldYaw(id); return { x: to.x, y: to.y, z: to.z, yaw: h ?? yaw, walking: false, act, posture: 'kneel', hidden: false, activity: view.activity, view }; }
    // (Gone up to the hero from indoors, to ask or to thank, or out with them, or just leaving them: out of the door at
    // the hero's side, seen. One asked along in the inn's taproom was kept hidden in it, and walked nowhere with the hero.)
    const out = OUT_WITH_HERO.has(view.activity);
    return { x: to.x, y: to.y, z: to.z, yaw, walking: false, act, posture: out ? 'stand' : to.posture, hidden: !out && !!to.hidden, activity: view.activity, view };
  }

  /**
   * Everything about the people as plain data, to save or move. `share`: it shares records with the living minds
   * (much quicker for a large town), so it must be used up (packed, written) before the society moves on.
   */
  snapshot(opts: { share?: boolean } = {}): SocietySnapshot {
    return {
      t: this.time, lore: true, community: this.community.snapshot(this.time, opts), people: this.people.snapshot() as Record<string, unknown>, things: this.things.snapshot(),
      hires: Object.fromEntries([...this.hires].sort((a, b) => (a[0] < b[0] ? -1 : 1))), ...(this.troubles ? { troubles: this.troubles.snapshot() } : {}),
      ...(this.adventurers.size || this.retired.size || this.withHero.size ? { calling: {
        withHero: [...this.withHero].sort(),
        adventurers: Object.fromEntries([...this.adventurers].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, { ...v }])),
        retired: Object.fromEntries([...this.retired].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
        outings: Object.fromEntries([...this.outings].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, { ...v }])),
        parties: Object.fromEntries([...this.parties].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, { ...v, members: [...v.members] }])),
      } } : {}),
      ...(this.outbox.size ? { word: Object.fromEntries([...this.outbox].sort((a, b) => (a[0] < b[0] ? -1 : 1))) } : {}),
      ...(this.troubled || this.minded.size ? { goals: { held: Object.fromEntries([...this.captives].sort((a, b) => (a[0] < b[0] ? -1 : 1))), troubled: this.troubled, minded: [...this.minded].sort(), ...(this.repaid.size ? { repaid: [...this.repaid].sort() } : {}) } } : {}),
    };
  }

  /** What the troubles (lost things, notices) see of the society. */
  private troubleWorld(): TroubleWorld {
    return {
      seed: this.seed, things: this.things, community: this.community,
      people: () => [...this.residents.values()].filter((r) => !this.visitors.has(r.def.id)),
      outdoors: (id, t) => {
        const w = this.whereabouts(id, t);
        if (w.hidden || this.underRoof(w.x, w.z)) return null;
        return { x: w.x, y: w.y, z: w.z, walking: w.walking };
      },
      placeNow: (id, t) => { const v = this.people.get(id).now(t); return v.walking ? null : v.place; },
      homeOf: (id) => this.homePlace(this.residents.get(id)!),
      light: (t) => this.world.light(t),
      board: () => {
        const inn = [...this.town.furnished().open.values()].find((h) => h.building.kind === 'inn');
        const board = inn && this.things.find({ area: inn.room }).find((x) => this.things.kindOf(x).offers.some((o) => o.activity === 'read the notices'));
        if (!board) return null;
        const offer = this.things.kindOf(board).offers.findIndex((o) => o.activity === 'read the notices');
        return { thing: board, place: placeOfChance({ thing: board.id, offer, spot: 0 }) };
      },
      happen: (h, src, t) => this.perceive(h, src, t),
      busy: () => this.busy(),
      hired: () => this.hires,
      hire: (id, tag, household) => { const had = this.hires.get(id) ?? []; this.hires.set(id, [...new Set([...had, tag, household])]); },
      shown: (household) => {
        const h = [...this.town.furnished().open.values()].find((x) => x.household === household);
        // (What stands there, not every mug left on its tables: a night's mugs would crowd the hearth out of mind.)
        return h ? this.things.find({ area: h.room }).filter((x) => x.on === undefined).flatMap((x) => sightOf(this.things, x.id)) : [];
      },
      householdOf: (id) => this.residents.get(id)!.home.household,
    };
  }

  /**
   * The open houses with work their own group does that piles up (an offer `by` a group that clears what is left: the
   * inn's mugs): its place, its keeper (the first who lives there and belongs to the group), and what now waits.
   */
  private busy(): { place: string; head: string; household: string; tag: string; backlog: number }[] {
    const out: { place: string; head: string; household: string; tag: string; backlog: number }[] = [];
    for (const h of this.town.furnished().open.values()) {
      let tag: string | undefined, backlog = 0;
      for (const x of this.things.find({ area: h.room })) {
        for (const o of this.things.kindOf(x).offers) {
          if (o.by === undefined || o.clears === undefined) continue;
          tag ??= tagsNamed(o.by)[0];
          backlog += this.things.find({ on: x.id }).filter((y) => this.things.is(y, o.clears!)).length;
        }
      }
      const head = tag && [...this.residents.values()].find((r) => r.home === h && r.def.tags.includes(tag!));
      if (head) out.push({ place: this.homePlace(head), head: head.def.id, household: h.household, tag: tag!, backlog });
    }
    return out;
  }

  /** What `id` is to the things' offers: who they are, and what they took on. */
  private userOf(id: string): Resident['user'] {
    // (What they took on: the group's tag, and the household they work for, whose things are theirs to use.)
    const r = this.residents.get(id)!, more = this.hires.get(id);
    if (!more) return r.user;
    return { ...r.user, tags: [...r.user.tags!, ...more.filter((x) => !x.startsWith('household:'))], groups: [...r.user.groups!, ...more.filter((x) => x.startsWith('household:'))] };
  }

  /** Is (x, z) under a house's roof (inside its walls)? */
  private underRoof(x: number, z: number): boolean {
    for (const b of this.town.plan.buildings) {
      if (Math.abs(b.cx - x) > b.hu + b.hv || Math.abs(b.cz - z) > b.hu + b.hv) continue;
      const [u, v] = toLocalOf(b, x, z);
      if (Math.abs(u) < b.hu && Math.abs(v) < b.hv) return true;
    }
    return false;
  }

  // ---- places and ways

  /** The home place of person `id` (their house's, or the road they live on). */
  homePlaceOf(id: string): string { return this.homePlace(this.residents.get(id)!); }

  private homePlace(r: Resident): string {
    if ('road' in r.home) return r.home.road;
    return `home:${r.home.building.id}`;
  }

  /** Where a place is. */
  placeOf(place: string): Spot {
    return once(this.places, place, () => this.locate(this.legacy(place)));
  }

  /**
   * A place as a game saved before the market and the well were things names it (`well:3`, `market`): that spot of
   * theirs now (or the first). Every other place as it is.
   */
  private legacy(place: string): string {
    const m = /^(well|market)(?::(\d+))?$/.exec(place);
    const thing = m && this.square.find((x) => this.things.is(x, m[1]));
    if (!thing) return place;
    // (The well's n-th place, the market's n-th circle.)
    const k = this.things.kindOf(thing), n = Number(m![2] ?? 0), many = k.offers.length > 2;
    return placeOfChance({ thing, offer: many ? n % k.offers.length : 0, spot: many ? 0 : n % offerSpots(k, k.offers[0]).length });
  }

  /**
   * Can one stand at spot `spot` of offer `offer` of thing `thing`? Out of doors not in a wall, a stall or a fence, nor
   * among those round another of the town's places that reaches less far (the market's circles keep clear of those
   * waiting at the well).
   */
  private standable(thing: string, offer: number, spot: number): boolean {
    return once(this.clear, `${thing}|${offer}|${spot}`, () => {
      const p = this.placeOf(placeOfChance({ thing, offer, spot }));
      if (p.inside !== undefined || !this.things.is(thing, 'outdoors')) return true;
      if (this.town.solid(p.x, p.z, 0.35) || this.town.fixtureAt(p.x, p.z, 0.35)) return false;
      // (The tighter keeps the wider off, by a good stride, so that a circle talking is not taken for the queue at the
      // well: the well's ring stays clear of the market's circles, not the other way.)
      const reach = (id: string) => { const k = this.things.kindOf(id); return Math.max(0, ...k.offers.flatMap((o) => offerSpots(k, o).map((q) => Math.hypot(q.x, q.z)))); };
      for (const other of this.square) {
        const t = this.things.get(other);
        if (other !== thing && reach(other) < reach(thing) && Math.hypot(p.x - t.x, p.z - t.z) < reach(other) + 1.5) return false;
      }
      return true;
    });
  }

  /**
   * Is a spot `place` where someone other than `id` already is, or is on the way to, at `t`: another place that comes
   * to the same floor (within APART of it, in the same room)? Two are never given one seat.
   */
  private heldByOther(id: string, place: string, t: number): boolean {
    const p = this.placeOf(place);
    if (p.inside === undefined) return false;
    if (!this.held || this.held.t !== t) {
      const at: { x: number; z: number; inside: number; who: string; place: string }[] = [];
      for (const other of this.residents.keys()) {
        if (this.captives.has(other)) continue;
        const v = this.people.get(other).now(t);
        if (!SPOT.test(v.place)) continue;
        const q = this.placeOf(v.place);
        if (q.inside !== undefined) at.push({ x: q.x, z: q.z, inside: q.inside, who: other, place: v.place });
      }
      this.held = { t, at };
    }
    // (The very place too: one who has done there and waits on where they are holds it, though no longer as its user.)
    return this.held.at.some((q) => q.who !== id && q.inside === p.inside && Math.hypot(q.x - p.x, q.z - p.z) < APART);
  }

  /** Where everyone is or is going indoors at a time (`heldByOther`), made anew when the time moves or someone sets out. */
  private held: { t: number; at: { x: number; z: number; inside: number; who: string; place: string }[] } | null = null;

  /** Which spots one can stand at (`standable`), by thing, offer and spot. */
  private readonly clear = new Map<string, boolean>();

  private locate(place: string): Spot {
    // A spot on a way, where a walk was cut short (`stopAt`): in whichever house's room or yard it lies.
    const at = AT.exec(place);
    if (at) return this.spotAt(Number(at[1]), Number(at[2]));
    const m = SPOT.exec(place);
    if (m) {
      const thing = this.things.get(m[1]), kind = this.things.kindOf(thing), offer = kind.offers[Number(m[2])];
      const spot = offerSpots(kind, offer)[Number(m[3])];
      const pose = this.poseOf(thing, kind, offer, Number(m[3]));
      const houses = [...this.town.furnished().open.values()];
      const house = houses.find((h) => h.room === thing.area), yard = houses.find((h) => h.yard === thing.area)?.building ?? this.shutYard(thing.area);
      // A meal at a table is eaten sitting: on the stool drawn up at that place (each place its own stool).
      if ((offer.activity === 'eat' || offer.activity === 'mend' || offer.activity === 'drink') && spot?.posture !== 'sit') {
        const seat = this.seatAt(thing, kind, offer, Number(m[3]));
        if (seat) return { ...seat, ...(house ? { inside: house.building.id } : {}), ...(yard ? { yard: yard.id } : {}) };
      }
      // Up the stairs to the rooms above (not laid out): gone from sight at their foot.
      if (this.things.is(thing, 'upstairs')) return { x: pose.x, y: thing.y, z: pose.z, yaw: pose.yaw, posture: 'stand', hidden: true, ...(house ? { inside: house.building.id } : {}) };
      const posture = spot?.posture === 'lean' ? 'stand' : (spot?.posture ?? 'stand');
      const surface = (posture === 'sit' || posture === 'lie') && kind.size ? { surface: thing.y + seatTop(kind) } : {};
      // (Ground one stands on, the market's or about the well, has no top for the hands; its floor is where one stands:
      // the town's paving, a step, else the land.)
      // A thing hung on a wall (the notice board, the pegs) or laid on another: one stands on the floor before it, not
      // at its height.
      const ground = this.things.is(thing, 'ground'), raised = kind.place?.stand === 'hang' || thing.on !== undefined;
      const work = posture === 'stand' && kind.size && !ground ? { work: { x: thing.x, y: thing.y + kind.size.h, z: thing.z } } : {};
      const y = (ground && !house) || raised ? this.town.stand(pose.x, pose.z) ?? this.world.height(pose.x, pose.z) : thing.y;
      return { x: pose.x, y, z: pose.z, yaw: pose.yaw, posture, ...surface, ...work, ...(house ? { inside: house.building.id } : {}), ...(yard ? { yard: yard.id } : {}) };
    }
    const plan = this.town.plan;
    if (place.startsWith('home:')) {
      const h = this.town.openHouse(Number(place.slice(5)));
      // A shut house: in at its door, out of sight.
      if (!h) {
        const b = plan.buildings[Number(place.slice(5))];
        return { x: b.door[0], y: this.world.height(b.door[0], b.door[1]), z: b.door[1], yaw: 0, posture: 'stand', hidden: true, door: b.id };
      }
      // Just inside the doorway, looking out.
      const S = h.plan.storeys[0], [x, z] = toWorldOf(h.building, 0, S.b0 + 0.9);
      return { x, y: h.building.floorY + S.y, z, yaw: Math.atan2(h.building.vx, h.building.vz), posture: 'stand', inside: h.building.id };
    }
    if (place.startsWith('road:')) {
      // Where the road there leaves the settlement's ground: gone down it, out of sight.
      const to = place.slice(5), at = this.world.travel?.exit(this.town.decision.id, to);
      const [cx, cz] = plan.centre, x = at?.x ?? cx, z = at?.z ?? cz;
      return { x, y: this.world.height(x, z), z, yaw: Math.atan2(cx - x, cz - z) + Math.PI, posture: 'stand', hidden: true };
    }
    if (place === 'inn') {
      const b = plan.buildings.find((x) => x.kind === 'inn') ?? plan.buildings[0];
      return { x: b.door[0], y: this.world.height(b.door[0], b.door[1]), z: b.door[1], yaw: 0, posture: 'stand', hidden: true };
    }
    throw new Error(`society: no place "${place}"`);
  }

  /**
   * The stool drawn up at place `spot` of a table's meal: the table's places take the seats round it nearest first,
   * in order, each its own. Seated there facing the table, the table's top before them. Null when no seat is near.
   */
  private seatAt(table: Thing, kind: ReturnType<Things['kindOf']>, offer: ReturnType<Things['kindOf']>['offers'][number], spot: number): Spot | null {
    const seats = this.things.find({ area: table.area }).filter((t) => this.things.is(t, 'seat') && Math.hypot(t.x - table.x, t.z - table.z) < 1.6);
    // A seat takes one sitter every SITTER metres along it (a stool one, a long bench three); a place takes the nearest
    // free one, in order, each its own.
    const taken = new Set<string>();
    let mine: { seat: Thing; u: number } | null = null;
    for (let i = 0; i <= spot && i < offerSpots(kind, offer).length; i++) {
      const p = this.poseOf(table, kind, offer, i);
      let best: { seat: Thing; u: number; d: number; key: string } | null = null;
      for (const t of seats) {
        const w = this.things.kindOf(t).size?.w ?? 0.4, c = Math.cos(t.yaw), sn = Math.sin(t.yaw);
        // Along the seat (its width: the thing's local x) where the place is, to whole sitters' widths.
        const room = Math.max(0, Math.floor((w + 0.05) / SITTER) - 1) * SITTER / 2;
        const along = (p.x - t.x) * c - (p.z - t.z) * sn;
        const u = Math.max(-room, Math.min(room, Math.round((along + room) / SITTER) * SITTER - room));
        const sx = t.x + u * c, sz = t.z - u * sn, key = `${t.id}@${u.toFixed(2)}`;
        if (taken.has(key)) continue;
        const d = Math.hypot(sx - p.x, sz - p.z);
        if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) < 1e-9 && key < best.key)) best = { seat: t, u, d, key };
      }
      if (!best) return null;
      taken.add(best.key);
      if (i === spot) mine = best;
    }
    if (!mine) return null;
    const t = mine.seat, sk = this.things.kindOf(t), top = kind.size ? table.y + kind.size.h : table.y + 0.75;
    const x = t.x + mine.u * Math.cos(t.yaw), z = t.z - mine.u * Math.sin(t.yaw);
    // Facing the table square from the seat (a bench's sitters side by side, not all turned to its middle).
    const across = (sk.size?.w ?? 0) > 2 * SITTER ? Math.atan2(-Math.sin(t.yaw), -Math.cos(t.yaw)) : Math.atan2(table.x - x, table.z - z) + Math.PI;
    const wx = x + Math.sin(t.yaw) * 0.45, wz = z + Math.cos(t.yaw) * 0.45;
    return {
      x, y: t.y, z, yaw: across, posture: 'sit',
      surface: t.y + (sk.size ? seatTop(sk) : 0.45), work: (sk.size?.w ?? 0) > 2 * SITTER ? { x: wx, y: top, z: wz } : { x: table.x, y: top, z: table.z },
    };
  }

  /** A spot's pose as a walker stands there (the walker faces −z at yaw 0; a thing's spot faces +z at yaw 0). */
  private poseOf(thing: { x: number; z: number; yaw: number }, kind: ReturnType<Things['kindOf']>, offer: ReturnType<Things['kindOf']>['offers'][number], spot: number) {
    const s = offerSpots(kind, offer)[spot], c = Math.cos(thing.yaw), sn = Math.sin(thing.yaw);
    const x = thing.x + s.x * c + s.z * sn, z = thing.z - s.x * sn + s.z * c;
    // Facing the thing's middle unless the spot says its own way.
    const face = s.yaw !== undefined ? thing.yaw + Math.PI + s.yaw : Math.atan2(thing.x - x, thing.z - z);
    return { x, z, yaw: face + Math.PI };
  }

  /** The shut houses' yards (`furnish.layYard`), by area: the building each is round. */
  private yards: Map<string, TownBuilding> | null = null;

  /** The shut house whose yard `area` is (undefined: none). */
  private shutYard(area: string | undefined): TownBuilding | undefined {
    if (area === undefined) return undefined;
    this.yards ??= new Map(this.town.plan.buildings.map((b) => [`${b.kind}:${this.town.decision.id}#${b.id}:yard`, b]));
    return this.yards.get(area);
  }

  /** The way from one place to another: out of a house by its doorway, along the streets, in at the other's. */
  wayBetween(from: string, to: string): number[] {
    const key = `${from}>${to}`;
    const had = this.walks.get(key);
    if (had) return had;
    const way = this.wayOf(this.placeOf(from), this.placeOf(to), from === 'inn', to === 'inn');
    this.walks.set(key, way);
    return way;
  }

  /**
   * The way from a point (world x, z; where a body stands that the day put elsewhere) to place `to`: out of the open
   * house it stands in by the doorway (or across its room round what stands in it), along the streets, in at the other's.
   */
  wayFrom(x: number, z: number, to: string): number[] {
    return this.wayOf(this.spotAt(x, z), this.placeOf(to), false, to === 'inn');
  }

  /** Whether the point (world x, z) is in an open house's room. */
  insideAt(x: number, z: number): boolean { return this.houseRoomAt(x, z) !== undefined; }

  /** The open house whose room the point (world x, z) lies in (its number; undefined: out of doors). */
  houseRoomAt(x: number, z: number): number | undefined { return this.spotAt(x, z).inside; }

  /** A point (world x, z) as a spot: in the open house whose room it lies in, or by whose walls (its yard). */
  private spotAt(x: number, z: number): Spot {
    let inside: number | undefined, yard: number | undefined;
    for (const [id, h] of this.town.furnished().open) {
      const [u, v] = toLocalOf(h.building, x, z);
      if (Math.abs(u) < h.building.hu && Math.abs(v) < h.building.hv) inside = id;
      // Close by its walls outside (under a window, at its back): the way goes round it to the street.
      else if (Math.abs(u) < h.building.hu + 2 && Math.abs(v) < h.building.hv + 2) yard = id;
    }
    const a: Spot = { x, y: 0, z, yaw: 0, posture: 'stand', ...(inside !== undefined ? { inside } : yard !== undefined ? { yard } : {}) };
    return { ...a, y: this.groundAt(x, z, a) };
  }

  /** The way from spot `a` to spot `b` (`innA`, `innB`: the inn's door, reached up its steps). */
  private wayOf(a: Spot, b: Spot, innA: boolean, innB: boolean): number[] {
    if (a.inside !== undefined && a.inside === b.inside) return this.inRoom(a.inside, a, b);
    // (The inn's door is reached up its steps, as a house's is: from the foot of the flight.)
    const out = a.inside !== undefined ? this.toDoor(a.inside, a, true) : innA ? this.innSteps(true) : a.door !== undefined ? this.atDoor(a.door, true) : [a.x, a.z];
    const into = b.inside !== undefined ? this.toDoor(b.inside, b, false) : innB ? this.innSteps(false) : b.door !== undefined ? this.atDoor(b.door, false) : [b.x, b.z];
    // Out of doors round every house the way would cut through: the streets' ways onto and off them, and straight
    // across where no street is nearer (out to the fields), go round the houses' corners, not into their walls.
    // (Round the well and the stalls first, then the houses: a way round a stall never goes into a house's wall.)
    // (Far out of the town, out to a camp on the land: the town's ways to its edge on that side, and on over the open
    // land from there; the streets' grid searched that far out costs seconds and finds nothing better.)
    const [ox, oz] = this.inTown(out[out.length - 2], out[out.length - 1]), [ix, iz] = this.inTown(into[0], into[1]);
    let street = this.ways.route(ox, oz, ix, iz);
    for (const f of this.town.plan.fixtures) if (ROUNDED[f.kind]) street = this.roundFixture(f, ROUNDED[f.kind], street);
    const cleared = this.ways.clear(street);
    // (Out on the open land: round the water and over the bridges, by the land's ground: world/ground.ts.)
    const ground = this.town.ground, n = out.length;
    const from = ox !== out[n - 2] || oz !== out[n - 1] ? [...out, ...ground.way(out[n - 2], out[n - 1], ox, oz).slice(0, -2)] : out.slice(0, -2);
    const to = ix !== into[0] || iz !== into[1] ? [...ground.way(ix, iz, into[0], into[1]), ...into.slice(2)] : into.slice(2);
    return [...from, ...cleared, ...to];
  }

  /** How far from the town's middle its houses reach, and a margin of fields round them (m). */
  private get townReach(): number {
    if (this.reach === undefined) {
      const [cx, cz] = this.town.plan.centre;
      this.reach = Math.max(0, ...this.town.plan.buildings.map((b) => Math.hypot(b.cx - cx, b.cz - cz) + b.hu + b.hv)) + TOWN_FIELDS;
    }
    return this.reach;
  }
  private reach: number | undefined;

  /** The point (x, z), or where the line to it from the town's middle leaves the town, if it lies further out. */
  private inTown(x: number, z: number): [number, number] {
    const [cx, cz] = this.town.plan.centre, d = Math.hypot(x - cx, z - cz), r = this.townReach;
    return d <= r ? [x, z] : [cx + ((x - cx) / d) * r, cz + ((z - cz) / d) * r];
  }

  /**
   * `way` taken round fixture `w` (a well, a stall; half sizes `half`) where it cuts across it: the lanes' own bends
   * that fall in it dropped (the market's lanes cross where the well stands), and each leg through it round its
   * corners, a body's breadth clear.
   */
  private roundFixture(w: { readonly x: number; readonly z: number; readonly yaw: number }, half: readonly [number, number], way: number[]): number[] {
    const c = Math.cos(w.yaw), n = Math.sin(w.yaw), H = half[0] + 0.15, V = half[1] + 0.15;
    const local = (x: number, z: number): [number, number] => [(x - w.x) * c + (z - w.z) * n, -(x - w.x) * n + (z - w.z) * c];
    // (A way none of whose legs comes near enough to touch it is left as it is: the dearest case, and the commonest.)
    const touch = Math.hypot(H, V) + 0.5;
    let near = false;
    for (let i = 2; i < way.length && !near; i += 2) near = pointToSeg(w.x, w.z, way[i - 2], way[i - 1], way[i], way[i + 1]) < touch;
    if (!near) return way;
    const pts: number[] = [];
    for (let i = 0; i < way.length; i += 2) {
      const [u, v] = local(way[i], way[i + 1]);
      if (i === 0 || i === way.length - 2 || Math.abs(u) > H + 0.2 || Math.abs(v) > V + 0.2) pts.push(way[i], way[i + 1]);
    }
    const out = [pts[0], pts[1]];
    for (let i = 2; i < pts.length; i += 2) {
      const [ax, az] = local(pts[i - 2], pts[i - 1]), [bx, bz] = local(pts[i], pts[i + 1]);
      for (const [u, v] of roundBox(ax, az, bx, bz, H, V)) out.push(w.x + u * c - v * n, w.z + u * n + v * c);
      out.push(pts[i], pts[i + 1]);
    }
    return out;
  }

  /** From a shut house's door out to the foot of its steps before it (`out`), or from there in at the door. */
  private atDoor(id: number, out: boolean): number[] {
    const b = this.town.plan.buildings[id], door = [b.door[0], b.door[1]];
    const before = worldPath(b, [0, Math.min(-b.hv - 1.2, this.flightFoot(b))]);
    return out ? [...door, ...before] : [...before, ...door];
  }

  /** Across a room round what stands in it. */
  private inRoom(id: number, a: Spot, b: Spot): number[] {
    // (The same two spots' way across the room serves every walk between them: worked out once.)
    return once(this.across, `${id}|${a.x},${a.z}|${b.x},${b.z}`, () => this.roomWay(id, a, b));
  }

  /** Ways across a room between two spots (`inRoom`), by house and spots. */
  private readonly across = new Map<string, number[]>();

  private roomWay(id: number, a: Spot, b: Spot): number[] {
    const h = this.town.openHouse(id)!;
    const p = roomWayOf(h.plan, toLocalOf(h.building, a.x, a.z), toLocalOf(h.building, b.x, b.z));
    if (!p) return [a.x, a.z, b.x, b.z];
    return worldPath(h.building, p);
  }

  /** From a spot in a room out through its doorway to the step before it (`out`), or the other way. */
  private toDoor(id: number, s: Spot, out: boolean): number[] {
    // (The same spot's way to its door serves every walk from it or to it: worked out once.)
    return once(this.doors, `${id}|${s.x},${s.z}|${out}`, () => this.doorWay(id, s, out));
  }

  /** Each spot's way to its house's door (`toDoor`), by house, spot and direction. */
  private readonly doors = new Map<string, number[]>();

  private doorWay(id: number, s: Spot, out: boolean): number[] {
    const h = this.town.openHouse(id)!, b = h.building, plan: InteriorPlan = h.plan;
    const doorstep: [number, number] = [0, -b.hv - 1.2];
    const p = roomWayOf(plan, out ? toLocalOf(b, s.x, s.z) : doorstep, out ? doorstep : toLocalOf(b, s.x, s.z));
    const local = p ?? (out ? [...toLocalOf(b, s.x, s.z), ...doorstep] : [...doorstep, ...toLocalOf(b, s.x, s.z)]);
    // Straight down the steps before the door and off them (or straight up them): never onto the floor from the side
    // of the flight, a man's height up from the ground beside it.
    const foot = this.flightFoot(b);
    if (foot < doorstep[1]) { if (out) local.push(0, foot); else local.unshift(0, foot); }
    return worldPath(b, local);
  }

  /** From the inn's door down its steps to their foot (`out`), or up them to it. */
  private innSteps(out: boolean): number[] {
    const b = this.town.plan.buildings.find((x) => x.kind === 'inn') ?? this.town.plan.buildings[0];
    const foot = worldPath(b, [0, this.flightFoot(b)]), door = [b.door[0], b.door[1]];
    return out ? [...door, ...foot] : [...foot, ...door];
  }

  /** Where the steps before house `b`'s door end on the ground (local v, along the door's middle), a pace off them. */
  private flightFoot(b: TownBuilding): number {
    const out = buildingEntrance(b).floors.filter((f) => f.u0 <= 0 && f.u1 >= 0).reduce((m, f) => Math.min(m, f.v0), -b.hv - 0.7);
    return out - 0.5;
  }

  private groundAt(x: number, z: number, near: Spot): number {
    return this.town.stand(x, z) ?? (near.inside !== undefined && Math.hypot(near.x - x, near.z - z) < 1 ? near.y : this.gridHeight(x, z));
  }

  /** The land's height at each corner of a GROUND_CELL grid, by corner, as asked for. */
  private readonly corners = new Map<number, number>();

  /**
   * The land's height at (x, z) between the grid's corners (within a centimetre or so of world.height on the town's
   * gentle ground): where someone walking is, asked every frame for everyone, and the land's own height is dear.
   */
  private gridHeight(x: number, z: number): number {
    const fx = x / GROUND_CELL, fz = z / GROUND_CELL, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const heightOf = (a: number, b: number) => {
      const k = (a + 32768) * 65536 + (b + 32768);
      let y = this.corners.get(k);
      if (y === undefined) this.corners.set(k, y = this.world.height(a * GROUND_CELL, b * GROUND_CELL));
      return y;
    };
    return (heightOf(i, j) * (1 - u) + heightOf(i + 1, j) * u) * (1 - v) + (heightOf(i, j + 1) * (1 - u) + heightOf(i + 1, j + 1) * u) * v;
  }

  // ---- helpers

  /** How many times `id` set about something at each place in the last three hours (from their own log). */
  private lately(id: string, t: number): Map<string, number> {
    const out = new Map<string, number>();
    for (const e of this.people.get(id).snapshot().log) {
      // (Taken up again after a word on the way is the same go, not another.)
      if (e.what === 'do' && e.place && e.t > t - 180) { const k = this.placeKind(e.place); out.set(k, (out.get(k) ?? 0) + 1); }
    }
    return out;
  }

  /** What the body does at a view's place (read from the place, so a restored day shows the same). */
  private actAt(v: View): Act {
    const m = SPOT.exec(v.place);
    if (m && this.things.has(m[1])) {
      const offer = this.things.kindOf(m[1]).offers[Number(m[2])];
      const o = offer && OFFERED[offer.activity];
      if (o && o.activity === v.activity) return o.act;
    }
    if (v.activity === 'held') return 'bound';
    return v.activity === 'market' || v.activity === 'greet' ? 'talk' : 'idle';
  }

  /**
   * A place as what one did lately counts it: a spot of the town's own places (the well, the market) as that place,
   * whichever spot it was (one wants water once a morning, whichever side of the well one stood at); else itself.
   */
  private placeKind(place: string): string {
    const m = SPOT.exec(this.legacy(place));
    return m && this.square.includes(m[1]) ? `${m[1]}|${m[2]}` : place;
  }

  private chanceOf(d: Doing, t: number): Chance | null {
    const m = SPOT.exec(d.place);
    if (!m || !d.opportunity.thing) return null;
    const s = this.placeOf(d.place);
    return { thing: m[1], activity: '', offer: Number(m[2]), spot: Number(m[3]), x: s.x, z: s.z, yaw: s.yaw, posture: s.posture, minutes: Math.max(1, d.end - t), value: 0, distance: 0, lawful: true } as Chance;
  }

  private userAt(id: string, c: Chance): User {
    return { ...this.userOf(id), x: c.x, z: c.z };
  }

  /** Rain over a home at a time, on the rain grid. */
  private rainOn(x: number, z: number, t: number): number {
    return this.world.rain(x, z, Math.floor(t / RAIN_STEP) * RAIN_STEP);
  }

  /** If a shower starts at `t` (raining now, not the step before) over the town: when it ends; else null. */
  private rainStart(t: number): number | null {
    const [x, z] = this.town.plan.centre;
    if (this.world.rain(x, z, t) < RAINING || this.world.rain(x, z, t - RAIN_STEP) >= RAINING) return null;
    let end = t + RAIN_STEP;
    while (end < t + RAIN_AHEAD && this.world.rain(x, z, end) >= RAINING) end += RAIN_STEP;
    return end;
  }

  private witnessWeather(id: string, s: Whereabouts, t: number): void {
    const hid = `sky:${Math.round(t)}`;
    if (!this.seen.has(hid)) {
      this.seen.add(hid);
      this.community.record({ id: hid, time: t, atoms: [{ predicate: 'weather_at', args: { place: this.town.decision.id, kind: 'rain' } }], kind: 'weather', place: this.town.decision.id });
    }
    this.community.witness(id, hid, { sense: 'sight', time: t, clarity: s.view.walking ? 1 : 0.8 });
  }

  // ---- travellers (plan 3e, people/travel.ts)

  /** Those from other settlements who come here now and then. */
  private readonly visitors = new Set<string>();
  /** What travellers took with them from here, by `wordKey`, for where they went. */
  private readonly outbox = new Map<string, CarriedWord>();

  /** What a traveller took with them from here (`wordKey`), or null. */
  word(key: string): CarriedWord | null {
    return this.outbox.get(key) ?? null;
  }

  /** Is `id` one of those who come here from elsewhere? */
  isVisitor(id: string): boolean { return this.visitors.has(id); }

  /** Is `id` not here at `t`: gone down the road (a journey), or one from elsewhere not come yet? */
  absent(id: string, t: number): boolean {
    const v = this.people.get(id).now(t);
    return !v.walking && v.place.startsWith('road:');
  }

  /** What one from elsewhere may do here: while staying (plan 3e), sit at the inn; else whatever they do, down their road. */
  private visitorsChances(id: string, r: Resident, t: number): Opportunity[] {
    const home = this.homePlace(r), out: Opportunity[] = [];
    const trip = this.world.travel?.onTrip(id, t);
    if (trip && trip.to === this.town.decision.id && trip.arrive <= t && t < trip.depart) out.push({ activity: 'visit', place: this.visitPlace(id, t), minutes: 60, data: { act: 'sit' } });
    out.push(
      { activity: 'sleep', place: home, minutes: 60, relieves: { rest: 0.15 }, data: { act: 'sleep' } },
      { activity: 'eat', place: home, minutes: 30, relieves: { hunger: 0.6, company: 0.08 }, data: { act: 'eat' } },
      { activity: 'work', place: home, minutes: 45, relieves: { work: 0.11 }, costs: { rest: 0.02, hunger: 0.03 }, data: { act: 'idle' } },
      { activity: 'rest', place: home, minutes: 30, relieves: { rest: 0.05 }, data: { act: 'sit' } },
      { activity: 'shelter', place: home, minutes: 30, data: { act: 'idle' } },
      { activity: 'flee', place: home, minutes: 40, data: { act: 'idle' } },
    );
    return out;
  }

  /** Where one staying here from elsewhere sits: a free place to drink in the taproom, else in at the inn's door. */
  private visitPlace(id: string, t: number): string {
    if (!this.innOpen) return 'inn';
    const inn = [...this.town.furnished().open.values()].find((h) => h.building.kind === 'inn')!;
    const among = this.things.find({ area: inn.room }).map((x) => x.id);
    const free = chances(this.things, { ...this.userOf(id), x: 0, z: 0 }, { t, among, trespass: false })
      .filter((c) => OFFERED[c.activity]?.activity === 'inn' && OFFERED[c.activity]?.act === 'sit' && !this.heldByOther(id, placeOfChance(c), t))
      .sort((a, b) => (a.thing < b.thing ? -1 : a.thing > b.thing ? 1 : a.offer - b.offer || a.spot - b.spot));
    // (Which free seat turns from person to person, so two travellers do not make for the same bench.)
    const c = free[Math.floor(hashToFloat(deriveSeed(this.seed, 'visit-seat', id, Math.round(t))) * free.length)];
    return c ? placeOfChance(c) : 'inn';
  }

  /** The times `trip` brings something about here: setting out and home (its people), coming, talks and leaving (others). */
  private tripTimes(trip: Trip): number[] {
    const here = this.town.decision.id;
    if (trip.home === here) return [trip.leave, trip.back];
    if (trip.to !== here) return [];
    const out = [trip.arrive, trip.depart];
    for (let t = trip.arrive + VISIT_TALK; t < trip.depart; t += VISIT_TALK) out.push(t);
    return out;
  }

  /** At `t`, what `trip` brings about here. */
  private tripAt(trip: Trip, t: number): void {
    const here = this.town.decision.id, travel = this.world.travel!, who = trip.who;
    if (!this.residents.has(who)) return;
    if (trip.home === here) {
      if (t === trip.leave) {
        // What they know goes with them; they go down the road, and are gone until they are back.
        this.outbox.set(wordKey(trip, 'out'), this.community.carried(who, t, { from: here, keep: (a) => TRAVELS.has(a.predicate) }));
        this.forgetOldWord(t);
        this.onTheRoad(trip, t);
      }
      if (t === trip.back) {
        const w = travel.word(trip.to, wordKey(trip, 'back'), trip.depart);
        if (w) this.community.arrive(w, t);
      }
      return;
    }
    if (trip.to !== here) return;
    if (t === trip.arrive) {
      const w = travel.word(trip.home, wordKey(trip, 'out'), trip.leave);
      if (w) this.community.arrive(w, t);
      this.onTheRoad(trip, t);
    } else if (t === trip.depart) {
      this.outbox.set(wordKey(trip, 'back'), this.community.carried(who, t, { from: here, keep: (a) => TRAVELS.has(a.predicate) }));
      this.forgetOldWord(t);
    } else if (t > trip.arrive && t < trip.depart && (t - trip.arrive) % VISIT_TALK === 0) this.visitTalk(who, t);
  }

  /** `trip`'s traveller, at `t`: off down the road (their own people), or in to stay at the inn (others). */
  private onTheRoad(trip: Trip, t: number): void {
    const p = this.people.get(trip.who), here = this.town.decision.id;
    if (trip.home === here) p.notice({ id: `away:${trip.id}`, kind: 'away', t, until: trip.back, place: `road:${trip.to}` });
    else if (t < trip.depart) p.notice({ id: `visit:${trip.id}`, kind: 'visit', t, until: trip.depart, place: here });
    p.advance(t);
  }

  /** What travellers carried that nobody will come for any more is let go. */
  private forgetOldWord(t: number): void {
    for (const [k, w] of this.outbox) if (w.time < t - WORD_KEPT) this.outbox.delete(k);
  }

  /** One from elsewhere, staying at the inn, talks with the few sitting nearest: they tell what they have heard, and hear. */
  private visitTalk(id: string, t: number): void {
    const v = this.people.get(id).now(t);
    if (v.walking || v.activity !== 'visit') return;
    const a = this.placeOf(v.place), near: [number, string][] = [];
    for (const other of this.residents.keys()) {
      if (other === id || this.absent(other, t)) continue;
      const o = this.people.get(other).now(t);
      if (o.walking || o.activity === 'sleep') continue;
      const b = this.placeOf(o.place), r = Math.hypot(a.x - b.x, a.z - b.z);
      if (r <= 6 && b.inside === a.inside) near.push([r, other]);
    }
    near.sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : 1));
    for (const [, other] of near.slice(0, TALK_WITH)) {
      const told = this.community.meet({ a: id, b: other, time: t, minutes: 20, place: v.place });
      this.exchanges.push({ a: id, b: other, t, place: v.place, told });
      if (this.exchanges.length > EXCHANGES_KEPT) this.exchanges.shift();
    }
  }

  /** `id` finished `d` among others there doing the same: they talked while at it. */
  private meetAt(id: string, d: Doing, t: number): void {
    // (Only with those nearest: at a full inn one talks with the few beside one, not across the room.)
    // (At the market only within one's own circle, a step or two across; elsewhere a table or a room's corner.)
    const a = this.placeOf(d.place), near: [number, string][] = [], m = SPOT.exec(d.place);
    const reach = m && this.things.has(m[1]) && this.things.is(m[1], 'market') ? 2.5 : 6;
    for (const other of this.residents.keys()) {
      if (other >= id) continue;
      const o = this.people.get(other).now(t);
      if (o.walking || o.activity !== d.activity || this.absent(other, t)) continue;
      const b = this.placeOf(o.place), r = Math.hypot(a.x - b.x, a.z - b.z);
      if (r <= reach) near.push([r, other]);
    }
    near.sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : 1));
    for (const [, other] of near.slice(0, TALK_WITH)) {
      const told = this.community.meet({ a: id, b: other, time: t, minutes: Math.min(20, d.minutes), place: d.place });
      this.exchanges.push({ a: id, b: other, t, place: d.place, told });
      if (this.exchanges.length > EXCHANGES_KEPT) this.exchanges.shift();
    }
  }

  /** The last talks people had (`meetAt`), oldest first: who with whom, when, and what each told the other. */
  private readonly exchanges: Exchange[] = [];

  /** The talks people had after game minute `t0` (of the last few; the game shows those within earshot). */
  exchangesSince(t0: number): readonly Exchange[] {
    return this.exchanges.filter((e) => e.t > t0);
  }
}

/**
 * At most CHANCES_EACH of `all` by each `group` (a full taproom's forty seats are weighed as a few: which few, for
 * `who`, turns from person to person, so they do not all make for the same bench).
 */
function few<T>(who: string, all: readonly T[], group: (c: T) => string): T[] {
  const by = new Map<string, T[]>();
  for (const c of all) { const k = group(c); let g = by.get(k); if (!g) by.set(k, g = []); g.push(c); }
  const out: T[] = [];
  for (const g of by.values()) {
    if (g.length <= CHANCES_EACH) { out.push(...g); continue; }
    const from = Math.floor(hashToFloat(hashString(`${who}|${g.length}|${group(g[0])}`)) * g.length) % g.length;
    for (let i = 0; i < CHANCES_EACH; i++) out.push(g[(from + i) % g.length]);
  }
  return out;
}

/** `map`'s value for `key`, made by `make` the first time it is asked for. */
function once<K, T>(map: Map<K, T>, key: K, make: () => T): T {
  const had = map.get(key);
  if (had !== undefined) return had;
  const v = make();
  map.set(key, v);
  return v;
}

/** Corners to pass between (ax, az) and (bx, bz) round a house of half sizes hu, hv (none when the way is clear). */
function roundBox(ax: number, az: number, bx: number, bz: number, hu: number, hv: number): [number, number][] {
  const W = hu + 0.2, D = hv + 0.2;
  if (!crosses(ax, az, bx, bz, W, D)) return [];
  const m = 0.9, c: [number, number][] = [[-hu - m, -hv - m], [hu + m, -hv - m], [hu + m, hv + m], [-hu - m, hv + m]];
  let best: [number, number][] = [], bestL = Infinity;
  for (let i = 0; i < 4; i++) for (let n = 0; n < 4; n++) for (const dir of [1, 3]) {
    const p: [number, number][] = [];
    for (let k = 0; k <= n; k++) p.push(c[(i + k * dir) % 4]);
    const all = [[ax, az], ...p, [bx, bz]];
    let L = 0, ok = true;
    for (let k = 1; k < all.length && ok; k++) { ok = !crosses(all[k - 1][0], all[k - 1][1], all[k][0], all[k][1], W, D); L += Math.hypot(all[k][0] - all[k - 1][0], all[k][1] - all[k - 1][1]); }
    if (ok && L < bestL) { bestL = L; best = p; }
  }
  return best;
}

function worldPath(b: TownBuilding, p: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 2) out.push(...toWorldOf(b, p[i], p[i + 1]));
  return out;
}

/**
 * A way across a room (roomPath) between two spots; where either is further than a step from free floor (a seat
 * reached round the end of its bench), from the free floor nearest it further off, never straight through the room.
 */
function roomWayOf(plan: InteriorPlan, from: readonly [number, number], to: readonly [number, number]): number[] | null {
  return roomPath(plan, from, to) ?? roomPath(plan, from, to, 0, 0.3, ROOM_REACH);
}

/** How far (m) a spot may be from the free floor a way across a room comes to it from, at most. */
const ROOM_REACH = 2.5;
