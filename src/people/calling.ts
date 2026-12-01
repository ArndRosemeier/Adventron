/**
 * Adventuring as an occupation (plan 4b, A3): who takes it up, why, and when they give it up. Any grown person may;
 * few do (fewer than ten in the land: a settlement has room for one in every fifty of its people). What moves them is
 * who they are and their life as they believe it: a restless nature, no trade of their own to keep them, word of
 * raiders near, a name to make; what ends it is a bad wound, a full purse, having had enough, or home calling. The
 * reasons are said aloud and talked of (`took_up`, `gave_up`), so they show. Nothing here names a person; the same
 * rules hold for everyone, and the hero is one more adventurer by them. Pure.
 */
import { deriveSeed, hashToFloat } from '@futuremagic/core';
import type { Party } from './party';

const DAY = 1440;
/** Each morning at this minute of the day, people make up their minds about it. */
export const CALLING_AT = 6 * 60 + 30;
/** One adventurer for every this many people of a settlement, at most. */
const PEOPLE_PER = 50;
/** The most likely anyone is to take it up on a given morning, however it calls to them. */
const MOST_A_DAY = 0.04;
/** After giving it up, this long before it may call again (game minutes). */
const SETTLED_FOR = 30 * DAY;
/** Kinds of life that keep a house or a hall going: their keepers do not walk off from them. */
const TIED: ReadonlySet<string> = new Set(['elder', 'keeper', 'reeve', 'innkeeper', 'smith', 'scribe', 'merchant', 'carter']);
/** Kinds of life with no trade of one's own to lose: hired hands, idlers, those who live by the house. */
const LOOSE: ReadonlySet<string> = new Set(['labourer', 'carouser', 'household', 'herder', 'potboy']);

/** One who adventures: since when, why they took it up, how their outings went. */
export interface Calling {
  readonly since: number;
  readonly why: string;
  ventures: number;
  won: number;
  hurt: number;
  /** Laid up with a wound until then (game minutes). */
  mending?: number;
  /** The last day they went out (day number). */
  lastDay?: number;
}

/** One who gave it up: when, and why. */
export interface Retired { readonly at: number; readonly why: string }

/** Where an adventurer means to go out to today (day number `day`): a camp, its foe and level; `done` once back. */
export interface Outing {
  readonly day: number;
  readonly place: string;
  readonly foe: string;
  readonly level: number;
  done?: boolean;
}

export interface CallingSnapshot {
  readonly adventurers: Readonly<Record<string, Calling>>;
  readonly retired: Readonly<Record<string, Retired>>;
  readonly outings?: Readonly<Record<string, Outing>>;
  /** Who goes out together (plan 4c, people/party.ts), by party id. */
  readonly parties?: Readonly<Record<string, Party>>;
  /** Who is out with the hero (plan 4c). */
  readonly withHero?: readonly string[];
}

/** How far from home an adventurer will go out for the day (m): there and back on foot by daylight. */
export const REACH = 900;
/** Laid up this long after a wound (game minutes). */
export const MENDING = 3 * DAY;

/** How many adventurers a settlement of `people` has room for. */
export const roomFor = (people: number) => Math.floor(people / PEOPLE_PER);

/** What a person is, as these rules read it. */
export interface Nature {
  readonly id: string;
  readonly day: string;
  readonly tags: readonly string[];
  readonly traits: { readonly openness?: number; readonly conscientiousness?: number; readonly extraversion?: number; readonly agreeableness?: number; readonly neuroticism?: number };
  /** Their bold leaning now (mind's leanings, 1 ordinary). */
  readonly boldness: number;
  /** How many fresh tellings of raiders and fights near they believe. */
  readonly trouble: number;
  /** How dear the one they hold dearest at home is to them (0..1): a spouse or a child holds one back. */
  readonly tie: number;
}

/** How strongly it calls to them, 0..1, and the reason they would give; 0 for those it cannot call. */
export function urge(n: Nature): { readonly pull: number; readonly why: string } {
  if (n.tags.includes('child') || TIED.has(n.day)) return { pull: 0, why: '' };
  const t = n.traits, o = t.openness ?? 0.5, e = t.extraversion ?? 0.5, c = t.conscientiousness ?? 0.5, ne = t.neuroticism ?? 0.5;
  const loose = LOOSE.has(n.day) ? 1 : 0;
  const cause = Math.min(1, n.trouble / 3);
  const pull = Math.max(0, Math.min(1,
    0.35 * o + 0.2 * e - 0.35 * ne - 0.15 * c + 0.25 * loose + 0.3 * cause + 0.3 * (n.boldness - 1) - 0.2 * n.tie));
  // The reason they give: what weighs most in them.
  const why = cause >= 0.5 ? 'cause' : loose && o < 0.6 ? 'coin' : e > 0.6 ? 'fame' : 'restless';
  return { pull, why };
}

/** Do they take it up this morning (day `d`)? Seeded by who and the day. */
export function takesItUp(seed: number, n: Nature, d: number): string | null {
  const u = urge(n);
  return u.pull > 0 && hashToFloat(deriveSeed(seed, 'take-up', n.id, d)) < MOST_A_DAY * u.pull * 2 ? u.why : null;
}

/** Has it ended for them this morning (day `d`), and why? Seeded by who and the day. */
export function givesItUp(seed: number, n: Nature, c: Calling, d: number): string | null {
  const t = n.traits, ne = t.neuroticism ?? 0.5, o = t.openness ?? 0.5, cs = t.conscientiousness ?? 0.5;
  if (c.hurt >= 2) return 'hurt';
  if (c.won >= 4 + Math.round(4 * o)) return 'made_name';
  const failed = c.ventures - c.won;
  if (failed >= 3 && hashToFloat(deriveSeed(seed, 'enough', n.id, d)) < 0.2 + 0.6 * ne) return 'had_enough';
  if (d * DAY - c.since > 15 * DAY && hashToFloat(deriveSeed(seed, 'home', n.id, d)) < 0.02 + 0.06 * cs + 0.08 * n.tie) return 'home';
  return null;
}

/** May it call them again yet, after giving it up? */
export const settled = (r: Retired | undefined, t: number) => !!r && t - r.at < SETTLED_FOR;

/** How an outing against `level` foes of threat `threat` (0..1) goes: won, driven off unhurt, or hurt (the worse the foe, the likelier). Seeded by who and when. */
export function outing(seed: number, id: string, t: number, c: Calling, f: { readonly level: number; readonly threat: number; readonly armed: boolean; readonly strong: boolean; readonly boldness: number; readonly with: number }): 'won' | 'off' | 'hurt' {
  const p = Math.max(0.05, Math.min(0.9,
    0.6 + 0.05 * Math.min(6, c.won) + (f.armed ? 0.1 : -0.15) + (f.strong ? 0.1 : 0) + 0.1 * (f.boldness - 1) + 0.12 * (f.with - 1) - 0.04 * (f.level - 1) - 0.35 * f.threat));
  if (hashToFloat(deriveSeed(seed, 'outing', id, Math.round(t * 60))) < p) return 'won';
  return hashToFloat(deriveSeed(seed, 'wound', id, Math.round(t * 60))) < 0.3 + 0.4 * f.threat ? 'hurt' : 'off';
}

/**
 * Do they go out today (day `d`), and where to? Not while mending, seldom two days running; a camp no stronger than
 * they have grown used to (a level more for every two won), nearer ones likelier, the dreaded ones only for the bold.
 * Seeded by who and the day; null: a day at home.
 */
export function chooseOuting(seed: number, id: string, c: Calling, d: number, t: number, boldness: number,
  wilds: readonly { readonly place: string; readonly foe: string; readonly level: number; readonly far: number }[], threat: (foe: string) => number): Outing | null {
  if (c.mending !== undefined && c.mending > t) return null;
  const goes = c.lastDay === d - 1 ? 0.2 : 0.55;
  if (hashToFloat(deriveSeed(seed, 'go out', id, d)) >= goes) return null;
  const most = 1 + Math.floor(c.won / 2);
  const fit = wilds.filter((w) => w.level <= most && threat(w.foe) <= 0.45 + 0.35 * boldness);
  if (!fit.length) return null;
  const weights = fit.map((w) => 1 / (1 + w.far / 300));
  let u = hashToFloat(deriveSeed(seed, 'where out', id, d)) * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < fit.length; i++) if ((u -= weights[i]) < 0) return { day: d, place: fit[i].place, foe: fit[i].foe, level: fit[i].level };
  const w = fit[fit.length - 1];
  return { day: d, place: w.place, foe: w.foe, level: w.level };
}
